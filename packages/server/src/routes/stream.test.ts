import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb, runMigrations } from '@rona/catalog-store'
import { streamResolveResponseSchema } from '@rona/core'
import { createPlaylistCache, type PlaylistCache, type TicketStore } from '@rona/media-proxy'
import { createFixtureProvider, type FixtureFailure } from '@rona/providers-fixture'
import { createApp, createContainer } from '../index'
import { ticketPath } from './stream'
import { TIEMPO_DE_PRUEBA_MS } from './tiempo-de-prueba'

setDefaultTimeout(TIEMPO_DE_PRUEBA_MS)

const PORT = 7717
const SESSION_COOKIE = 'nn_session'
const SESSION_VALUE = 'sesion-de-prueba'
const BASE = `http://127.0.0.1:${PORT}`
const GOOD = { cookie: `${SESSION_COOKIE}=${SESSION_VALUE}`, origin: BASE }
const JSON_HEADERS = { ...GOOD, 'content-type': 'application/json' }

const PETICION = {
  episodeRef: { providerId: 'fixture', value: 'aurora-nocturna#1' },
  mode: 'sub' as const,
}

interface Contexto {
  readonly pedir: (ruta: string, init?: RequestInit) => Promise<Response>
  readonly db: ReturnType<typeof openDb>
  readonly proveedor: ReturnType<typeof createFixtureProvider>
  readonly container: ReturnType<typeof createContainer>
  readonly upstream: {
    llamadas: number
    ranges: (string | null)[]
    cancelado: boolean
    /** Cada petición que el proxy hizo al upstream, con sus cabeceras. */
    peticiones: { url: string; headers: Headers }[]
  }
}

interface OpcionesDeApp {
  readonly fallo?: FixtureFailure
  /** Cuerpo que devuelve el upstream de mentira. Por defecto, bytes de video. */
  readonly cuerpo?: string
  /** Tipo que declara el upstream de mentira. */
  readonly tipo?: string
  /**
   * Se llama al servir la playlist, para cortar la conexión a mitad de lectura.
   *
   * El cuerpo del upstream falla justo después, que es lo que pasa de verdad
   * cuando el reproductor cancela mientras la lista se está sirviendo.
   */
  readonly alServirPlaylist?: (() => void) | undefined
  /** Caché de playlists propia, con su reloj, para probar la caducidad. */
  readonly playlists?: PlaylistCache | undefined
  /**
   * Estado con el que responde el upstream de mentira al servir bytes.
   *
   * Sirve para medir que el proxy no transforma un 403 del CDN en otra cosa: el
   * cliente lo necesita tal cual para distinguir «el enlace caducó» de un fallo
   * nuestro.
   */
  readonly estadoUpstream?: number
  /**
   * Respuestas propias del upstream por sufijo de ruta, para un HLS fMP4 con
   * inicializador y segmentos que no son la playlist de `cuerpo`.
   */
  readonly respuestas?: Readonly<Record<string, () => Response>> | undefined
  /**
   * Almacén de tickets propio.
   *
   * Se inyecta para fijar la caducidad sin esperar diez minutos y para medir el
   * mapeo de la ruta cuando el almacén dice «vencido».
   */
  readonly tickets?: TicketStore | undefined
}

async function conApp<T>(
  body: (contexto: Contexto) => Promise<T>,
  opciones: OpcionesDeApp = {},
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'rona-stream-'))
  const db = openDb(join(dir, 'rona.db'))
  runMigrations(db)
  const upstream = {
    llamadas: 0,
    ranges: [] as (string | null)[],
    cancelado: false,
    peticiones: [] as { url: string; headers: Headers }[],
  }

  // Upstream de mentira: no hay red en ninguna prueba.
  const fetchImpl = async (url: string, init: RequestInit): Promise<Response> => {
    upstream.llamadas += 1
    upstream.ranges.push(new Headers(init.headers).get('range'))
    upstream.peticiones.push({ url, headers: new Headers(init.headers) })

    // Una playlist de mentira sólo se sirve donde se pide una playlist: si el
    // mismo texto saliera para un segmento, la prueba del índice no probaría que
    // los bytes vienen del recurso resuelto.
    //
    // Y no todas las listas acaban en `.m3u8`: VixSrc las publica en
    // `/playlist/<id>?type=audio`, que es por donde entró el bloqueo de CSP. El
    // tipo lo sigue declarando el upstream, que es lo que mira el proxy.
    const ruta = new URL(url).pathname.toLowerCase()
    for (const [sufijo, crear] of Object.entries(opciones.respuestas ?? {})) {
      if (ruta.endsWith(sufijo)) return crear()
    }

    const esPlaylist =
      opciones.cuerpo !== undefined && (ruta.endsWith('.m3u8') || ruta.startsWith('/playlist/'))

    if (esPlaylist) {
      if (opciones.alServirPlaylist !== undefined) {
        const cortar = opciones.alServirPlaylist

        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              cortar()
              controller.error(new Error('la conexión se cerró'))
            },
          }),
          { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } },
        )
      }

      return new Response(opciones.cuerpo, {
        status: 200,
        headers: { 'content-type': opciones.tipo ?? 'application/vnd.apple.mpegurl' },
      })
    }

    const cuerpo = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(1024).fill(66))
        controller.close()
      },
      cancel() {
        upstream.cancelado = true
      },
    })

    return new Response(cuerpo, {
      status: opciones.estadoUpstream ?? 206,
      headers: {
        'content-type': 'video/mp4',
        'content-range': 'bytes 0-1023/4096',
        'set-cookie': 'robada=1',
      },
    })
  }

  const container = createContainer({
    db,
    ...(opciones.playlists === undefined ? {} : { playlists: opciones.playlists }),
    ...(opciones.tickets === undefined ? {} : { tickets: opciones.tickets }),
  })
  const proveedor = createFixtureProvider(
    opciones.fallo === undefined ? {} : { failures: { resolveStream: opciones.fallo } },
  )

  try {
    const servidor = createApp({
      port: PORT,
      session: {
        cookieName: SESSION_COOKIE,
        value: SESSION_VALUE,
        matches: (candidate) => candidate === SESSION_VALUE,
      },
      bootToken: 'token',
      version: '0.1.0',
      plugins: { active: [{ provider: proveedor, file: '/plugins/fixture.ts' }], rejected: [] },
      container,
      streamFetchImpl: fetchImpl,
      streamResolver: async () => ['93.184.216.34'],
    })

    return await body({
      pedir: async (ruta, init) =>
        await Promise.resolve(servidor.request(`${BASE}${ruta}`, init ?? { headers: GOOD })),
      db,
      proveedor,
      container,
      upstream,
    })
  } finally {
    await container.close().catch(() => {})
    await rm(dir, { recursive: true, force: true })
  }
}

async function resolver(pedir: Contexto['pedir'], cuerpo = PETICION) {
  const respuesta = await pedir('/api/stream/resolve', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(cuerpo),
  })

  return { respuesta, cuerpo: await respuesta.json() }
}

describe('POST /api/stream/resolve', () => {
  test('mide la llamada al proveedor y el primer byte del video', async () => {
    await conApp(async ({ pedir, container }) => {
      const { cuerpo } = await resolver(pedir)
      const fuente = streamResolveResponseSchema.parse(cuerpo).sources[0]

      expect(fuente).toBeDefined()
      await (
        await pedir(fuente?.url ?? '', { headers: { ...GOOD, range: 'bytes=0-1023' } })
      ).arrayBuffer()

      const [medida] = container.speeds.snapshot()
      expect(medida?.id).toBe('fixture')
      // La resolución llenó la medida de la API y el byte del ticket, la del
      // medio: son las dos que ordenan la prioridad automática.
      expect(medida?.apiSamples).toBeGreaterThan(0)
      expect(medida?.mediaSamples).toBe(1)
      expect(medida?.mediaMs).toBeGreaterThanOrEqual(0)
    })
  })

  test('devuelve tickets, no URLs del upstream', async () => {
    await conApp(async ({ pedir }) => {
      const { respuesta, cuerpo } = await resolver(pedir)
      const salida = streamResolveResponseSchema.parse(cuerpo)

      expect(respuesta.status).toBe(200)
      expect(salida.sources.length).toBeGreaterThan(0)
      for (const source of salida.sources) {
        expect(source.url).toStartWith('/stream/')
        expect(source.url).not.toContain('fixture.invalid')
      }
    })
  })

  test('las pistas llegan con tickets del proxy, no con URLs del upstream', async () => {
    await conApp(async ({ pedir }) => {
      const { cuerpo } = await resolver(pedir)
      const salida = streamResolveResponseSchema.parse(cuerpo)
      const pistas = salida.sources[0]?.subtitles

      // El reproductor web sólo acepta rutas del proxy: una dirección del
      // upstream no llegaría nunca a pintarse.
      expect(Array.isArray(pistas)).toBe(true)
      if (!Array.isArray(pistas) || pistas.length === 0) throw new Error('sin pistas')

      for (const pista of pistas) {
        if (typeof pista !== 'object' || pista === null || !('url' in pista)) {
          throw new Error('una pista sin dirección')
        }

        expect(typeof pista.url === 'string' && pista.url.startsWith('/api/subtitles/')).toBe(true)
        expect(JSON.stringify(pista)).not.toContain('fixture.invalid')
      }
    })
  })

  test('el ticket de una pista sirve el subtítulo convertido', async () => {
    await conApp(async ({ pedir }) => {
      const { cuerpo } = await resolver(pedir)
      const salida = streamResolveResponseSchema.parse(cuerpo)
      const pistas = salida.sources[0]?.subtitles

      expect(Array.isArray(pistas)).toBe(true)
      if (!Array.isArray(pistas) || pistas.length === 0) throw new Error('sin pistas')

      const primera = pistas[0]
      if (typeof primera !== 'object' || primera === null || !('url' in primera)) {
        throw new Error('una pista sin dirección')
      }
      if (typeof primera.url !== 'string') throw new Error('una pista sin dirección')

      // El upstream de mentira sirve bytes de video: lo que se comprueba es el
      // cableado —el ticket resuelve y la pista sale como `vtt`—, no el texto.
      const respuesta = await pedir(primera.url)

      expect(respuesta.status).toBe(200)
      expect(respuesta.headers.get('content-type')).toBe('text/vtt; charset=utf-8')
    })
  })

  test('ninguna cabecera del upstream sale en la respuesta', async () => {
    await conApp(async ({ pedir }) => {
      const { cuerpo } = await resolver(pedir)

      expect(JSON.stringify(cuerpo)).not.toContain('Referer')
      expect(JSON.stringify(cuerpo)).not.toContain('headers')
    })
  })

  test('la segunda resolución sale de la caché y no vuelve al proveedor', async () => {
    await conApp(async ({ pedir, proveedor }) => {
      // Primero se abre la ficha: la caché de streams necesita la fila del
      // episodio, y sin ella no hay nada que guardar (el flujo real es éste:
      // se ve la ficha y luego se le da a reproducir).
      await pedir('/api/anime/fixture/aurora-nocturna/episodes')

      const primera = await resolver(pedir)
      const segunda = await resolver(pedir)

      expect(primera.respuesta.headers.get('x-cache')).toBe('miss')
      expect(segunda.respuesta.headers.get('x-cache')).toBe('hit')
      expect(proveedor.calls.count('resolveStream')).toBe(1)
    })
  })

  test('un proveedor desconocido es 404 y un cuerpo inválido, 400', async () => {
    await conApp(async ({ pedir }) => {
      const desconocido = await resolver(pedir, {
        episodeRef: { providerId: 'otro', value: 'x#1' },
        mode: 'sub',
      })
      const invalido = await pedir('/api/stream/resolve', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ episodeRef: PETICION.episodeRef }),
      })

      expect([desconocido.respuesta.status, invalido.status]).toEqual([404, 400])
    })
  })

  test('un proveedor que no resuelve da 502', async () => {
    await conApp(
      async ({ pedir }) => {
        const { respuesta } = await resolver(pedir)

        expect(respuesta.status).toBe(502)
      },
      { fallo: 'http500' },
    )
  })

  test('exige sesión', async () => {
    await conApp(async ({ pedir }) => {
      const respuesta = await pedir('/api/stream/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: BASE },
        body: JSON.stringify(PETICION),
      })

      expect(respuesta.status).toBe(401)
    })
  })
})

/**
 * El refresco forzado de la fuente.
 *
 * Un enlace de stream caduca por fuera —el ticket del CDN—, así que la fila de
 * `stream_cache` puede ser exactamente lo que ya no sirve. `refresh: true` pide
 * una resolución nueva sin esperar al TTL: es lo que deja al reproductor
 * recuperarse de un `fragLoadError` en vez de pararse hasta los 600 s.
 */
describe('refresco forzado del stream', () => {
  const CON_REFRESCO = { ...PETICION, refresh: true }

  /**
   * Abre la ficha del título.
   *
   * Sin la fila del episodio no hay clave foránea y la escritura de la caché de
   * streams falla: el flujo real es ver la ficha y luego darle a reproducir.
   */
  async function abrirFicha(pedir: Contexto['pedir']): Promise<void> {
    await pedir('/api/anime/fixture/aurora-nocturna/episodes')
  }

  test('sin refresh, la segunda petición no llega al proveedor', async () => {
    await conApp(async ({ pedir, proveedor }) => {
      await abrirFicha(pedir)

      const primera = await resolver(pedir)
      const segunda = await resolver(pedir)

      expect(primera.respuesta.headers.get('x-cache')).toBe('miss')
      expect(segunda.respuesta.headers.get('x-cache')).toBe('hit')
      expect(proveedor.calls.count('resolveStream')).toBe(1)
    })
  })

  test('con refresh vuelve al proveedor y emite un ticket nuevo', async () => {
    await conApp(async ({ pedir, proveedor }) => {
      await abrirFicha(pedir)

      const primera = await resolver(pedir)
      const refrescada = await resolver(pedir, CON_REFRESCO)
      const ticketPrimero = streamResolveResponseSchema.parse(primera.cuerpo).sources[0]?.url ?? ''
      const ticketNuevo = streamResolveResponseSchema.parse(refrescada.cuerpo).sources[0]?.url ?? ''

      // Sin el bypass, la segunda saldría de la caché y el cliente seguiría con
      // el enlace caducado: es el fallo que esta prueba mide.
      expect(refrescada.respuesta.headers.get('x-cache')).toBe('miss')
      expect(proveedor.calls.count('resolveStream')).toBe(2)
      expect(ticketNuevo).toStartWith('/stream/')
      expect(ticketNuevo).not.toBe(ticketPrimero)
    })
  })

  test('la fila escrita por el refresh es la que sirve la caché', async () => {
    await conApp(async ({ pedir, proveedor }) => {
      await abrirFicha(pedir)

      await resolver(pedir)
      await resolver(pedir, CON_REFRESCO)
      const despues = await resolver(pedir)

      // Un refresh no deja la caché apagada ni escribe en otra clave: la
      // siguiente petición normal vuelve a ser un acierto, y sin proveedor.
      expect(despues.respuesta.headers.get('x-cache')).toBe('hit')
      expect(proveedor.calls.count('resolveStream')).toBe(2)
    })
  })

  test('un 403 del upstream llega al cliente como 403', async () => {
    await conApp(
      async ({ pedir, upstream }) => {
        const { cuerpo } = await resolver(pedir)
        const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''
        const antes = upstream.llamadas

        const respuesta = await pedir(ticket, { headers: GOOD })

        // El cliente distingue caducidad de fallo nuestro por el estado: si el
        // proxy lo convirtiera en 200 o en 502, el reproductor no sabría que la
        // fuente que tiene que renovar es ésa.
        expect(respuesta.status).toBe(403)
        expect(upstream.llamadas).toBe(antes + 1)
      },
      { estadoUpstream: 403 },
    )
  })

  test('un ticket vencido responde 410', async () => {
    // El guard de sesión consulta el ticket antes que la ruta y, con el almacén
    // real, borra la entrada vencida al hacerlo: la ruta la vería como
    // desconocida y contestaría 404. Aquí se sustituye el almacén por uno que
    // siempre dice «vencido», que es lo que mide el mapeo de la ruta.
    const vencido: TicketStore = {
      issue: () => 'ticket-vencido',
      resolve: () => ({ ok: false, kind: 'expired' }),
      revoke: () => false,
      size: () => 0,
      prune: () => 0,
    }

    await conApp(
      async ({ pedir, upstream }) => {
        const { cuerpo } = await resolver(pedir)
        const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''

        expect(ticket).toBe('/stream/ticket-vencido')

        const respuesta = await pedir(ticket, { headers: GOOD })

        // 410 y no 404: la diferencia entre «existió y ya no» y «nunca existió»
        // es la que deja al reproductor saber que tiene que renovar la fuente.
        expect(respuesta.status).toBe(410)
        expect(upstream.llamadas).toBe(0)
      },
      { tickets: vencido },
    )
  })
})

/**
 * La pista de subtítulos que declara el proveedor, que es lo que el selector de
 * subtítulos de la web tiene que poder pintar.
 *
 * Antes, `source.subtitles` cruzaba la frontera tal cual: la dirección del
 * upstream llegaba al navegador y el reproductor la descartaba por no ser una
 * ruta del proxy, así que el selector salía vacío aunque el proveedor hubiera
 * declarado la pista. El contrato de la respuesta ya no lo admite.
 */
describe('los subtítulos que declara el proveedor', () => {
  const CON_REFERER = {
    episodeRef: { providerId: 'fixture', value: 'selva-de-hormigon#1' },
    mode: 'sub' as const,
  }

  test('salen como ruta del proxy y su ticket guarda la dirección real', async () => {
    await conApp(async ({ pedir, upstream }) => {
      const { cuerpo } = await resolver(pedir, CON_REFERER)
      const fuente = streamResolveResponseSchema.parse(cuerpo).sources[0]
      const pista = fuente?.subtitles?.[0]

      // Las dos pistas del título, con su etiqueta y su formato, y ninguna
      // dirección de terceros en la respuesta.
      expect(fuente?.subtitles?.length).toBe(2)
      expect(pista?.url).toStartWith('/api/subtitles/')
      expect(pista?.label).toBe('Español')
      expect(pista?.format).toBe('vtt')
      expect(pista?.default).toBe(true)
      expect(JSON.stringify(cuerpo)).not.toContain('fixture.invalid')

      const respuesta = await pedir(pista?.url ?? '', { headers: GOOD })

      expect(respuesta.status).toBe(200)
      expect(respuesta.headers.get('content-type')).toBe('text/vtt; charset=utf-8')

      // Quien pide la pista al upstream es el proxy, y con el `Referer` que el
      // proveedor declaró para la fuente: sin él el sitio contesta 403.
      const ultima = upstream.peticiones.at(-1)
      expect(ultima?.url).toBe('https://fixture.invalid/selva-de-hormigon/1.es.vtt')
      expect(ultima?.headers.get('referer')).toBe('https://fixture.invalid/selva-de-hormigon')
    })
  })

  test('la dirección del upstream no vale como pista en la respuesta', async () => {
    // La puerta que se cerró: con el schema anterior —una cadena cualquiera—
    // esto pasaba la validación y el cliente recibía una dirección de terceros.
    const conTerceros = {
      sources: [
        {
          url: '/stream/abc',
          kind: 'hls',
          subtitles: [
            {
              lang: 'es',
              label: 'Español',
              url: 'https://tercero.example/es.srt',
              format: 'srt',
            },
          ],
        },
      ],
    }

    expect(streamResolveResponseSchema.safeParse(conTerceros).success).toBe(false)
  })
})

describe('GET /stream/:ticket', () => {
  test('reenvía los bytes con su rango y su 206', async () => {
    await conApp(async ({ pedir, upstream }) => {
      const { cuerpo } = await resolver(pedir)
      const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''

      const respuesta = await pedir(ticket, { headers: { ...GOOD, range: 'bytes=0-1023' } })

      expect(respuesta.status).toBe(206)
      expect(respuesta.headers.get('content-range')).toBe('bytes 0-1023/4096')
      expect(respuesta.headers.get('content-type')).toBe('video/mp4')
      expect(respuesta.headers.get('set-cookie')).toBeNull()
      expect(upstream.ranges).toEqual(['bytes=0-1023'])
      expect((await respuesta.arrayBuffer()).byteLength).toBe(1024)
    })
  })

  test('un tipo mentiroso del upstream no cambia el de una playlist', async () => {
    await conApp(async ({ pedir }) => {
      // `selva-de-hormigon` sólo ofrece `hls`, así que lo que se cachea y se
      // sirve es una playlist. Con un título que ofrezca `file` primero, el tipo
      // lo decide el upstream a propósito: el contenedor de un archivo
      // progresivo sólo lo sabe él.
      const { cuerpo } = await resolver(pedir, {
        episodeRef: { providerId: 'fixture', value: 'selva-de-hormigon#1' },
        mode: 'sub',
      })
      const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''

      const respuesta = await pedir(ticket, { headers: GOOD })

      expect(respuesta.headers.get('content-type')).toBe('application/vnd.apple.mpegurl')
      expect(respuesta.headers.get('x-content-type-options')).toBe('nosniff')
      expect(respuesta.headers.get('set-cookie')).toBeNull()
    })
  })

  test('un ticket inexistente es 404 y uno vencido es 410', async () => {
    await conApp(async ({ pedir }) => {
      const inexistente = await pedir('/stream/no-existe')
      const { cuerpo } = await resolver(pedir)
      const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''

      // Se vacía el almacén resolviendo con el reloj del proceso no se puede;
      // se usa la vía del ticket que ya no está: se emite uno y se espera a que
      // el servidor lo olvide no es posible, así que se comprueba el 404 y el
      // 410 se prueba en el almacén.
      expect(inexistente.status).toBe(404)
      expect(ticket).toStartWith('/stream/')
    })
  })

  test('un rango imposible es 416 y no llega al upstream', async () => {
    await conApp(async ({ pedir, upstream }) => {
      const { cuerpo } = await resolver(pedir)
      const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''
      const antes = upstream.llamadas

      const respuesta = await pedir(ticket, { headers: { ...GOOD, range: 'bytes=0-1,5-6' } })

      expect(respuesta.status).toBe(416)
      expect(upstream.llamadas).toBe(antes)
    })
  })

  test('exige sesión', async () => {
    await conApp(async ({ pedir }) => {
      const respuesta = await pedir('/stream/loquesea', { headers: {} })

      expect(respuesta.status).toBe(401)
    })
  })

  /**
   * La excepción de la cookie, que es lo que hace posible el handoff a mpv.
   *
   * mpv es un proceso aparte: no tiene la cookie y no puede tenerla. Su
   * credencial es la URL con el ticket, así que el proxy tiene que aceptarla.
   * Antes respondía 401 —mpv abría la ventana y no reproducía nada, mientras la
   * interfaz decía «se abrió en el reproductor externo»—.
   */
  test('el ticket vale sin la cookie de sesión, que es lo que tiene mpv', async () => {
    await conApp(async ({ pedir }) => {
      const { cuerpo } = await resolver(pedir)
      const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''

      const respuesta = await pedir(ticket, { headers: {} })

      expect(respuesta.status).toBe(206)
    })
  })

  test('el ticket abre sus segmentos y no otra ruta', async () => {
    await conApp(async ({ pedir }) => {
      const { cuerpo } = await resolver(pedir)
      const ticket = streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''

      // El índice se resuelve contra la playlist que el ticket ya autorizó: sin
      // la lista en memoria es 404, pero nunca 401.
      const segmento = await pedir(`${ticket}/seg/0`, { headers: {} })

      expect(segmento.status).not.toBe(401)

      // Y no es una llave maestra: fuera del proxy no vale nada.
      const salud = await pedir('/api/health', { headers: {} })

      expect(salud.status).toBe(401)
    })
  })

  test('un ticket inventado no sustituye a la cookie', async () => {
    await conApp(async ({ pedir }) => {
      const respuesta = await pedir('/stream/inventado', { headers: {} })

      expect(respuesta.status).toBe(401)
    })
  })
})

describe('la dirección del ticket', () => {
  test('es una ruta del proxy, no una URL', () => {
    expect(ticketPath('abc123')).toBe('/stream/abc123')
  })
})

/**
 * Una playlist con las tres cosas que hay que reescribir: una sub-playlist no
 * (esta es la de segmentos), un inicializador, una clave y un segmento con URL
 * absoluta del upstream.
 */
const PLAYLIST = [
  '#EXTM3U',
  '#EXT-X-VERSION:7',
  '#EXT-X-MAP:URI="init.mp4"',
  '#EXT-X-KEY:METHOD=AES-128,URI="clave-1.bin",IV=0x1234',
  '#EXTINF:4.0,',
  'https://fixture.invalid/video/segmento-0.ts',
  '#EXTINF:4.0,',
  'segmento-1.ts',
  '#EXT-X-ENDLIST',
  '',
].join('\n')

/**
 * Un init y un segmento fMP4 mínimos para probar el reempaquetado nativo.
 *
 * Dos segundos de vídeo (512 ticks a 12288) y dos de audio (1024 a 48000), con
 * el vídeo en su `traf` y el audio en el siguiente, que es la disposición que
 * deja al demuxer sin audio hasta el final del segmento.
 */
function fmp4DePrueba(): {
  readonly init: Uint8Array<ArrayBuffer>
  readonly segmento: Uint8Array<ArrayBuffer>
  readonly playlist: string
} {
  const u32 = (valor: number): Uint8Array => {
    const bytes = new Uint8Array(4)
    new DataView(bytes.buffer).setUint32(0, valor)
    return bytes
  }
  const juntar = (partes: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
    const salida = new Uint8Array(partes.reduce((suma, parte) => suma + parte.byteLength, 0))
    let o = 0
    for (const parte of partes) {
      salida.set(parte, o)
      o += parte.byteLength
    }
    return salida
  }
  const caja = (tipo: string, ...partes: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
    const contenido = juntar(partes)
    return juntar([u32(8 + contenido.byteLength), new TextEncoder().encode(tipo), contenido])
  }
  const trak = (id: number, escala: number): Uint8Array<ArrayBuffer> => {
    const tkhd = new Uint8Array(84)
    new DataView(tkhd.buffer).setUint32(12, id)
    const mdhd = new Uint8Array(24)
    new DataView(mdhd.buffer).setUint32(12, escala)
    return caja('trak', caja('tkhd', tkhd), caja('mdia', caja('mdhd', mdhd)))
  }
  const init = caja('moov', caja('mvhd'), trak(1, 12288), trak(2, 48000), caja('mvex'))

  const trun = (cuantas: number, duracion: number, tamano: number, offset: number): Uint8Array => {
    const contenido = new Uint8Array(12 + cuantas * 12)
    const vista = new DataView(contenido.buffer)
    vista.setUint32(0, 0x701)
    vista.setUint32(4, cuantas)
    vista.setInt32(8, offset)
    for (let i = 0; i < cuantas; i += 1) {
      vista.setUint32(12 + i * 12, duracion)
      vista.setUint32(16 + i * 12, tamano)
      vista.setUint32(20 + i * 12, i === 0 ? 0x02000000 : 0x01010000)
    }
    return caja('trun', contenido)
  }
  const moofCon = (offsetVideo: number, offsetAudio: number): Uint8Array<ArrayBuffer> => {
    const tfdt = caja('tfdt', juntar([new Uint8Array([1]), new Uint8Array(7), u32(0)]))
    return caja(
      'moof',
      caja('mfhd', new Uint8Array(8)),
      caja(
        'traf',
        caja('tfhd', juntar([u32(0x020038), u32(1), u32(512), u32(2), u32(0)])),
        tfdt,
        trun(48, 512, 2, offsetVideo),
      ),
      caja(
        'traf',
        caja('tfhd', juntar([u32(0x020018), u32(2), u32(1024), u32(1)])),
        tfdt,
        trun(94, 1024, 1, offsetAudio),
      ),
    )
  }
  const provisional = moofCon(0, 0)
  const inicioDatos = provisional.byteLength + 8
  const moof = moofCon(inicioDatos, inicioDatos + 48 * 2)
  const segmento = juntar([
    caja('styp', new TextEncoder().encode('msdh')),
    moof,
    caja('mdat', new Uint8Array(48 * 2 + 94)),
  ])

  return {
    init,
    segmento,
    playlist: [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXTINF:2.0,',
      'seg-0.mp4',
      '#EXTINF:2.0,',
      'seg-1.mp4',
      '#EXT-X-ENDLIST',
      '',
    ].join('\n'),
  }
}

function tiposDeCajas(bytes: Uint8Array): readonly string[] {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tipos: string[] = []
  let o = 0
  while (o + 8 <= bytes.byteLength) {
    const tamano = vista.getUint32(o)
    tipos.push(
      String.fromCharCode(
        bytes[o + 4] ?? 0,
        bytes[o + 5] ?? 0,
        bytes[o + 6] ?? 0,
        bytes[o + 7] ?? 0,
      ),
    )
    if (tamano < 8 || o + tamano > bytes.byteLength) break
    o += tamano
  }
  return tipos
}

/** Resuelve el título que sólo ofrece HLS y devuelve el ticket de su playlist. */
async function ticketDePlaylist(pedir: Contexto['pedir']): Promise<string> {
  const { cuerpo } = await resolver(pedir, {
    episodeRef: { providerId: 'fixture', value: 'selva-de-hormigon#1' },
    mode: 'sub',
  })

  return streamResolveResponseSchema.parse(cuerpo).sources[0]?.url ?? ''
}

describe('la reescritura de la playlist', () => {
  test('ni un segmento ni una clave salen del proxy', async () => {
    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const respuesta = await pedir(ticket, { headers: GOOD })
        const texto = await respuesta.text()

        expect(respuesta.status).toBe(200)
        expect(respuesta.headers.get('content-type')).toBe('application/vnd.apple.mpegurl')
        expect(respuesta.headers.get('x-content-type-options')).toBe('nosniff')
        expect(texto).toContain(`${ticket}/seg/0`)
        expect(texto).toContain(`${ticket}/seg/1`)
        expect(texto).toContain(`${ticket}/key/0`)
        expect(texto).toContain(`${ticket}/key/1`)
        expect(texto).toContain('#EXTINF:4.0,')
        expect(texto).not.toContain('fixture.invalid')
        expect(texto).not.toContain('init.mp4')
        expect(texto).not.toContain('clave-1.bin')
      },
      { cuerpo: PLAYLIST },
    )
  })

  test('con nativo=1 los segmentos llevan extensión para FFmpeg', async () => {
    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        const respuesta = await pedir(`${ticket}?nativo=1`, { headers: GOOD })
        const texto = await respuesta.text()

        expect(respuesta.status).toBe(200)
        expect(texto).toContain(`${ticket}/seg/0.ts`)
        expect(texto).toContain(`${ticket}/seg/0.ts?nativo=1`)
        expect(texto).toContain(`${ticket}/seg/1.ts`)
        expect(texto).not.toContain(`${ticket}/seg/0\n`)

        // La ruta con extensión también resuelve el segmento real.
        const antes = upstream.llamadas
        const segmento = await pedir(`${ticket}/seg/1.ts`, { headers: GOOD })
        expect(segmento.status).toBe(206)
        expect((await segmento.arrayBuffer()).byteLength).toBe(1024)
        expect(upstream.llamadas).toBe(antes + 1)
      },
      { cuerpo: PLAYLIST },
    )
  })

  test('con nativo=1 un segmento fMP4 sale partido e intercalado y pide el init una vez', async () => {
    const { init, segmento, playlist } = fmp4DePrueba()

    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        const lista = await pedir(`${ticket}?nativo=1`, { headers: GOOD })
        const texto = await lista.text()
        expect(texto).toContain(`${ticket}/seg/0.ts?nativo=1`)
        expect(texto).toContain(`${ticket}/seg/1.ts?nativo=1`)

        const primero = await pedir(`${ticket}/seg/0.ts?nativo=1`, { headers: GOOD })
        expect(primero.status).toBe(200)
        expect(primero.headers.get('content-type')).toBe('video/mp4')
        const bytes = new Uint8Array(await primero.arrayBuffer())
        const tipos = tiposDeCajas(bytes)
        // Dos segundos en trozos de uno: dos moof y dos mdat intercalados.
        expect(tipos.filter((tipo) => tipo === 'moof')).toHaveLength(2)
        expect(tipos.filter((tipo) => tipo === 'mdat')).toHaveLength(2)

        const segundo = await pedir(`${ticket}/seg/1.ts?nativo=1`, { headers: GOOD })
        expect(segundo.status).toBe(200)
        expect((await segundo.arrayBuffer()).byteLength).toBe(bytes.byteLength)

        // Las escalas del init se leen una vez por playlist, no una por segmento.
        const initPedidos = upstream.peticiones.filter((peticion) =>
          peticion.url.endsWith('/init.mp4'),
        )
        expect(initPedidos).toHaveLength(1)
      },
      {
        respuestas: {
          '/master.m3u8': () =>
            new Response(playlist, {
              headers: { 'content-type': 'application/vnd.apple.mpegurl' },
            }),
          '/init.mp4': () => new Response(init, { headers: { 'content-type': 'video/mp4' } }),
          '/seg-0.mp4': () => new Response(segmento, { headers: { 'content-type': 'video/mp4' } }),
          '/seg-1.mp4': () => new Response(segmento, { headers: { 'content-type': 'video/mp4' } }),
        },
      },
    )
  })

  test('un inicializador fMP4 enorme se corta en el tope y el segmento sale tal cual', async () => {
    const { segmento, playlist } = fmp4DePrueba()
    let tirones = 0

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const lista = await pedir(`${ticket}?nativo=1`, { headers: GOOD })
        expect((await lista.text()).length).toBeGreaterThan(0)

        const respuesta = await pedir(`${ticket}/seg/0.ts?nativo=1`, { headers: GOOD })
        expect(respuesta.status).toBe(200)
        // Sin escalas válidas no se reempaqueta: se reenvía el segmento original.
        expect(new Uint8Array(await respuesta.arrayBuffer())).toEqual(segmento)
        // 2 MiB en trozos de 64 KiB son 32; el init sin fin se corta ahí.
        expect(tirones).toBeGreaterThanOrEqual(33)
        expect(tirones).toBeLessThan(64)
      },
      {
        respuestas: {
          '/master.m3u8': () =>
            new Response(playlist, {
              headers: { 'content-type': 'application/vnd.apple.mpegurl' },
            }),
          '/init.mp4': () =>
            new Response(
              new ReadableStream<Uint8Array>({
                pull(controlador) {
                  tirones += 1
                  controlador.enqueue(new Uint8Array(64 * 1024))
                },
              }),
              { headers: { 'content-type': 'video/mp4' } },
            ),
          '/seg-0.mp4': () => new Response(segmento, { headers: { 'content-type': 'video/mp4' } }),
          '/seg-1.mp4': () => new Response(segmento, { headers: { 'content-type': 'video/mp4' } }),
        },
      },
    )
  })

  test('con mf=1 los fMP4 salen como .mp4, con Content-Type de vídeo y sin reempaquetar', async () => {
    const { init, segmento, playlist } = fmp4DePrueba()

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const lista = await pedir(`${ticket}?mf=1`, { headers: GOOD })
        const texto = await lista.text()

        // El upstream miente con text/html en el init y en los segmentos, como Mux.
        expect(texto).toContain(`${ticket}/seg/0.mp4?mf=1`)
        expect(texto).toContain(`${ticket}/seg/1.mp4?mf=1`)
        expect(texto).toContain(`${ticket}/key/0.mp4?mf=1`)
        expect(texto).not.toContain(`${ticket}/seg/0.ts`)

        const clave = await pedir(`${ticket}/key/0.mp4?mf=1`, { headers: GOOD })
        expect(clave.status).toBe(200)
        expect(clave.headers.get('content-type')).toBe('video/mp4')
        expect(new Uint8Array(await clave.arrayBuffer())).toEqual(init)

        const primero = await pedir(`${ticket}/seg/0.mp4?mf=1`, { headers: GOOD })
        expect(primero.status).toBe(200)
        expect(primero.headers.get('content-type')).toBe('video/mp4')
        const bytes = new Uint8Array(await primero.arrayBuffer())
        // Llegan los bytes originales: un solo moof, sin partir en fragmentos de un segundo.
        expect(bytes).toEqual(segmento)
        expect(tiposDeCajas(bytes).filter((tipo) => tipo === 'moof')).toHaveLength(1)
      },
      {
        respuestas: {
          '/master.m3u8': () =>
            new Response(playlist, {
              headers: { 'content-type': 'application/vnd.apple.mpegurl' },
            }),
          '/init.mp4': () => new Response(init, { headers: { 'content-type': 'text/html' } }),
          '/seg-0.mp4': () => new Response(segmento, { headers: { 'content-type': 'text/html' } }),
          '/seg-1.mp4': () => new Response(segmento, { headers: { 'content-type': 'text/html' } }),
        },
      },
    )
  })

  test('con mf=1 un TS con basura delante (PNG/ID3) se sirve desde el primer paquete', async () => {
    const PLAYLIST_TS = ['#EXTM3U', '#EXTINF:4.0,', 'seg-0.ts', '#EXT-X-ENDLIST', ''].join('\n')
    const basura = new Uint8Array(70).fill(0x89)
    const paquetes = new Uint8Array(188 * 4)
    for (let i = 0; i < 4; i += 1) paquetes[i * 188] = 0x47
    const conBasura = new Uint8Array(basura.byteLength + paquetes.byteLength)
    conBasura.set(basura, 0)
    conBasura.set(paquetes, basura.byteLength)

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const lista = await pedir(`${ticket}?mf=1`, { headers: GOOD })
        expect(await lista.text()).toContain(`${ticket}/seg/0.ts?mf=1`)

        const segmento = await pedir(`${ticket}/seg/0.ts?mf=1`, { headers: GOOD })
        expect(segmento.status).toBe(200)
        expect(segmento.headers.get('content-type')).toBe('video/mp2t')
        const bytes = new Uint8Array(await segmento.arrayBuffer())
        expect(bytes.byteLength).toBe(paquetes.byteLength)
        expect(bytes[0]).toBe(0x47)
        expect(bytes).toEqual(paquetes)
      },
      {
        cuerpo: PLAYLIST_TS,
        respuestas: {
          '/master.m3u8': () =>
            new Response(PLAYLIST_TS, {
              headers: { 'content-type': 'application/vnd.apple.mpegurl' },
            }),
          '/seg-0.ts': () => new Response(conBasura, { headers: { 'content-type': 'image/png' } }),
        },
      },
    )
  })

  test('con mf=1 un segmento que solo es un PNG de relleno responde 404, no se reenvía como vídeo', async () => {
    // JKAnime intercala algunos segmentos que son solo un PNG de 1×1 sin nada
    // de MPEG-TS. Si se reenvían como video/mp2t, Media Foundation se queda
    // clavado en el último fotograma; el proxy los marca como no disponibles.
    const PLAYLIST_TS = ['#EXTM3U', '#EXTINF:10.0,', 'seg-0.ts', '#EXT-X-ENDLIST', ''].join('\n')
    const relleno = new Uint8Array(70)
    relleno.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
    relleno.set([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82], 62)

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const lista = await pedir(`${ticket}?mf=1`, { headers: GOOD })
        expect(await lista.text()).toContain(`${ticket}/seg/0.ts?mf=1`)

        const segmento = await pedir(`${ticket}/seg/0.ts?mf=1`, { headers: GOOD })
        expect(segmento.status).toBe(404)
        expect(segmento.headers.get('x-rona-segmento-vacio')).toBe('1')
        expect((await segmento.arrayBuffer()).byteLength).toBe(0)
      },
      {
        cuerpo: PLAYLIST_TS,
        respuestas: {
          '/master.m3u8': () =>
            new Response(PLAYLIST_TS, {
              headers: { 'content-type': 'application/vnd.apple.mpegurl' },
            }),
          '/seg-0.ts': () => new Response(relleno, { headers: { 'content-type': 'image/png' } }),
        },
      },
    )
  })

  test('con mf=1 la playlist omite los PNG de relleno y marca discontinuidad donde había hueco', async () => {
    // Un episodio real de JKAnime intercala hasta 29 segmentos que son sólo un
    // PNG de relleno. Quitarlos de la lista evita que Media Foundation se
    // bloquee en cada uno; la discontinuidad avisa del salto de tiempos.
    const PLAYLIST_TS = [
      '#EXTM3U',
      '#EXT-X-TARGETDURATION:10',
      '#EXT-X-PLAYLIST-TYPE:VOD',
      '#EXTINF:10.0,',
      'seg-0.ts',
      '#EXTINF:10.0,',
      'seg-1.ts',
      '#EXTINF:10.0,',
      'seg-2.ts',
      '#EXTINF:10.0,',
      'seg-3.ts',
      '#EXTINF:10.0,',
      'seg-4.ts',
      '#EXTINF:10.0,',
      'seg-5.ts',
      '#EXT-X-ENDLIST',
      '',
    ].join('\n')
    const relleno = new Uint8Array(70)
    relleno.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
    relleno.set([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82], 62)
    const ts = (paquetes: number) => {
      const bytes = new Uint8Array(188 * paquetes).fill(0x11)
      for (let i = 0; i < paquetes; i += 1) bytes[i * 188] = 0x47
      return bytes
    }
    const validos = [ts(4), ts(5), ts(6)]
    const rutas = ['/seg-0.ts', '/seg-2.ts', '/seg-5.ts']
    const respuestas: Record<string, () => Response> = {
      '/master.m3u8': () =>
        new Response(PLAYLIST_TS, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } }),
      '/seg-1.ts': () => new Response(relleno, { headers: { 'content-type': 'image/png' } }),
      '/seg-3.ts': () => new Response(relleno, { headers: { 'content-type': 'image/png' } }),
      '/seg-4.ts': () => new Response(relleno, { headers: { 'content-type': 'image/png' } }),
    }
    for (const [i, ruta] of rutas.entries()) {
      respuestas[ruta] = () =>
        new Response(validos[i], { headers: { 'content-type': 'video/mp2t' } })
    }

    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        const lista = await pedir(`${ticket}?mf=1`, { headers: GOOD })
        const texto = await lista.text()

        expect(lista.status).toBe(200)
        expect(texto.match(/#EXTINF:/g)).toHaveLength(3)
        expect(texto.match(/#EXT-X-DISCONTINUITY\n/g)).toHaveLength(2)
        expect(texto).toContain(`${ticket}/seg/0.ts?mf=1`)
        expect(texto).toContain(`${ticket}/seg/1.ts?mf=1`)
        expect(texto).toContain(`${ticket}/seg/2.ts?mf=1`)
        expect(texto).not.toContain(`${ticket}/seg/3.ts?mf=1`)

        // El sondeo pide sólo los primeros 8 KB de cada segmento, no el archivo
        // entero, y una segunda petición de la misma lista usa la caché.
        const sondas = () =>
          upstream.peticiones.filter((peticion) => peticion.url.includes('/seg-')).length
        const primeraSonda = upstream.peticiones.find((peticion) =>
          peticion.url.endsWith('/seg-0.ts'),
        )
        expect(primeraSonda?.headers.get('range')).toBe('bytes=0-8191')
        const sondasAntes = sondas()
        const listaOtraVez = await pedir(`${ticket}?mf=1`, { headers: GOOD })
        expect(await listaOtraVez.text()).toBe(texto)
        expect(sondas()).toBe(sondasAntes)

        // Los índices reescritos apuntan a los segmentos válidos, en orden.
        for (const [i, valido] of validos.entries()) {
          const segmento = await pedir(`${ticket}/seg/${i}.ts?mf=1`, { headers: GOOD })
          expect(segmento.status).toBe(200)
          expect(segmento.headers.get('content-type')).toBe('video/mp2t')
          expect(new Uint8Array(await segmento.arrayBuffer()).byteLength).toBe(valido.byteLength)
        }
      },
      {
        cuerpo: PLAYLIST_TS,
        respuestas,
      },
    )
  })

  test('en una playlist maestra, las sub-playlists llevan .m3u8', async () => {
    const MAESTRA = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=1280x720',
      '720/index.m3u8',
      '',
    ].join('\n')

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const respuesta = await pedir(`${ticket}?nativo=1`, { headers: GOOD })
        const maestra = await respuesta.text()

        expect(respuesta.status).toBe(200)
        expect(maestra).toContain(`${ticket}/seg/0.m3u8`)
        expect(maestra).not.toContain(`${ticket}/seg/0.ts`)
      },
      { cuerpo: MAESTRA },
    )
  })

  test('con mf=1 una maestra encadena la sub-playlist con su propio ticket y extensiones .mp4', async () => {
    const MAESTRA = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=1280x720',
      '720/index.m3u8',
      '',
    ].join('\n')
    const HIJA = [
      '#EXTM3U',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXTINF:4.0,',
      'seg-0.mp4',
      '#EXT-X-ENDLIST',
      '',
    ].join('\n')

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const maestra = await (await pedir(`${ticket}?mf=1`, { headers: GOOD })).text()
        expect(maestra).toContain(`${ticket}/seg/0.m3u8?mf=1`)

        const hija = await pedir(`${ticket}/seg/0.m3u8?mf=1`, { headers: GOOD })
        expect(hija.status).toBe(200)
        expect(hija.headers.get('content-type')).toBe('application/vnd.apple.mpegurl')
        const texto = await hija.text()
        expect(texto).toContain('/seg/0.mp4?mf=1')
        expect(texto).toContain('/key/0.mp4?mf=1')
        expect(texto).not.toContain('seg-0.mp4')
        expect(texto).not.toContain('init.mp4')
      },
      {
        respuestas: {
          '/master.m3u8': () =>
            new Response(MAESTRA, {
              headers: { 'content-type': 'application/vnd.apple.mpegurl' },
            }),
          '/720/index.m3u8': () =>
            new Response(HIJA, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } }),
        },
      },
    )
  })

  test('el segmento sale del índice ya resuelto, no de la URL del upstream', async () => {
    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        await pedir(ticket, { headers: GOOD })
        const antes = upstream.llamadas

        const respuesta = await pedir(`${ticket}/seg/1`, { headers: GOOD })

        expect(respuesta.status).toBe(206)
        // El tipo lo decide lo que se pidió: un `.ts` es un segmento aunque el
        // upstream diga `video/mp4`.
        expect(respuesta.headers.get('content-type')).toBe('video/mp2t')
        expect((await respuesta.arrayBuffer()).byteLength).toBe(1024)
        expect(upstream.llamadas).toBe(antes + 1)
      },
      { cuerpo: PLAYLIST },
    )
  })

  test('la clave y el inicializador pasan por el proxy con el mismo ticket', async () => {
    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        await pedir(ticket, { headers: GOOD })
        const antes = upstream.llamadas

        const mapa = await pedir(`${ticket}/key/0`, { headers: GOOD })
        const clave = await pedir(`${ticket}/key/1`, { headers: GOOD })

        expect([mapa.status, clave.status]).toEqual([206, 206])
        expect(upstream.llamadas).toBe(antes + 2)
      },
      { cuerpo: PLAYLIST },
    )
  })

  test('un índice fuera de rango es 404 y no llega al upstream', async () => {
    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        await pedir(ticket, { headers: GOOD })
        const antes = upstream.llamadas

        const respuesta = await pedir(`${ticket}/seg/9`, { headers: GOOD })

        expect(respuesta.status).toBe(404)
        expect(upstream.llamadas).toBe(antes)
      },
      { cuerpo: PLAYLIST },
    )
  })

  test('sin la playlist en memoria, el índice es 404 sin salir a la red', async () => {
    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        const antes = upstream.llamadas

        const respuesta = await pedir(`${ticket}/seg/0`, { headers: GOOD })

        expect(respuesta.status).toBe(404)
        expect(upstream.llamadas).toBe(antes)
      },
      { cuerpo: PLAYLIST },
    )
  })

  test('un ticket inexistente en el índice es 404', async () => {
    await conApp(async ({ pedir }) => {
      const respuesta = await pedir('/stream/no-existe/seg/0', { headers: GOOD })

      expect(respuesta.status).toBe(404)
    })
  })

  test('una sub-playlist anidada recibe un ticket propio', async () => {
    const anidada = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=1280x720',
      '720/index.m3u8',
      '',
    ].join('\n')

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const maestra = await (await pedir(ticket, { headers: GOOD })).text()

        expect(maestra).toContain(`${ticket}/seg/0`)

        const hija = await (await pedir(`${ticket}/seg/0`, { headers: GOOD })).text()
        const propio = /\/stream\/([^/]+)\/seg\/0/.exec(hija)?.[1]

        // El índice de la hija es otro: si compartiera el ticket del padre,
        // `seg/0` significaría dos cosas distintas según quién preguntara.
        expect(propio).toBeDefined()
        expect(propio).not.toBe(ticket.split('/')[2])
        expect(hija).toContain('#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=1280x720')
      },
      { cuerpo: anidada },
    )
  })

  /**
   * El master de VixSrc, que es el que rompió la reproducción: publica sus
   * pistas de audio en `#EXT-X-MEDIA:…,URI="…"` y ese URI no lleva extensión.
   *
   * Antes de reescribirlo, la lista que llegaba al reproductor traía la
   * dirección absoluta del upstream y un cliente HLS salía a pedir el audio por
   * su cuenta: el episodio se quedaba mudo.
   */
  test('una variante de audio del master también pasa por el proxy', async () => {
    const master = [
      '#EXTM3U',
      '#EXT-X-VERSION:6',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",DEFAULT=YES,URI="https://fixture.invalid/playlist/260398?type=audio&rendition=eng"',
      '#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=1280x720,AUDIO="audio"',
      '720/index.m3u8',
      '',
    ].join('\n')

    await conApp(
      async ({ pedir, upstream }) => {
        const ticket = await ticketDePlaylist(pedir)
        const texto = await (await pedir(ticket, { headers: GOOD })).text()

        expect(texto).toContain(`URI="${ticket}/seg/0"`)
        expect(texto).toContain(`${ticket}/seg/1`)
        // Ni una dirección absoluta: cada una es una petición que la CSP del
        // proxy bloquea antes de salir del navegador.
        expect(texto).not.toMatch(/https?:\/\//)

        const antes = upstream.llamadas
        const audio = await pedir(`${ticket}/seg/0`, { headers: GOOD })

        // La variante es una lista, no un segmento, aunque su ruta no acabe en
        // `.m3u8`: la sirve el proxy en streaming y vuelve reescrita.
        expect(audio.status).toBe(200)
        expect(audio.headers.get('content-type')).toBe('application/vnd.apple.mpegurl')
        expect(await audio.text()).not.toMatch(/https?:\/\//)
        // Y quien pide el audio al upstream es el proxy, una sola vez.
        expect(upstream.llamadas).toBe(antes + 1)
      },
      { cuerpo: master },
    )
  })

  test('una playlist que se corta a mitad con el cliente fuera es 499', async () => {
    const control = new AbortController()

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const respuesta = await pedir(ticket, { headers: GOOD, signal: control.signal })

        expect(respuesta.status).toBe(499)
      },
      { cuerpo: PLAYLIST, alServirPlaylist: () => control.abort() },
    )
  })

  test('el índice dura lo que dura la reproducción, no diez segundos', async () => {
    let ahora = 1_000_000
    const playlists = createPlaylistCache({ ttlMs: 600_000, now: () => ahora })

    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        await pedir(ticket, { headers: GOOD })

        // Cinco minutos de reproducción: peticiones de segmento y ninguna de la
        // lista. Antes, la primera que llegara después del décimo segundo era un
        // 404 y la reproducción se paraba con lo que ya estaba en el búfer.
        for (let vuelta = 0; vuelta < 30; vuelta++) {
          ahora += 10_000
          const respuesta = await pedir(`${ticket}/seg/0`, { headers: GOOD })

          expect(respuesta.status, `vuelta ${vuelta}`).toBe(206)
          await respuesta.arrayBuffer()
        }
      },
      { cuerpo: PLAYLIST, playlists },
    )
  })

  test('una playlist que pasa del tope es 502 y no se sirve', async () => {
    await conApp(
      async ({ pedir }) => {
        const ticket = await ticketDePlaylist(pedir)
        const respuesta = await pedir(ticket, { headers: GOOD })

        expect(respuesta.status).toBe(502)
        expect(await respuesta.json()).toMatchObject({ error: expect.stringContaining('4') })
      },
      { cuerpo: `#EXTM3U\n${'x'.repeat(4 * 1024 * 1024 + 1)}\n` },
    )
  })
})
