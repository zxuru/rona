/**
 * Composición de la aplicación HTTP.
 *
 * Los guards se montan aquí, en un solo sitio, sobre `/api/*` y `/stream/*`. El
 * test de tabla de rutas recorre lo que quede registrado y falla si alguna ruta
 * protegida no pasa por ellos, así que añadir una ruta nueva sin protección
 * rompe el build en lugar de pasar desapercibido.
 *
 * Aquí no se sirve ninguna interfaz web: el cliente de escritorio es nativo
 * (Qt, en `nativo/`) y consume la API por HTTP. El servidor sólo expone rutas,
 * el proxy de medios y la salud.
 */

import {
  AppError,
  type ConfigPaths,
  DEV_BOOT_NEXT_PARAM,
  DEV_BOOT_PATH,
  errorResponseSchema,
  type Features,
  healthResponseSchema,
  type Logger,
  resolveFeatures,
} from '@rona/core'
import type { FetchLike, RemuxFn, Resolver } from '@rona/media-proxy'
import type { LoadReport } from '@rona/provider-sdk'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type AniListCatalog, createAniListCatalog } from './anilist/catalog'
import { anilistOfflineFromEnv, createAniListClient } from './anilist/client'
import { registerLogin } from './auth'
import { BOOT_PARAM, bootstrapHandler } from './bootstrap'
import type { ServerContainer } from './container'
import { createDownloadQueue } from './downloads/queue'
import { hostGuard } from './middleware/host-guard'
import { originGuard } from './middleware/origin-guard'
import { securityHeaders } from './middleware/security-headers'
import { sessionGuard } from './middleware/session-guard'
import { tokenGuard } from './middleware/token-guard'
import { type PartyFetch, registerRemotePartyRoutes } from './party/remote'
import { registerPartyRoutes } from './party/routes'
import { PROTECTED_PREFIXES } from './paths'
import { createProviderHub } from './provider-hub'
import { acotarAProveedoresActivos } from './provider-scope'
import { enabledProviderFiles } from './repo-store'
import { registerAniListRoutes } from './routes/anilist'
import { findProvider, registerAnimeRoutes } from './routes/anime'
import { registerAplicacionRoutes } from './routes/aplicacion'
import { registerCastRoutes, registerCastSessionRoutes } from './routes/cast'
import { registerCoverRoute } from './routes/cover'
import { registerDetailRoutes } from './routes/detail'
import { registerFeedRoute, registerRecentRoute } from './routes/discovery'
import { registerDownloadsRoute } from './routes/downloads'
import { registerEpisodesRoute } from './routes/episodes'
import { registerFavoritesRoutes } from './routes/favorites'
import { registerListsRoutes } from './routes/lists'
import { registerPlanToWatchRoutes } from './routes/plan-to-watch'
import { registerPlayRoutes } from './routes/play'
import { registerPresenceRoutes } from './routes/presence'
import { registerProfileRoutes } from './routes/profile'
import { registerProviderReposRoutes } from './routes/provider-repos'
import { type PluginReport, registerProvidersRoute, summarizePlugins } from './routes/providers'
import { registerRecommendationsRoute, registerTrendingRoute } from './routes/recommendations'
import { registerProviderRoute } from './routes/register-provider'
import { registerSearchRoute } from './routes/search'
import { registerSettingsRoute } from './routes/settings'
import { registerSkipTimesRoute } from './routes/skip-times'
import { registerStreamRoutes } from './routes/stream'
import { registerSubtitlesRoute } from './routes/subtitles'
import { registerTasteRoutes } from './routes/taste'
import { registerWatchRoutes } from './routes/watch'
import { registerWatchedTitlesRoutes } from './routes/watched-titles'
import { createTokenSession, type Session } from './session'

/** Puerto conocido en el momento de montar la aplicación, o función que lo lee. */
export type PortSource = number | (() => number)

/**
 * Lo que el modo servidor añade al guard de `Host` y al de `Origin`.
 *
 * Lo calcula el arranque a partir de `RONA_HOST` y `RONA_PUBLIC_ORIGIN`;
 * el servidor no lee variables de entorno para decidir a quién acepta.
 */
export interface NetworkPolicy {
  readonly extraHosts: readonly string[]
  readonly allowAnyHost: boolean
  readonly extraOrigins: readonly string[]
  readonly sameOrigin: boolean
}

/** Reexportado para no obligar a nadie a saber de qué archivo sale. */
export type { ProviderSummary } from '@rona/core'

/** El informe de proveedores que consumen la app y las rutas. */
export type { PluginReport } from './routes/providers'

/** Lo que el arranque móvil lee antes de montar la aplicación. */
export { disabledProvidersOf } from './routes/settings'

/** Configuración del watch party. Apagado salvo que el arranque lo encienda. */
export interface PartyOptions {
  readonly enabled: boolean
  /** Reloj monótono del coordinador; en pruebas, de mentira. */
  readonly now?: () => number
  readonly ttlMs?: number
  /** Direcciones que se enseñan al anfitrión; en pruebas, fijas. */
  readonly urls?: (port: number) => string[]
  /** `fetch` que usa el invitado para hablar con el anfitrión; inyectable. */
  readonly fetchImpl?: PartyFetch
}

/**
 * Configuración del cast a la TV.
 *
 * `enabled` es `RONA_CAST=1`; `host` y `token` son los del arranque, y `urls` se
 * inyecta en los tests. Sin `host`/`token` la ruta no se registra: no hay una
 * respuesta que fingir.
 */
export interface CastOptions {
  readonly enabled: boolean
  readonly host: string
  readonly token: boolean
  readonly urls?: ((port: number) => string[]) | undefined
}

export interface AppOptions {
  readonly port: PortSource
  /**
   * La sesión local. En modo token se ignora: la construye `auth` a partir del
   * token fijo, para que no pueda haber dos valores distintos.
   */
  readonly session?: Session
  /**
   * Modo servidor: token fijo en lugar del canje de un solo uso.
   *
   * Sin `auth`, el comportamiento es el de siempre.
   */
  readonly auth?: { readonly token: string; readonly secureCookie: boolean }
  /** Hosts y orígenes extra del modo servidor. */
  readonly network?: NetworkPolicy
  /**
   * La aplicación no escucha en un socket: la llamada viene del mismo proceso.
   *
   * Lo usa un cliente embebido que monta la API en su propio proceso y entrega
   * una `Request` ya construida, sin cabecera `Origin`. Nunca se pone en el
   * servidor: ahí el guard de `Origin` es la defensa contra otro sitio local.
   * Ninguna cáscara de esta rama lo activa.
   */
  readonly inProcess?: boolean
  /** Modo restringido: no se pueden añadir ni activar plugins desde la API. */
  readonly locked?: boolean
  /** Token de un solo uso que el CLI pone en la URL de arranque. */
  readonly bootToken: string
  /**
   * El canje del token vale más de una vez.
   *
   * Sólo el modo desarrollo lo enciende: allí la dirección se reabre más de
   * una vez y cada cliente necesita su propia cookie. Un arranque normal lo
   * deja apagado y el token muere al primer canje.
   */
  readonly bootTokenReusable?: boolean
  /**
   * Watch party. Apagado por defecto: sin `RONA_PARTY=1` las rutas de sala
   * no existen y una petición a ellas es un 404, no un 401.
   */
  readonly party?: PartyOptions
  /**
   * Cast a la TV. La ruta de información existe siempre y dice `available:
   * false` si no hay LAN o no se encendió; así la interfaz no adivina.
   */
  readonly cast?: CastOptions
  /** Ruta local a la que ir tras canjear el token. Por defecto, `/`. */
  readonly redirectTo?: string
  readonly version: string
  /**
   * Lo que el loader encontró: los plugins activos y los rechazados con motivo.
   *
   * Es una sola cosa porque es una sola pregunta. Con dos campos —uno de activos
   * para buscar y otro de resúmenes para mostrar— la interfaz podría enseñar un
   * proveedor que la búsqueda no consulta.
   */
  readonly plugins?: PluginReport
  /**
   * Directorio de plugins del usuario.
   *
   * Es lo que habilita `POST /api/providers`: sin directorio no hay dónde
   * escribir y la ruta no se registra. Las pruebas que no escriben plugins no lo
   * pasan, y eso hace que el alta no exista para ellas en lugar de existir a
   * medias.
   */
  readonly providersDir?: string
  /** Cargador de plugins. Inyectable: las pruebas no escriben en el disco real. */
  readonly loadPlugins?: (directory: string, files: readonly string[]) => Promise<LoadReport>
  /** Tiempo límite por proveedor en la búsqueda. Se acorta en los tests. */
  readonly searchTimeoutMs?: number
  /**
   * Contenedor con la caché. Sin él, cada búsqueda consulta a los proveedores:
   * es lo que usan las pruebas que no quieren montar una base.
   */
  readonly container?: ServerContainer
  /**
   * `fetch` del proxy de bytes. Se inyecta en los tests para no salir a la red;
   * en producción se usa el global.
   */
  readonly streamFetchImpl?: FetchLike
  /**
   * Resolutor del DNS para la lista blanca de destinos. Se inyecta en los tests
   * para no resolver nombres de verdad; en producción se usa el del sistema.
   */
  readonly streamResolver?: Resolver
  /** Rutas en uso, para la página de ajustes. Las calcula el arranque. */
  readonly paths?: ConfigPaths
  /**
   * Dónde se guardan las descargas. Por defecto, `<dataDir>/downloads`.
   *
   * Sin este dato y sin `paths` no se montan las rutas de descargas: una app que
   * no sabe dónde escribir no debe ofrecer un botón que va a fallar.
   */
  readonly downloadsDir?: string
  /**
   * Espacio libre en la carpeta de descargas. En escritorio lo mide el CLI con
   * `statfs`; en una cáscara que no descargue no se llama. Sin la función, el
   * servidor no inventa un disco lleno: deja pasar y que el motor falle al
   * escribir, que es un error que sí puede contar.
   */
  readonly downloadsFreeBytes?: ((root: string) => Promise<number>) | undefined
  /**
   * Cuántas omisiones seguidas de la encuesta se aguantan.
   *
   * Sin esto manda `RONA_TASTE_SKIP_LIMIT`. Existe para que las pruebas fijen la
   * política sin tocar el entorno del proceso.
   */
  readonly tasteSkipLimit?: number
  /**
   * Si la home lleva sola a la encuesta la primera vez.
   *
   * Sin esto manda `RONA_TASTE_AUTO_OPEN`. El e2e lo apaga para que las pruebas
   * que ya existían no aterricen en `/gustos`.
   */
  readonly tasteAutoOpen?: boolean
  /** `fetch` del motor de descargas; en pruebas, sin red. */
  readonly downloadFetchImpl?: FetchLike
  /** Cuántas descargas a la vez. Dos por defecto. */
  readonly downloadConcurrency?: number
  /**
   * El remezclador de una descarga ya completa; en pruebas, un doble.
   *
   * Sin esto, convertir una descarga en segmentos usa ffmpeg —si está— o
   * contesta 409. La costura existe para poder medir la conversión sin que la
   * prueba dependa de que la máquina tenga ffmpeg.
   */
  readonly downloadRemux?: RemuxFn
  /** Versión de mpv detectada al arrancar, si la hay. */
  readonly mpvVersion?: string
  /**
   * La descarga de repositorios de GitHub.
   *
   * Tres inyecciones por el mismo motivo: las pruebas no salen a la red, no
   * resuelven nombres de verdad y no dependen del reloj real.
   */
  readonly githubFetchImpl?: FetchLike
  readonly githubResolver?: Resolver
  readonly githubClock?: () => number
  /**
   * El cliente de AniList.
   *
   * Misma tríada que GitHub —`fetch`, resolutor y reloj— porque es el mismo
   * problema: un tercero al que se sale con lista blanca, en pruebas sin red.
   */
  readonly anilistFetchImpl?: FetchLike
  readonly anilistResolver?: Resolver
  readonly anilistClock?: () => number
  /**
   * El cliente de AniSkip.
   *
   * Misma pareja que el de AniList —`fetch` y resolutor— porque es el mismo
   * problema: un tercero al que se sale con lista blanca, en pruebas sin red y
   * sin resolución real de nombres.
   */
  readonly aniskipFetchImpl?: FetchLike
  readonly aniskipResolver?: Resolver
  /**
   * Sin salida a AniSkip, para el arnés de pruebas.
   *
   * Por defecto lo dice el entorno (`RONA_ANISKIP_OFFLINE`). El reproductor
   * pide los saltos en cuanto conoce la duración, y una prueba que sale a
   * internet es una prueba que se rompe sola.
   */
  readonly aniskipOffline?: boolean
  /**
   * Sin salida a AniList, para el arnés de pruebas.
   *
   * Por defecto lo dice el entorno (`RONA_ANILIST_OFFLINE`), que es como lo
   * pone el e2e: la home siempre pide el descubrimiento, y una prueba que sale a
   * internet es una prueba que se rompe sola.
   */
  readonly anilistOffline?: boolean
  /**
   * Excepción de loopback para el proxy. La pone el arranque leyendo el entorno,
   * y **sólo** el e2e la pone. Ver `ALLOW_LOOPBACK_ENV`.
   */
  readonly allowLoopback?: boolean
  readonly mpvAvailable?: boolean
  readonly logger?: Logger
  /** Reloj del canje de arranque, inyectable para testear la caducidad. */
  readonly bootstrapClock?: () => number
  /**
   * Qué funciones existen en la cáscara que monta la aplicación.
   *
   * Por defecto, escritorio: así el servidor de siempre no cambia. Una cáscara
   * móvil pasa las suyas y las rutas que no aplican **no se registran**, que es
   * distinto de registrarlas y contestar 403: un 404 dice que la función no
   * existe en esta plataforma.
   */
  readonly features?: Features
  /**
   * Los proveedores que no deben quedar activos.
   *
   * En móvil el paquete viaja en el APK y el usuario no tiene un directorio de
   * plugins: esta lista es la que convierte «todos incluidos» en «los que quiero».
   * El informe completo se conserva para que Ajustes los pueda volver a encender.
   */
  readonly disabledProviders?: readonly string[]
}

/** Rutas que exigen sesión. Todo lo que cuelga de aquí pasa por los tres guards. */

function resolvePort(source: PortSource): number {
  return typeof source === 'number' ? source : source()
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono()
  const features = options.features ?? resolveFeatures('desktop')
  /**
   * Las opciones que encienden una función se apagan con la capacidad.
   *
   * No basta con no registrar la ruta: las cabeceras del cast añaden hosts de
   * Google a la CSP, y el health dice si la sala está encendida. Si la cáscara
   * no tiene la función, no debe ni anunciarla.
   */
  const cast = features.cast ? options.cast : undefined
  const party = features.party ? options.party : undefined

  /**
   * Un fallo no controlado no sale en texto plano.
   *
   * Hono devuelve un 500 sin forma y sin pasar por el logger; el cliente espera
   * `{ error }` en todas las respuestas de la API. Aquí se conserva el estado de
   * una `HTTPException`, se registra el fallo y se contesta con el schema.
   */
  app.onError((error, c) => {
    const mensaje = error instanceof Error ? error.message : String(error)
    options.logger?.error('error no controlado', {
      method: c.req.method,
      path: c.req.path,
      message: mensaje,
    })

    const status = error instanceof HTTPException ? error.status : 500

    return c.json(errorResponseSchema.parse({ error: mensaje }), status)
  })
  const getPort = (): number => resolvePort(options.port)

  // En modo token la sesión sale del token fijo, no de una cookie efímera: que
  // haya un solo valor posible evita que el guard y el formulario de login
  // miren cosas distintas.
  const session =
    options.auth === undefined ? options.session : createTokenSession(options.auth.token)

  if (session === undefined) {
    throw new AppError({
      code: 'internal',
      message: 'createApp necesita una sesión o un token',
      scope: 'server',
      op: 'createApp',
    })
  }

  // Primero las cabeceras: se escriben después de `next()`, así que llegan
  // también a las respuestas que cortan los guards.
  app.use(
    '*',
    securityHeaders({
      cast: cast?.enabled === true,
      ...(cast?.enabled === true
        ? { mediaOrigins: () => (cast.urls ?? (() => []))(getPort()) }
        : {}),
    }),
  )

  // El `Host` se comprueba en **todas** las rutas, incluido `/`: el canje de
  // arranque no es una excepción, y un guard que se salta una ruta deja de ser
  // un guard. No lee cookies ni estado, así que montarlo sobre `'*'` no cuesta
  // nada: sólo la comprobación.
  app.use(
    '*',
    hostGuard(getPort, {
      ...(options.network === undefined ? {} : { extraHosts: options.network.extraHosts }),
      ...(options.network === undefined ? {} : { allowAny: options.network.allowAnyHost }),
    }),
  )

  // La salud no lleva credencial y no lleva datos: es lo que un contenedor
  // necesita para saber si el proceso responde. Va fuera de `/api/` para no
  // heredar el guard de sesión, y el guard de token la salta por nombre.
  app.get('/healthz', (c) => {
    c.header('cache-control', 'no-store')

    return c.json({ status: 'ok' })
  })

  // La sala se monta **antes** que los guards de `/api/*` a propósito: su
  // credencial es la de la sala, no la cookie de la aplicación, y sus rutas
  // traen su propio guard y su propio CORS. El guard de `Host`, las cabeceras de
  // seguridad y el tope de cuerpo sí la cubren, porque van sobre `*` o los pone
  // Bun antes del manejador.
  if (party?.enabled === true) {
    registerPartyRoutes(app, {
      session,
      getPort,
      ...(party.now === undefined ? {} : { now: party.now }),
      ...(party.ttlMs === undefined ? {} : { ttlMs: party.ttlMs }),
      ...(party.urls === undefined ? {} : { urls: party.urls }),
    })
  }

  // El modo servidor protege **todo**; el modo local sigue protegiendo sólo la
  // API y el stream. Ver `token-guard.ts`.
  if (options.auth !== undefined) {
    app.use(
      '*',
      tokenGuard(session, {
        ...(options.container === undefined ? {} : { tickets: options.container.tickets }),
        ...(options.container === undefined ? {} : { castTickets: options.container.castTickets }),
        ...(options.container === undefined
          ? {}
          : { castSubtitleTickets: options.container.castSubtitleTickets }),
      }),
    )
    registerLogin(app, { session, secureCookie: options.auth.secureCookie })
  }

  // El guard de sesión recibe el almacén de tickets: la URL del proxy es la
  // credencial que mpv sí puede presentar, porque no tiene cookie. Ver
  // `session-guard.ts`.
  const guards = [
    originGuard(getPort, {
      ...(options.network === undefined ? {} : { extraOrigins: options.network.extraOrigins }),
      ...(options.network === undefined ? {} : { sameOrigin: options.network.sameOrigin }),
      ...(options.inProcess === true ? { inProcess: true } : {}),
    }),
    sessionGuard(session, {
      ...(options.container === undefined ? {} : { tickets: options.container.tickets }),
      ...(options.container === undefined ? {} : { castTickets: options.container.castTickets }),
      ...(options.container === undefined
        ? {}
        : { castSubtitleTickets: options.container.castSubtitleTickets }),
    }),
  ]
  for (const prefix of PROTECTED_PREFIXES) {
    app.use(`${prefix}*`, ...guards)
  }

  // El canje de un solo uso es del modo local. En modo token el token no viaja
  // en la URL: el cliente canjea su credencial por la cookie y el guard de token
  // ya la pidió.
  if (options.auth === undefined) {
    app.use(
      '/',
      bootstrapHandler({
        bootToken: options.bootToken,
        session,
        ...(options.redirectTo === undefined ? {} : { redirectTo: options.redirectTo }),
        ...(options.bootstrapClock === undefined ? {} : { now: options.bootstrapClock }),
        ...(options.bootTokenReusable === true ? { reusable: true } : {}),
      }),
    )

    // Entrada automática del modo desarrollo: un origen externo manda aquí a
    // quien navega sin sesión vigente y el server responde con el `?boot=` de
    // siempre. La ruta no existe fuera de desarrollo, y el guard de `Host` de
    // arriba la cubre igual que a todo lo demás.
    if (options.bootTokenReusable === true) {
      app.get(DEV_BOOT_PATH, (c) => {
        c.header('cache-control', 'no-store')

        // El enlace que traía ese origen viaja al canje para no perderlo. El
        // valor se codifica aquí —no puede romper la cabecera— y el canje lo
        // vuelve a validar con `safeRedirect` antes de usarlo.
        const next = c.req.query(DEV_BOOT_NEXT_PARAM)
        const destino =
          next === undefined || next === ''
            ? ''
            : `&${DEV_BOOT_NEXT_PARAM}=${encodeURIComponent(next)}`

        return c.redirect(`/?${BOOT_PARAM}=${encodeURIComponent(options.bootToken)}${destino}`, 302)
      })
    }
  }

  // La pestaña del invitado habla con su **propio** servidor, que es quien sale
  // a la sala del anfitrión. Estas rutas sí llevan el guard de sesión normal, y
  // van después de él por eso.
  if (party?.enabled === true) {
    registerRemotePartyRoutes(app, {
      ...(party.fetchImpl === undefined ? {} : { fetchImpl: party.fetchImpl }),
    })
  }

  // El registro es vivo: las rutas que vienen debajo reciben estas referencias y
  // las leen al atender, así que un alta desde Ajustes se ve sin reiniciar. Ver
  // `provider-hub.ts`.
  //
  // Los archivos de los repositorios instalados se piden en cada recarga, y de
  // ahí que el hub reciba una función: quién está habilitado lo sabe el store, y
  // el hub no tiene por qué saber de ajustes.
  const store = options.container?.store
  const dataDir = options.paths?.dataDir
  const hub = createProviderHub({
    ...(options.providersDir === undefined ? {} : { directory: options.providersDir }),
    ...(options.plugins === undefined ? {} : { initial: options.plugins }),
    ...(options.loadPlugins === undefined ? {} : { load: options.loadPlugins }),
    ...(options.disabledProviders === undefined ? {} : { disabled: options.disabledProviders }),
    ...(store === undefined || dataDir === undefined
      ? {}
      : { extraFiles: () => enabledProviderFiles(store, dataDir) }),
  })
  const plugins: PluginReport = hub.report

  /**
   * El contenedor que ven las rutas: el mismo, con las lecturas locales acotadas
   * a los proveedores cargados.
   *
   * Sin esto, la base sigue teniendo las filas de un proveedor desmarcado en
   * Ajustes —desmarcar no borra— y la home ofrece una tarjeta que su ficha
   * contesta con 404. La regla y su motivo están en `provider-scope.ts`.
   */
  const container =
    options.container === undefined
      ? undefined
      : acotarAProveedoresActivos(options.container, hub.providers)

  app.get('/api/health', (c) =>
    c.json(
      healthResponseSchema.parse({
        version: options.version,
        port: getPort(),
        // Una sola fuente de verdad: el reproductor del contenedor. La opción
        // queda para una aplicación montada sin contenedor, y tener las dos sin
        // orden fue justo el fallo: el contenedor decía que había mpv y la salud
        // decía que no.
        mpv: options.container?.mpv.available ?? options.mpvAvailable ?? false,
        party: party?.enabled === true,
        providers: summarizePlugins(plugins),
      }),
    ),
  )

  // El cast sólo dice si se puede; el ticket se emite al abrir la sesión. La
  // ruta va después de los guards de `/api/*`, así que un ticket de emisión no
  // la abre.
  if (cast !== undefined) {
    registerCastRoutes(app, getPort, cast)
  }

  registerProvidersRoute(app, { plugins, disabled: () => hub.disabled() })
  // En modo restringido el alta de un plugin declarativo no existe: escribir un
  // archivo en el directorio de configuración es una superficie de ejecución de
  // código, y el servidor no la ofrece.
  if (!options.locked && features.pluginInstall && options.providersDir !== undefined) {
    registerProviderRoute(app, { hub, directory: options.providersDir })
  }
  // Las rutas de metadatos necesitan el store: sin contenedor no se registran,
  // y una petición a ellas es un 404 explicable en vez de un 500 por dentro.
  //
  // El catálogo de AniList se declara aquí fuera porque la búsqueda —que sí se
  // registra sin contenedor— lo recibe cuando existe: es el mismo de la vitrina y
  // de la ficha, y la búsqueda cruzada es su tercera superficie.
  let catalogoAniList: AniListCatalog | undefined

  if (container !== undefined) {
    const routeOptions = {
      providers: hub.providers,
      container,
      ...(options.searchTimeoutMs === undefined ? {} : { timeoutMs: options.searchTimeoutMs }),
    }

    registerAnimeRoutes(app, routeOptions)

    // La raíz la decide la cáscara: el servidor no concatena rutas ni sabe si
    // `dataDir` existe en esta plataforma.
    const downloadsRoot = options.downloadsDir

    if (downloadsRoot !== undefined && features.downloads) {
      const queue = createDownloadQueue({
        store: {
          get: (id) => container.store.getDownload(id),
          list: (limit) => container.store.listDownloads(limit),
          update: (id, patch) => container.store.updateDownload(id, patch),
          remove: (id) => container.store.removeDownload(id),
          requeueInterrupted: () => container.store.requeueInterruptedDownloads(),
          listSubtitles: (id) => container.store.listDownloadSubtitles(id),
          replaceSubtitles: (id, subtitles) =>
            container.store.replaceDownloadSubtitles(id, subtitles),
        },
        root: downloadsRoot,
        resolve: async (providerId, episodeRef, signal, mode) => {
          const provider = findProvider(hub.providers, providerId)
          if (provider === undefined) {
            throw new Error(`no hay ningún proveedor con el id ${providerId}`)
          }

          const resultado = await container.resolveStream(
            provider,
            { episodeRef: { providerId, value: episodeRef }, mode },
            { signal, timeoutMs: 15_000 },
          )
          // El motivo del proveedor viaja a la fila: «el proveedor no dio ningún
          // stream» no distingue un 404 de un timeout ni de una fuente caída.
          if (!resultado.ok) {
            const kind = resultado.error.context.kind
            const prefijo = typeof kind === 'string' ? `${kind}: ` : ''
            throw new Error(`${prefijo}${resultado.error.message}`)
          }

          const primera = resultado.value.value[0]
          if (primera === undefined) {
            throw new Error('el proveedor no dio ninguna fuente para este episodio')
          }

          return {
            url: primera.url,
            kind: primera.kind,
            ...(primera.headers === undefined ? {} : { headers: primera.headers }),
            // Las pistas viajan con la fuente que eligió el motor. Su URL sigue
            // siendo la del upstream: el motor la comprueba y la baja él, y la
            // interfaz no la ve nunca.
            ...(primera.subtitles === undefined ? {} : { subtitles: primera.subtitles }),
          }
        },
        ...(options.downloadFetchImpl === undefined
          ? {}
          : { fetchImpl: options.downloadFetchImpl }),
        ...(options.downloadConcurrency === undefined
          ? {}
          : { concurrency: options.downloadConcurrency }),
        freeBytes: async () => {
          // La carpeta puede no existir todavía: el espacio se mide en el disco
          // que la va a contener, no en una ruta que aún no está. Quien mide es
          // el adaptador; el servidor no abre `statfs`.
          if (options.downloadsFreeBytes === undefined) return Number.MAX_SAFE_INTEGER

          return await options.downloadsFreeBytes(queue.root())
        },
      })

      // La cola se apaga antes que la base: aborta lo que esté en vuelo y deja
      // las filas en un estado que el próximo arranque puede retomar.
      container.onClose(() => queue.close())

      // La carpeta guardada se aplica antes de arrancar. Si no hay ninguna, se
      // queda la del arranque; el escritorio la cambia con `PATCH /dir`.
      void (async () => {
        try {
          const guardada = await container.store.getSetting(
            'downloadsDir',
            z.string(),
            downloadsRoot,
          )
          if (guardada !== downloadsRoot) queue.setRoot(guardada)
        } catch {
          // Una carpeta guardada ilegible no impide arrancar: se usa la de siempre.
        }
        await queue.start()
      })().catch(() => undefined)

      registerDownloadsRoute(app, {
        queue,
        store: container.store,
        container,
        providers: hub.providers,
        root: downloadsRoot,
        ...(options.downloadRemux === undefined ? {} : { remux: options.downloadRemux }),
      })
    }
    registerDetailRoutes(app, routeOptions)
    registerEpisodesRoute(app, routeOptions)
    registerFavoritesRoutes(app, { container })
    registerWatchedTitlesRoutes(app, { container })
    registerPlanToWatchRoutes(app, { container })
    // Las listas personalizadas: otro cuaderno del usuario, aparte de las tres
    // marcas, con su propio nombre y sus obras.
    registerListsRoutes(app, { container })
    // El Perfil y el Historial van con las rutas del usuario: son sus listas y su
    // visionado, leídos de la base. No piden nada a un proveedor.
    registerProfileRoutes(app, { container })
    // La encuesta de gustos: perfil, títulos del paso 2 y filas del inicio. Va
    // con las rutas del usuario y no toca ningún proveedor.
    registerTasteRoutes(app, {
      container,
      providers: hub.providers,
      ...(options.tasteSkipLimit === undefined ? {} : { skipLimit: options.tasteSkipLimit }),
      ...(options.tasteAutoOpen === undefined ? {} : { autoOpen: options.tasteAutoOpen }),
    })
    const proxyOptions = {
      ...(options.streamFetchImpl === undefined ? {} : { fetchImpl: options.streamFetchImpl }),
      ...(options.streamResolver === undefined ? {} : { resolver: options.streamResolver }),
      ...(options.allowLoopback === undefined ? {} : { allowLoopback: options.allowLoopback }),
    }

    registerCoverRoute(app, { container, ...proxyOptions })
    // Un solo catálogo para todas las rutas que hablan con AniList: dos instancias serían
    // dos cachés en memoria y dos mapas de «en vuelo» que no se ven entre sí. El feed y
    // las tendencias lo necesitan para saber qué pieza es para adultos.
    const catalog = createAniListCatalog({
      store: container.store,
      client: createAniListClient({
        offline: options.anilistOffline ?? anilistOfflineFromEnv(),
        ...(options.anilistFetchImpl === undefined ? {} : { fetchImpl: options.anilistFetchImpl }),
        ...(options.anilistResolver === undefined ? {} : { resolver: options.anilistResolver }),
        ...(options.anilistClock === undefined ? {} : { now: options.anilistClock }),
      }),
      ...(options.anilistClock === undefined ? {} : { now: options.anilistClock }),
      ...(options.logger === undefined ? {} : { logger: options.logger }),
    })

    // La búsqueda se registra más abajo, fuera de este bloque: recibe el catálogo
    // por aquí y sigue funcionando sin él cuando no hay contenedor.
    catalogoAniList = catalog

    registerAniListRoutes(app, {
      providers: hub.providers,
      container,
      catalog,
      // Las imágenes van con el `fetch` de AniList y no con el del proxy de
      // streams: son dos superficies distintas y una prueba que inyecta una no
      // tiene por qué estar sirviendo la otra.
      ...(options.anilistFetchImpl === undefined ? {} : { fetchImpl: options.anilistFetchImpl }),
      ...(options.anilistResolver === undefined ? {} : { resolver: options.anilistResolver }),
      ...(options.allowLoopback === undefined ? {} : { allowLoopback: options.allowLoopback }),
    })
    registerStreamRoutes(app, { ...routeOptions, ...proxyOptions })
    registerSubtitlesRoute(app, { container, ...proxyOptions })
    if (cast !== undefined) {
      registerCastSessionRoutes(app, getPort, {
        ...cast,
        providers: hub.providers,
        container,
        ...(proxyOptions.fetchImpl === undefined ? {} : { fetchImpl: proxyOptions.fetchImpl }),
        ...(proxyOptions.resolver === undefined ? {} : { resolver: proxyOptions.resolver }),
      })
    }
    // Los saltos son otra salida a un tercero, con su propio `fetch` y su propio
    // resolutor: una prueba que inyecta el de AniList no está sirviendo éste.
    registerSkipTimesRoute(app, {
      container,
      ...(options.aniskipFetchImpl === undefined ? {} : { fetchImpl: options.aniskipFetchImpl }),
      ...(options.aniskipResolver === undefined ? {} : { resolver: options.aniskipResolver }),
      ...(options.aniskipOffline === undefined ? {} : { offline: options.aniskipOffline }),
    })
    registerWatchRoutes(app, { container })
    registerRecommendationsRoute(app, { ...routeOptions, catalog })
    registerTrendingRoute(app, { ...routeOptions, catalog })
    registerFeedRoute(app, { ...routeOptions, catalog })
    // `recent` no necesita el catálogo —es una lectura de la base—, pero comparte el tipo
    // de opciones con el feed, que sí lo necesita para saber qué entrada es para adultos.
    registerRecentRoute(app, { ...routeOptions, catalog })
    // El acceso directo y la comprobación de versión. No tocan la base y no
    // dependen del catálogo: sólo del proceso y de GitHub.
    registerAplicacionRoutes(app, { version: options.version })
    registerSettingsRoute(app, {
      container,
      plugins,
      locked: options.locked ?? false,
      ...(options.paths === undefined ? {} : { paths: options.paths }),
      ...(options.mpvVersion === undefined ? {} : { mpvVersion: options.mpvVersion }),
      onDisabledProvidersChange: (apagados) => hub.setDisabled(apagados),
    })
    // La presencia se registra también en modo restringido para que el
    // reproductor no reciba un 404 al mandar su foto; la ruta no publica nada y
    // la interfaz esconde el ajuste.
    registerPresenceRoutes(app, {
      container,
      locked: (options.locked ?? false) || !features.discordPresence,
    })
    // Lanzar un reproductor en el servidor no es una operación de un modo
    // restringido: cualquier cliente con el token podría hacerlo, y no hay
    // pantalla ni altavoz que lo justifique.
    if (!options.locked && features.mpv) registerPlayRoutes(app, routeOptions)
  }

  // Los repositorios necesitan las tres cosas: el store donde vive la ficha —
  // «qué está habilitado»—, la carpeta de datos donde vive el contenido y el hub
  // que recarga. Sin las tres, las rutas no se registran y una petición a ellas
  // es un 404 explicable en vez de un 500 por dentro.
  if (container !== undefined && options.paths !== undefined && features.pluginInstall) {
    registerProviderReposRoutes(app, {
      container,
      hub,
      dataDir: options.paths.dataDir,
      locked: options.locked ?? false,
      ...(options.githubFetchImpl === undefined ? {} : { fetchImpl: options.githubFetchImpl }),
      ...(options.githubResolver === undefined ? {} : { resolver: options.githubResolver }),
      ...(options.githubClock === undefined ? {} : { now: options.githubClock }),
    })
  }

  registerSearchRoute(app, {
    providers: hub.providers,
    ...(options.searchTimeoutMs === undefined ? {} : { timeoutMs: options.searchTimeoutMs }),
    ...(container === undefined ? {} : { container }),
    ...(catalogoAniList === undefined ? {} : { catalog: catalogoAniList }),
  })

  return app
}
