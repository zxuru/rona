/**
 * Rutas de reproducción: resolver el stream y proxear sus bytes.
 *
 * `POST /api/stream/resolve` no devuelve la URL del upstream: emite un ticket por
 * cada fuente y devuelve la dirección del proxy. El cliente web nunca ve —ni
 * puede compartir— el enlace del sitio de terceros, y los headers que el upstream
 * exige se quedan en el proceso: `toPublicStreamSource` los quita por tipo, así
 * que no hay forma de que se cuelen.
 *
 * Las **pistas de subtítulos que declara el proveedor pasan por lo mismo**: cada
 * una sale como `/api/subtitles/:ticket`, no como la dirección del upstream. Sin
 * ese paso el reproductor descarta la pista —sólo acepta rutas internas— y el
 * selector de subtítulos se queda vacío aunque el proveedor los haya declarado.
 *
 * `GET /stream/:ticket` resuelve el ticket y reenvía los bytes con su `Range`. Un
 * ticket que no existe es 404 y uno vencido es 410: la diferencia importa al
 * depurar, y son dos cosas distintas.
 *
 * Si lo que llega es una **playlist**, no se reenvía: se reescribe para que cada
 * segmento, cada sub-playlist y cada clave apunten a `/stream/:ticket/seg/:index`
 * y `/stream/:ticket/key/:index`. Sin esa reescritura el reproductor saldría a
 * pedir las direcciones del upstream directamente —se salta el proxy y, lo que
 * importa, el navegador lo bloquea por CORS—, que es el fallo que tiene esta ruta
 * cuando se deja pasar el texto tal cual.
 */

import {
  errorResponseSchema,
  type PublicStreamSource,
  type StreamSource,
  streamRequestSchema,
  streamResolveResponseSchema,
  toPublicStreamSource,
} from '@rona/core'
import {
  contentTypeFor,
  type EstadoFmp4,
  escalasDeInit,
  type FetchLike,
  isPlaylist,
  MAX_PLAYLIST_BYTES,
  type PlaylistEntry,
  playlistTooLarge,
  proxyBytes,
  type Resolver,
  readCapped,
  reempaquetarSegmentoFmp4,
  resourceKind,
  rewritePlaylist,
} from '@rona/media-proxy'
import type { CallOptions, Provider } from '@rona/provider-sdk'
import type { Hono } from 'hono'
import type { ServerContainer } from '../container'
import { findProvider } from './anime'
import { subtitlesPath } from './subtitles'

export interface StreamRouteOptions {
  readonly providers: readonly Provider[]
  readonly container: ServerContainer
  readonly timeoutMs?: number
  /** Se inyecta en los tests para no salir a la red al proxear. */
  readonly fetchImpl?: FetchLike
  /** Resolutor del DNS, inyectable para probar sin red. */
  readonly resolver?: Resolver
  /** Excepción de loopback, sólo para el e2e. */
  readonly allowLoopback?: boolean
}

/**
 * Lo que se espera al proveedor para resolver un episodio.
 *
 * Ocho segundos era el plazo de una búsqueda; resolver un stream es otra cosa:
 * el sitio puede tardar en contestar la ficha del episodio, seguir una
 * redirección y firmar el enlace. Con los proveedores reales, `jkanime` se pasaba
 * de ocho y el reproductor decía «no responde» con el sitio perfectamente vivo.
 * Quince segundos sigue siendo un plazo, y el usuario ve la espera.
 */
const DEFAULT_TIMEOUT_MS = 15_000

/** La dirección con la que el cliente pide los bytes: el ticket, no la URL. */
export function ticketPath(ticket: string): string {
  return `/stream/${ticket}`
}

/**
 * Cómo se reescriben las URIs de una playlist según el reproductor que la pide.
 *
 * - `navegador`: rutas sin extensión; las usa hls.js en la interfaz web.
 * - `nativo`: extensión y reempaquetado fMP4 para FFmpeg (cliente Qt). FFmpeg
 *   detecta el contenedor por los bytes y no mira el `Content-Type`.
 * - `mf`: extensión y `Content-Type` de verdad, sin reempaquetar. Media
 *   Foundation (el reproductor de WinUI) decide el demuxer por la extensión y
 *   la cabecera: un `.ts` con cuerpo fMP4 o un inicializador servido como
 *   `text/html` lo rechaza con `SourceNotSupported` aunque los bytes sean
 *   válidos. El cliente WinUI pide la playlist con `?mf=1`.
 */
type ModoPlaylist = 'navegador' | 'nativo' | 'mf'

function modoDePlaylist(mf: string | undefined, nativo: string | undefined): ModoPlaylist {
  if (mf === '1') return 'mf'
  if (nativo === '1') return 'nativo'
  return 'navegador'
}

/** ¿El índice `index` de `/key/:index` es el `#EXT-X-MAP` (inicializador fMP4) de esta playlist? */
function esInicializadorFmp4(texto: string, index: number): boolean {
  return new RegExp(`#EXT-X-MAP:[^\\n]*?key/${index}(?:\\.mp4)?(?:\\?[^"']*)?["']`).test(texto)
}

/**
 * Offset donde empieza de verdad el MPEG-TS de un segmento, o 0 si ya empieza
 * en sync.
 *
 * Varios CDN anteponen basura al segmento (un PNG de 1×1, una etiqueta ID3)
 * como truco anti-descarga. FFmpeg la salta buscando el byte de sync; Media
 * Foundation no y se queda esperando hasta fallar. Se busca el primer offset
 * con cuatro paquetes de 188 bytes seguidos que empiecen por 0x47.
 */
export function inicioMpegTs(bytes: Uint8Array): number {
  if (bytes.length < 188 * 4 || bytes[0] === 0x47) return 0
  const limite = Math.min(bytes.length - 188 * 4, 4096)
  for (let i = 1; i <= limite; i++) {
    if (
      bytes[i] === 0x47 &&
      bytes[i + 188] === 0x47 &&
      bytes[i + 376] === 0x47 &&
      bytes[i + 564] === 0x47
    ) {
      return i
    }
  }
  return 0
}

/**
 * ¿El segmento trae algún paquete MPEG-TS, aunque sea con basura delante?
 *
 * Algunos proveedores (JKAnime) intercalan segmentos que son solo un PNG de
 * relleno de 70 bytes, sin nada de vídeo. Si se reenvían como `video/mp2t`,
 * Media Foundation se queda clavado en ese punto. Sin paquete de sync no hay
 * nada que servir.
 */
export function hayMpegTs(bytes: Uint8Array): boolean {
  if (bytes.length < 188) return false
  return bytes[0] === 0x47 || inicioMpegTs(bytes) > 0
}

/**
 * Las pistas de subtítulos del proveedor, una por ticket.
 *
 * Una pista declarada trae la dirección del upstream igual que la fuente, y el
 * cliente no puede pedirla: el reproductor sólo acepta rutas del proxy —lo
 * comprueba antes de pintar nada— y el contrato de la respuesta exige que
 * `subtitles` sean rutas internas. Sin este paso la pista llegaba al navegador
 * con la dirección de terceros dentro y se descartaba en silencio: el selector de
 * subtítulos existía y nunca tenía nada que ofrecer.
 *
 * El ticket guarda las **mismas cabeceras que el video**, que son las que el
 * sitio exige: un subtítulo servido sin el `Referer` de la ficha es un 403.
 */
function subtitlesWithTickets(
  options: StreamRouteOptions,
  source: StreamSource,
): PublicStreamSource['subtitles'] {
  const pistas = source.subtitles
  if (pistas === undefined) return undefined

  return pistas.map((pista) => ({
    ...pista,
    url: subtitlesPath(
      options.container.tickets.issue({ url: pista.url, headers: source.headers ?? {} }),
    ),
  }))
}

/** Bytes que se leen de cada segmento para saber si trae vídeo de verdad. */
const SONDA_BYTES = 8192
/** Segmentos que se sondean a la vez al filtrar una playlist `mf`. */
const SONDA_CONCURRENCIA = 16
/** Tope de espera por segmento en el sondeo. */
const SONDA_TIMEOUT_MS = 6000
/** Cuánto vale la clasificación de una lista VOD ya sondeada. */
const CACHE_VACIOS_TTL_MS = 10 * 60_000
const CACHE_VACIOS_MAX = 100

export type CacheVaciosMf = Map<
  string,
  { readonly at: number; readonly total: number; readonly vacios: ReadonlySet<number> }
>

/**
 * ¿Estos primeros bytes son de un segmento que no trae vídeo?
 *
 * No se confunde cualquier cosa rara con un vacío: sólo se descartan los
 * casos claros (sin bytes, demasiado corto para un paquete TS, una imagen de
 * relleno o una página de error). Ante la duda se deja el segmento, para no
 * romper fuentes que sí funcionan.
 */
export function esSegmentoSinVideo(bytes: Uint8Array): boolean {
  if (bytes.length < 188) return true
  if (bytes[0] === 0x47) return false
  if (inicioMpegTs(bytes) > 0) return false

  const esPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  if (esPng) return true
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true // JPEG
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return true // GIF
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return true // WebP
  const texto = new TextDecoder('latin1').decode(bytes.subarray(0, 64)).trimStart().toLowerCase()
  if (texto.startsWith('<!doctype') || texto.startsWith('<html') || texto.startsWith('<?xml'))
    return true

  return false
}

/** Lee sólo el principio del cuerpo y cancela el resto de la descarga. */
async function leerPrincipio(response: Response, maxBytes: number): Promise<Uint8Array> {
  const lector = response.body?.getReader()
  if (lector === undefined) return new Uint8Array(0)

  const trozos: Uint8Array[] = []
  let visto = 0
  try {
    while (visto < maxBytes) {
      const { done, value } = await lector.read()
      if (done) break
      if (value === undefined || value.byteLength === 0) continue
      const cabe = Math.min(value.byteLength, maxBytes - visto)
      trozos.push(value.subarray(0, cabe))
      visto += cabe
    }
  } finally {
    await lector.cancel().catch(() => {})
  }

  const bytes = new Uint8Array(visto)
  let offset = 0
  for (const trozo of trozos) {
    bytes.set(trozo, offset)
    offset += trozo.byteLength
  }
  return bytes
}

type SondaSegmento = 'vacio' | 'lleno' | 'duda'

/** Pide sólo el principio de un segmento para ver si trae MPEG-TS. */
async function sondearSegmento(
  options: StreamRouteOptions,
  url: string,
  headers: Readonly<Record<string, string>>,
  signal: AbortSignal,
): Promise<SondaSegmento> {
  const control = new AbortController()
  const onAbort = () => control.abort()
  signal.addEventListener('abort', onAbort, { once: true })
  const reloj = setTimeout(() => control.abort(), SONDA_TIMEOUT_MS)

  try {
    const respuesta = await proxyBytes({
      url,
      headers,
      // Sólo hacen falta los primeros 8 KB para ver el sync de MPEG-TS. El CDN
      // de JKAnime atiende rangos: así cada sondeo mueve 8 KB y no un segmento
      // entero de varios MB, que es lo que hacía tardar la lista ~10 s.
      range: `bytes=0-${SONDA_BYTES - 1}`,
      signal: control.signal,
      ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
      ...(options.allowLoopback === undefined ? {} : { allowLoopback: options.allowLoopback }),
    })
    if (respuesta.status === 404 || respuesta.status === 410) {
      await respuesta.body?.cancel().catch(() => {})
      return 'vacio'
    }
    if (!respuesta.ok && respuesta.status !== 206) {
      await respuesta.body?.cancel().catch(() => {})
      return 'duda'
    }
    const bytes = await leerPrincipio(respuesta, SONDA_BYTES)
    return esSegmentoSinVideo(bytes) ? 'vacio' : 'lleno'
  } catch {
    return 'duda'
  } finally {
    clearTimeout(reloj)
    signal.removeEventListener('abort', onAbort)
  }
}

/**
 * Quita de una playlist HLS los segmentos que no traen vídeo.
 *
 * JKAnime intercala PNG de relleno como segmentos: el reproductor web los salta,
 * pero Media Foundation se queda clavado en el último fotograma. Quitarlos de
 * la lista (y marcar discontinuidad donde queda el hueco) hace que ni siquiera
 * los pida. Sólo para playlists de segmentos TS sencillas y en modo `mf`.
 */
export async function filtrarSegmentosVacios(
  texto: string,
  baseUrl: string,
  headers: Readonly<Record<string, string>>,
  options: StreamRouteOptions,
  signal: AbortSignal,
  cache?: CacheVaciosMf,
): Promise<string> {
  interface Entrada {
    readonly previas: string[]
    readonly lineaUri: string
    readonly uri: string
    readonly extinf: boolean
  }

  const lineas = texto.split('\n')
  const entradas: Entrada[] = []
  let pendientes: string[] = []

  for (const linea of lineas) {
    const limpia = linea.trim()
    if (limpia === '' || limpia.startsWith('#')) {
      pendientes.push(linea)
      continue
    }
    let uri = limpia
    try {
      uri = new URL(limpia, baseUrl).href
    } catch {
      // Se deja tal cual: el sondeo fallará y el segmento se conserva.
    }
    entradas.push({
      previas: pendientes,
      lineaUri: linea,
      uri,
      extinf: pendientes.some((l) => l.trim().startsWith('#EXTINF:')),
    })
    pendientes = []
  }
  const cola = pendientes

  const ahora = Date.now()
  const claveCache = baseUrl.split('?')[0] ?? baseUrl
  const guardada = cache?.get(claveCache)
  const enCache =
    guardada !== undefined &&
    ahora - guardada.at < CACHE_VACIOS_TTL_MS &&
    guardada.total === entradas.length
  const sondeos: (SondaSegmento | undefined)[] = new Array(entradas.length)

  if (enCache) {
    for (let i = 0; i < entradas.length; i += 1)
      sondeos[i] = guardada.vacios.has(i) ? 'vacio' : 'lleno'
  } else {
    let siguiente = 0
    const trabajador = async () => {
      for (;;) {
        const i = siguiente++
        const entrada = entradas[i]
        if (entrada === undefined) return
        if (!entrada.extinf) {
          sondeos[i] = 'lleno'
          continue
        }
        if (signal.aborted) return
        sondeos[i] = await sondearSegmento(options, entrada.uri, headers, signal)
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(SONDA_CONCURRENCIA, entradas.length) }, trabajador),
    )
    if (cache !== undefined && !signal.aborted && sondeos.every((s) => s !== undefined)) {
      const vacios = new Set<number>()
      for (let i = 0; i < sondeos.length; i += 1) if (sondeos[i] === 'vacio') vacios.add(i)
      cache.set(claveCache, { at: Date.now(), total: entradas.length, vacios })
      if (cache.size > CACHE_VACIOS_MAX) {
        const primera = cache.keys().next().value
        if (primera !== undefined) cache.delete(primera)
      }
    }
  }

  if (sondeos.some((s) => s === 'vacio') === false) return texto
  if (sondeos.some((s) => s === 'lleno') === false) return texto

  const salida: string[] = []
  let hayPrevio = false
  let hueco = false
  for (let i = 0; i < entradas.length; i++) {
    const entrada = entradas[i]
    if (entrada === undefined) continue
    if (sondeos[i] === 'vacio') {
      if (hayPrevio) hueco = true
      continue
    }
    const previas = [...entrada.previas]
    if (hueco && entrada.extinf && !previas.some((l) => l.trim() === '#EXT-X-DISCONTINUITY')) {
      previas.unshift('#EXT-X-DISCONTINUITY')
    }
    salida.push(...previas, entrada.lineaUri)
    if (entrada.extinf) {
      hayPrevio = true
      hueco = false
    }
  }
  salida.push(...cola)
  return salida.join('\n')
}

/**
 * Reescribe una playlist y la sirve.
 *
 * El ticket con el que se reescribe es el que va a resolver después
 * `seg/:index`, y la base de las URIs relativas es **la URL de la playlist**, no
 * la del proxy: una sub-playlist vive en otra carpeta y sus segmentos son
 * relativos a ella.
 */
async function servePlaylist(
  options: StreamRouteOptions,
  response: Response,
  ticket: string,
  url: string,
  signal: AbortSignal,
  modo: ModoPlaylist = 'navegador',
  headers: Readonly<Record<string, string>> = {},
  cacheVacios?: CacheVaciosMf,
): Promise<Response> {
  let leida: Awaited<ReturnType<typeof readCapped>>

  try {
    leida = await readCapped(response, MAX_PLAYLIST_BYTES)
  } catch (cause) {
    // Igual que en el proxy de bytes: si el cliente cerró la conexión mientras
    // se leía la playlist, no hay nada que servir ni que registrar.
    if (signal.aborted) {
      return new Response(null, { status: 499, headers: { 'x-content-type-options': 'nosniff' } })
    }

    return Response.json(
      errorResponseSchema.parse({
        error: cause instanceof Error ? cause.message : String(cause),
      }),
      { status: 502, headers: { 'x-content-type-options': 'nosniff' } },
    )
  }

  if (!leida.ok) {
    return Response.json(
      errorResponseSchema.parse({ error: playlistTooLarge(leida.seen).message }),
      { status: 502, headers: { 'x-content-type-options': 'nosniff' } },
    )
  }

  let reescrita: ReturnType<typeof rewritePlaylist>

  try {
    const texto = new TextDecoder().decode(leida.bytes)
    // Los reproductores nativos con FFmpeg (Qt Multimedia) exigen extensión en
    // las URIs de segmentos y sub-playlists. El cliente nativo pide la playlist
    // con `?nativo=1`; el navegador sigue recibiendo las rutas sin extensión.
    // El cliente WinUI pide `?mf=1`: extensiones que corresponden al contenedor
    // real (`.mp4` para fMP4, `.ts` para MPEG-TS) e inicializadores con `.mp4`.
    const esMaestro = texto.includes('#EXT-X-STREAM-INF')
    const esFmp4 = texto.includes('#EXT-X-MAP:')
    const esMf = modo === 'mf'
    // En modo `mf`, una lista VOD de segmentos TS sencilla se limpia de
    // segmentos que son sólo un PNG de relleno: Media Foundation se atasca en
    // ellos y el reproductor se queda en el último fotograma. Los modos
    // navegador/Qt ya los saltan solos y no se tocan.
    const sePuedeFiltrar =
      esMf &&
      !esMaestro &&
      !esFmp4 &&
      texto.includes('#EXTINF:') &&
      texto.includes('#EXT-X-ENDLIST') &&
      !/#EXT-X-(?:BYTERANGE|KEY|PART|SKIP|PRELOAD-HINT):/.test(texto)
    const textoFuente = sePuedeFiltrar
      ? await filtrarSegmentosVacios(texto, url, headers, options, signal, cacheVacios)
      : texto
    const extension = esMaestro ? '.m3u8' : esMf && esFmp4 ? '.mp4' : '.ts'
    const sufijo = esMf ? '?mf=1' : '?nativo=1'
    reescrita = rewritePlaylist(textoFuente, {
      ticket,
      baseUrl: url,
      ...(modo !== 'navegador'
        ? {
            segPath: (t, i) => `/stream/${t}/seg/${i}${extension}${sufijo}`,
            ...(esMf && esFmp4 ? { keyPath: (t, i) => `/stream/${t}/key/${i}.mp4${sufijo}` } : {}),
          }
        : {}),
    })
  } catch (cause) {
    return Response.json(
      errorResponseSchema.parse({
        error: cause instanceof Error ? cause.message : String(cause),
      }),
      { status: 502, headers: { 'x-content-type-options': 'nosniff' } },
    )
  }

  options.container.playlists.set(ticket, {
    text: reescrita.text,
    uris: reescrita.uris,
    keys: reescrita.keys,
  })

  return new Response(reescrita.text, {
    status: 200,
    headers: {
      'content-type': 'application/vnd.apple.mpegurl',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  })
}

/** Las cabeceras de un ticket, o la respuesta que dice por qué no vale. */
function contentsOf(
  options: StreamRouteOptions,
  ticket: string,
):
  | {
      readonly ok: true
      readonly url: string
      readonly headers: Readonly<Record<string, string>>
      readonly providerId?: string
    }
  | { readonly ok: false; readonly response: Response } {
  // La emisión se busca primero: es una credencial distinta de la del navegador
  // y puede sobrevivir a la caducidad de la otra. Si no está en ninguna, se
  // prefiere el «vencido» de la que sí existió, que es el diagnóstico útil.
  const deEmision = options.container.castTickets.resolve(ticket)
  if (deEmision.ok) {
    return {
      ok: true,
      url: deEmision.contents.url,
      headers: deEmision.contents.headers,
      ...(deEmision.contents.providerId === undefined
        ? {}
        : { providerId: deEmision.contents.providerId }),
    }
  }

  const normal = options.container.tickets.resolve(ticket)
  if (normal.ok) {
    return {
      ok: true,
      url: normal.contents.url,
      headers: normal.contents.headers,
      ...(normal.contents.providerId === undefined
        ? {}
        : { providerId: normal.contents.providerId }),
    }
  }

  const kind = deEmision.kind === 'expired' || normal.kind === 'expired' ? 'expired' : 'unknown'

  return {
    ok: false,
    response: Response.json(
      errorResponseSchema.parse({
        error:
          kind === 'expired'
            ? 'el ticket caducó; vuelve a resolver el stream'
            : 'ese ticket no existe',
      }),
      { status: kind === 'expired' ? 410 : 404 },
    ),
  }
}

/**
 * Los metadatos que necesita el reempaquetado fMP4 de una playlist nativa.
 *
 * Las escalas de tiempo viven en el `moov` de `#EXT-X-MAP`; se piden una vez por
 * entrada de playlist y se comparten entre todos sus segmentos. El contador de
 * secuencia también es de la playlist entera: cada trozo de cada segmento lleva
 * un `mfhd` con el siguiente número.
 */
interface Fmp4Nativo {
  readonly escalas: Promise<ReadonlyMap<number, number> | undefined>
  readonly estado: EstadoFmp4
}

const MAX_FMP4_NATIVOS = 500
/**
 * Tope del inicializador fMP4 que se lee para sacar las escalas de tiempo.
 *
 * Un `moov`/`ftyp` de verdad pesa unos pocos kilobytes; dos mebibytes ya es un
 * margen generoso. Se lee con tope porque el inicializador también viene del
 * upstream y `arrayBuffer()` se lo tragaba entero antes de mirar nada.
 */
const MAX_FMP4_INIT_BYTES = 2 * 1024 * 1024
/**
 * Tope de un segmento que hay que tener entero para inspeccionarlo o
 * reempaquetarlo. Un segmento de diez segundos en 4K ronda decenas de megas;
 * 128 MiB es margen de sobra y corta un cuerpo enorme o sin fin del upstream.
 */
const MAX_SEGMENT_BYTES = 128 * 1024 * 1024

function segmentTooLarge(seen: number): Response {
  return Response.json(
    errorResponseSchema.parse({
      error: `el segmento pasa del tope de ${MAX_SEGMENT_BYTES} bytes (llegaron al menos ${seen})`,
    }),
    { status: 502, headers: { 'x-content-type-options': 'nosniff' } },
  )
}

function metadatosFmp4Nativos(
  options: StreamRouteOptions,
  cache: Map<string, Fmp4Nativo>,
  ticket: string,
  entrada: PlaylistEntry,
  contents: { readonly url: string; readonly headers: Readonly<Record<string, string>> },
): Fmp4Nativo {
  const cacheado = cache.get(ticket)
  if (cacheado !== undefined) return cacheado

  const estado: EstadoFmp4 = { secuencia: 1 }
  const mapa = /#EXT-X-MAP:[^\n]*?URI="\/stream\/[^"/]+\/key\/(\d+)"/.exec(entrada.text)
  const urlInit = mapa === null ? undefined : entrada.keys[Number(mapa[1])]
  if (urlInit === undefined) {
    const sinInit: Fmp4Nativo = { escalas: Promise.resolve(undefined), estado }
    cache.set(ticket, sinInit)

    return sinInit
  }

  const escalas = (async (): Promise<ReadonlyMap<number, number> | undefined> => {
    try {
      const respuesta = await proxyBytes({
        url: urlInit,
        headers: contents.headers,
        ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
        ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
        ...(options.allowLoopback === undefined ? {} : { allowLoopback: options.allowLoopback }),
      })
      if (!respuesta.ok) return undefined

      const leido = await readCapped(respuesta, MAX_FMP4_INIT_BYTES)
      if (!leido.ok) return undefined

      return escalasDeInit(leido.bytes)
    } catch {
      return undefined
    }
  })()

  const nuevo: Fmp4Nativo = { escalas, estado }
  cache.set(ticket, nuevo)
  if (cache.size > MAX_FMP4_NATIVOS) {
    const primera = cache.keys().next().value
    if (primera !== undefined) cache.delete(primera)
  }

  return nuevo
}

/**
 * Registra una ruta hija de una playlist: segmento, sub-playlist o clave.
 *
 * Las dos rutas son la misma cosa —un índice contra una lista ya parseada— así
 * que el único parámetro que cambia es de qué lista se saca. Un índice fuera de
 * rango es 404 **sin tocar el upstream**: la lista ya está en memoria.
 */
function registerPlaylistChild(
  app: Hono,
  options: StreamRouteOptions,
  path: string,
  pick: (entrada: {
    readonly uris: readonly string[]
    readonly keys: readonly string[]
  }) => readonly string[],
  esSegmento: boolean,
  fmp4Nativos: Map<string, Fmp4Nativo>,
  cacheVacios: CacheVaciosMf,
): void {
  app.get(path, async (c) => {
    // La ruta llega como cadena, así que Hono no puede deducir el parámetro y lo
    // tipa como opcional. Una cadena vacía no resuelve ningún ticket y acaba en
    // el mismo 404 que una que no existe.
    const ticket = c.req.param('ticket') ?? ''
    const bruto = c.req.param('index') ?? ''
    const conExtension = /\.(?:m3u8|ts|mp4|m4s)$/i.test(bruto)
    const index = Number(bruto.replace(/\.(?:m3u8|ts|mp4|m4s)$/i, ''))

    if (!Number.isInteger(index) || index < 0) {
      return c.json(errorResponseSchema.parse({ error: 'ese índice no es válido' }), 404)
    }

    const entrada = options.container.playlists.get(ticket)
    if (entrada === undefined) {
      // La playlist se cachea 10 s y el ticket vive 600: que no esté no es un
      // fallo del reproductor, es que hay que volver a pedir la lista.
      return c.json(
        errorResponseSchema.parse({ error: 'la playlist ya no está; vuelve a pedirla' }),
        404,
      )
    }

    const url = pick(entrada)[index]
    if (url === undefined) {
      return c.json(
        errorResponseSchema.parse({ error: `la playlist no tiene el índice ${index}` }),
        404,
      )
    }

    const contents = contentsOf(options, ticket)
    if (!contents.ok) return contents.response

    // Un segmento de un HLS fMP4 pedido por el cliente nativo se reempaqueta
    // para que vídeo y audio lleguen intercalados; ver `fmp4.ts`. Los
    // inicializadores y las claves no pasan por aquí (`esSegmento` es falso).
    // Sólo el modo FFmpeg (`nativo`): Media Foundation recibe el fMP4 original.
    const modo = modoDePlaylist(c.req.query('mf'), c.req.query('nativo'))
    const esFmp4 = entrada.text.includes('#EXT-X-MAP:')
    const reempaquetar = esSegmento && modo === 'nativo' && esFmp4

    // Media Foundation elige el demuxer por extensión y `Content-Type`. El
    // upstream miente a menudo (inicializadores fMP4 como `text/html`, TS
    // disfrazados de PNG), así que en modo `mf` manda lo que dice la playlist.
    let tipo = contentTypeFor(resourceKind(url))
    if (modo === 'mf' && resourceKind(url) !== 'playlist') {
      if (esSegmento) tipo = esFmp4 ? 'video/mp4' : 'video/mp2t'
      else if (esFmp4 && esInicializadorFmp4(entrada.text, index)) tipo = 'video/mp4'
    }
    const inicio = performance.now()
    const respuesta = await proxyBytes({
      url,
      headers: contents.headers,
      ...(reempaquetar ? {} : { range: c.req.header('range') }),
      signal: c.req.raw.signal,
      ...(tipo === undefined ? {} : { forceType: tipo }),
      ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
      ...(options.allowLoopback === undefined ? {} : { allowLoopback: options.allowLoopback }),
    })

    // El primer byte de cada segmento es lo que se parece al búfer: se anota
    // contra el proveedor que dio la fuente, no contra el host del CDN, para que
    // el ranking hable de proveedores. La medida no añade ninguna petición.
    if (contents.providerId !== undefined) {
      options.container.speeds.recordMedia(contents.providerId, performance.now() - inicio)
    }

    // Una sub-playlist anidada se reescribe igual, pero con un ticket propio: su
    // índice es otro y compartir el del padre haría que `seg/0` significara dos
    // cosas distintas según quién preguntara.
    if (respuesta.ok && isPlaylist(url, respuesta.headers.get('content-type') ?? undefined)) {
      const propio = options.container.tickets.issue({ url, headers: contents.headers })

      return await servePlaylist(
        options,
        respuesta,
        propio,
        url,
        c.req.raw.signal,
        conExtension || modo !== 'navegador' ? modo : 'navegador',
        contents.headers,
        cacheVacios,
      )
    }

    // MPEG-TS con basura delante (PNG/ID3): Media Foundation no encuentra el
    // sync y se queda colgado en «abriendo». Sólo en modo `mf`; FFmpeg ya lo
    // salta solo y en el navegador lo maneja hls.js.
    if (modo === 'mf' && esSegmento && !esFmp4 && respuesta.ok) {
      const leido = await readCapped(respuesta, MAX_SEGMENT_BYTES)
      if (!leido.ok) return segmentTooLarge(leido.seen)
      const bytes = leido.bytes
      // Un PNG de relleno sin MPEG-TS no es un segmento de vídeo. Se responde
      // 404 para que el reproductor lo salte en vez de quedarse colgado en el
      // último fotograma con la posición parada.
      if (!hayMpegTs(bytes)) {
        return new Response(null, {
          status: 404,
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'x-content-type-options': 'nosniff',
            'x-rona-segmento-vacio': '1',
          },
        })
      }
      const corte = inicioMpegTs(bytes)
      return new Response(corte === 0 ? bytes : bytes.subarray(corte), {
        status: respuesta.status,
        headers: {
          'content-type': tipo ?? 'video/mp2t',
          'content-length': String(bytes.length - corte),
          'x-content-type-options': 'nosniff',
        },
      })
    }

    if (reempaquetar && respuesta.ok) {
      const leido = await readCapped(respuesta, MAX_SEGMENT_BYTES)
      if (!leido.ok) return segmentTooLarge(leido.seen)
      const bytes = leido.bytes
      const metadatos = metadatosFmp4Nativos(options, fmp4Nativos, ticket, entrada, contents)
      const escalas = await metadatos.escalas
      const salida =
        escalas === undefined
          ? undefined
          : reempaquetarSegmentoFmp4(bytes, escalas, metadatos.estado)

      if (salida !== undefined) {
        return new Response(salida, {
          status: 200,
          headers: {
            'content-type': 'video/mp4',
            'content-length': String(salida.byteLength),
            'x-content-type-options': 'nosniff',
          },
        })
      }

      // Si el segmento no es fMP4 (por ejemplo, un cifrado AES-128 de HLS) se
      // reenvía tal cual: el reempaquetado no puede romper lo que ya funcionaba.
      return new Response(bytes, { status: respuesta.status, headers: respuesta.headers })
    }

    return respuesta
  })
}

export function registerStreamRoutes(app: Hono, options: StreamRouteOptions): void {
  // Los metadatos de reempaquetado fMP4 viven en el cierre de esta aplicación:
  // no se comparten entre servidores ni sobreviven a su cierre.
  const fmp4Nativos = new Map<string, Fmp4Nativo>()
  // Clasificación de segmentos vacíos por lista VOD, para no repetir cientos de
  // sondeos en cada reintento o recarga de la misma fuente.
  const cacheVacios: CacheVaciosMf = new Map()

  app.post('/api/stream/resolve', async (c) => {
    let crudo: unknown
    try {
      crudo = await c.req.json()
    } catch {
      return c.json(errorResponseSchema.parse({ error: 'el cuerpo no es JSON válido' }), 400)
    }

    const parsed = streamRequestSchema.safeParse(crudo)
    if (!parsed.success) {
      return c.json(
        errorResponseSchema.parse({ error: `petición inválida: ${parsed.error.message}` }),
        400,
      )
    }

    const provider = findProvider(options.providers, parsed.data.episodeRef.providerId)
    if (provider === undefined) {
      return c.json(
        errorResponseSchema.parse({
          error: `no hay ningún proveedor llamado ${parsed.data.episodeRef.providerId}`,
        }),
        404,
      )
    }

    const callOptions: CallOptions = {
      signal: c.req.raw.signal,
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    }
    const resultado = await options.container.resolveStream(provider, parsed.data, callOptions)

    if (!resultado.ok) {
      return c.json(
        errorResponseSchema.parse({ error: resultado.error.message }),
        resultado.error.context.estado === 404 ? 404 : 502,
      )
    }

    // Cada fuente se convierte en un ticket: la URL del upstream se queda aquí.
    // Y cada pista de subtítulos, en el suyo: el cliente sólo acepta rutas del
    // proxy (`/api/subtitles/…`) y una dirección del upstream no llegaría nunca
    // al reproductor. La pista hereda las cabeceras de su fuente, que son las
    // que el sitio exige para servir sus archivos.
    const sources = resultado.value.value.map((source) => {
      const ticket = options.container.tickets.issue({
        url: source.url,
        headers: source.headers ?? {},
        providerId: provider.id,
      })
      const subtitles = subtitlesWithTickets(options, source)

      return toPublicStreamSource({
        ...source,
        url: ticketPath(ticket),
        ...(subtitles === undefined ? {} : { subtitles }),
      })
    })

    c.header('X-Cache', resultado.value.source)

    return c.json(streamResolveResponseSchema.parse({ sources }))
  })

  app.get('/stream/:ticket', async (c) => {
    const ticket = c.req.param('ticket')
    const contents = contentsOf(options, ticket)

    if (!contents.ok) return contents.response

    // El tipo se decide por lo que se pidió, no por lo que diga el upstream: una
    // playlist servida como `text/html` es la forma más simple de convertir un
    // proxy en un XSS. Un archivo progresivo es la excepción, porque su
    // contenedor real sólo lo sabe el upstream.
    const tipo = contentTypeFor(resourceKind(contents.url))

    const inicio = performance.now()
    const respuesta = await proxyBytes({
      url: contents.url,
      headers: contents.headers,
      range: c.req.header('range'),
      signal: c.req.raw.signal,
      ...(tipo === undefined ? {} : { forceType: tipo }),
      ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      ...(options.resolver === undefined ? {} : { resolver: options.resolver }),
      ...(options.allowLoopback === undefined ? {} : { allowLoopback: options.allowLoopback }),
    })

    if (contents.providerId !== undefined) {
      options.container.speeds.recordMedia(contents.providerId, performance.now() - inicio)
    }

    // Sólo se lee el cuerpo cuando lo que llega es una playlist: un segmento o un
    // archivo progresivo se reenvía en streaming, y leerlo aquí sería acumular un
    // episodio entero en memoria, que es justo lo que este módulo no hace.
    if (
      !respuesta.ok ||
      !isPlaylist(contents.url, respuesta.headers.get('content-type') ?? undefined)
    ) {
      return respuesta
    }

    return await servePlaylist(
      options,
      respuesta,
      ticket,
      contents.url,
      c.req.raw.signal,
      modoDePlaylist(c.req.query('mf'), c.req.query('nativo')),
      contents.headers,
      cacheVacios,
    )
  })

  registerPlaylistChild(
    app,
    options,
    '/stream/:ticket/seg/:index',
    (entrada) => entrada.uris,
    true,
    fmp4Nativos,
    cacheVacios,
  )
  registerPlaylistChild(
    app,
    options,
    '/stream/:ticket/key/:index',
    (entrada) => entrada.keys,
    false,
    fmp4Nativos,
    cacheVacios,
  )
}
