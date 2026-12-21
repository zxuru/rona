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

/**
 * Lee el cuerpo de una respuesta con un tope de bytes.
 *
 * Se lee por trozos y no con `arrayBuffer()` porque el tope tiene que cortar
 * **mientras** llega: confiar en el `content-length` deja pasar a quien no lo
 * declara, y una playlist de un upstream hostil no puede convertirse en memoria
 * del proceso.
 */
async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<
  { readonly ok: true; readonly bytes: Uint8Array } | { readonly ok: false; readonly seen: number }
> {
  const lector = response.body?.getReader()
  if (lector === undefined) return { ok: true, bytes: new Uint8Array(0) }

  const trozos: Uint8Array[] = []
  let visto = 0

  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    if (value === undefined) continue

    visto += value.byteLength
    if (visto > maxBytes) {
      await lector.cancel().catch(() => {})

      return { ok: false, seen: visto }
    }

    trozos.push(value)
  }

  const bytes = new Uint8Array(visto)
  let offset = 0

  for (const trozo of trozos) {
    bytes.set(trozo, offset)
    offset += trozo.byteLength
  }

  return { ok: true, bytes }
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
    const extension = esMaestro ? '.m3u8' : esMf && esFmp4 ? '.mp4' : '.ts'
    const sufijo = esMf ? '?mf=1' : '?nativo=1'
    reescrita = rewritePlaylist(texto, {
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

      return escalasDeInit(new Uint8Array(await respuesta.arrayBuffer()))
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
      )
    }

    // MPEG-TS con basura delante (PNG/ID3): Media Foundation no encuentra el
    // sync y se queda colgado en «abriendo». Sólo en modo `mf`; FFmpeg ya lo
    // salta solo y en el navegador lo maneja hls.js.
    if (modo === 'mf' && esSegmento && !esFmp4 && respuesta.ok) {
      const bytes = new Uint8Array(await respuesta.arrayBuffer())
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
      const bytes = new Uint8Array(await respuesta.arrayBuffer())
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
    )
  })

  registerPlaylistChild(
    app,
    options,
    '/stream/:ticket/seg/:index',
    (entrada) => entrada.uris,
    true,
    fmp4Nativos,
  )
  registerPlaylistChild(
    app,
    options,
    '/stream/:ticket/key/:index',
    (entrada) => entrada.keys,
    false,
    fmp4Nativos,
  )
}
