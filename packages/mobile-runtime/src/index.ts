/**
 * El núcleo de RoNa dentro del WebView.
 *
 * En escritorio el CLI arranca un servidor HTTP y la interfaz le habla por red.
 * En el móvil no hay proceso aparte: la misma composición —contenedor, rutas,
 * base y proveedores— se monta en el mismo hilo que la interfaz, y el transporte
 * de la API le entrega las peticiones a Hono sin abrir un socket.
 *
 * Tres decisiones que se ven aquí:
 *
 * 1. **La base es SQLite en WebAssembly y vive en IndexedDB.** El puerto
 *    `SqlDatabase` no cambia; lo que cambia es quién lo implementa.
 * 2. **Las funciones de escritorio se apagan por capacidad.** Descargas, cast,
 *    mpv y plugins de usuario no registran sus rutas: un 404 explicable.
 * 3. **Los proveedores van dentro del build.** No hay directorio de plugins ni
 *    alta de proveedores en el móvil; el informe se construye en memoria.
 */

import { proveedores as proveedoresDelBuild } from 'virtual:rona-providers'
import { runMigrations } from '@rona/catalog-store/migrations/apply'
import type { Features } from '@rona/core/capabilities'
import { resolveFeatures } from '@rona/core/capabilities'
import { createFixtureProvider } from '@rona/providers-fixture'
import type { PluginReport } from '@rona/server/app'
import { createApp, disabledProvidersOf } from '@rona/server/app'
import { createContainer } from '@rona/server/container'
import { Buffer as BufferDelNavegador } from 'buffer'
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import versionDelProducto from '../../../package.json'
import { migracionesDelBundle } from './migraciones'
import { escribirVolcado, leerVolcado } from './persistencia'
import {
  cargarRedNativa,
  fabricaDeRedDePlugins,
  fetchDeLaCascara,
  resolverDelNavegador,
} from './red'
import { wrapSqlJs } from './sql'

/*
  `Buffer` no existe en el WebView y algunos proveedores del paquete lo usan
  para decodificar un base64 (cuevana3). El polyfill de Node es pequeño y evita
  reescribir el proveedor: la alternativa era un `Buffer is not defined` en la
  búsqueda, que es justo lo que dejaba al usuario sin contenido.
*/
if (typeof (globalThis as { Buffer?: unknown }).Buffer === 'undefined') {
  Object.defineProperty(globalThis, 'Buffer', { value: BufferDelNavegador, configurable: true })
}

/** El origen que la app finge para sus propias peticiones. */
const ORIGEN = 'http://127.0.0.1:7717'

/** La sesión del WebView: el usuario ya está dentro de la app. */
const SESION_LOCAL = {
  cookieName: 'nn_session',
  value: 'local',
  matches: () => true,
}

/** Se espera este tiempo antes de volcar la base a IndexedDB. */
const RETARDO_VOLCADO_MS = 1500

export interface MobileRuntime {
  /** El transporte que la interfaz instala con `setApiTransport`. */
  readonly fetch: (input: string, init: RequestInit) => Promise<Response>
  /** Convierte una ruta de imagen de la API en un `blob:`. */
  readonly loadResource: (path: string) => Promise<string>
  /** Convierte una ruta de medio (MP4) en un `blob:` que el `<video>` abra. */
  readonly loadMedia: (path: string) => Promise<string>
  /** Vuelca lo pendiente y cierra la base. */
  readonly dispose: () => Promise<void>
  readonly features: Features
}

/** Los proveedores que viajan en el build, con el de prueba si no hay ninguno. */
function proveedoresIncluidos(): PluginReport {
  const activos =
    proveedoresDelBuild.length > 0
      ? proveedoresDelBuild.map((entrada) => ({ provider: entrada.provider, file: entrada.file }))
      : [{ provider: createFixtureProvider(), file: 'proveedores/fixture.js' }]

  return { active: activos, rejected: [] }
}

async function abrirBase(): Promise<{
  db: ReturnType<typeof wrapSqlJs>
  cerrar: () => Promise<void>
  volcar: () => Promise<void>
}> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl })
  const guardado = await leerVolcado()
  const cruda = guardado === undefined ? new SQL.Database() : new SQL.Database(guardado)

  let temporizador: ReturnType<typeof setTimeout> | undefined
  let pendiente = false

  const volcar = async (): Promise<void> => {
    if (!pendiente) return

    pendiente = false
    await escribirVolcado(cruda.export())
  }

  const programar = (): void => {
    pendiente = true
    if (temporizador !== undefined) clearTimeout(temporizador)
    temporizador = setTimeout(() => {
      temporizador = undefined
      void volcar()
    }, RETARDO_VOLCADO_MS)
  }

  const db = wrapSqlJs(cruda, { filename: 'catalogo.sqlite', onWrite: programar })

  // Las claves foráneas vienen apagadas en SQLite; sin esto, `ON DELETE CASCADE`
  // no borra nada y quedan huérfanos. El diario en memoria lo lleva sql.js.
  db.exec('PRAGMA foreign_keys = ON')

  const cerrar = async (): Promise<void> => {
    if (temporizador !== undefined) {
      clearTimeout(temporizador)
      temporizador = undefined
    }
    await volcar()
    db.close()
  }

  return { db, cerrar, volcar }
}

/**
 * Monta el núcleo y devuelve lo que la interfaz necesita para hablarle.
 *
 * Falla si la base o las migraciones no abren: una app que arranca sin catálogo
 * enseñaría una pantalla vacía sin explicar por qué. Quien llama decide qué
 * pintar en ese caso.
 */
export async function createMobileRuntime(): Promise<MobileRuntime> {
  const { db, cerrar, volcar } = await abrirBase()
  runMigrations(db, migracionesDelBundle())

  await cargarRedNativa()
  const red = fetchDeLaCascara()
  const redDePlugins = fabricaDeRedDePlugins()
  const features = resolveFeatures('mobile')
  const container = createContainer({
    db,
    ...(redDePlugins === undefined ? {} : { pluginFetch: redDePlugins }),
  })
  const plugins = proveedoresIncluidos()
  // Los que el usuario apagó en Ajustes. En móvil no hay directorio de plugins:
  // esta lista es la que convierte el paquete incluido en «los que quiero».
  const disabledProviders = await disabledProvidersOf(container.store)

  const app = createApp({
    port: 7717,
    version: versionDelProducto.version,
    bootToken: 'local',
    session: SESION_LOCAL,
    features,
    locked: true,
    inProcess: true,
    disabledProviders,
    container,
    plugins,
    anilistFetchImpl: red,
    anilistResolver: resolverDelNavegador,
    aniskipFetchImpl: red,
    aniskipResolver: resolverDelNavegador,
    streamFetchImpl: red,
    streamResolver: resolverDelNavegador,
  })

  const transport = async (input: string, init: RequestInit): Promise<Response> => {
    /*
      El navegador elimina la cabecera `Origin` de una `Request` construida a
      mano, así que el guard de `Origin` no puede verla. La composición móvil se
      monta con `inProcess: true`: sin socket no hay otro origen que llame.
    */
    const peticion = new Request(new URL(input, ORIGEN), init)

    return await app.fetch(peticion)
  }

  /*
    Las portadas son `<img src="/api/cover/...">` y no pasan por `fetch`: el
    navegador las pide al origen del WebView, donde no hay servidor. Se piden por
    el transporte y se guardan como `blob:` una sola vez por ruta.
  */
  const recursos = new Map<string, string>()
  const enVuelo = new Map<string, Promise<string>>()
  const MAX_RECURSOS = 256

  const loadResource = async (path: string): Promise<string> => {
    const guardada = recursos.get(path)
    if (guardada !== undefined) return guardada

    const enCurso = enVuelo.get(path)
    if (enCurso !== undefined) return await enCurso

    const promesa = (async () => {
      const respuesta = await transport(path, {})
      if (!respuesta.ok) throw new Error(`el recurso ${path} respondió ${respuesta.status}`)

      const url = URL.createObjectURL(await respuesta.blob())
      if (recursos.size >= MAX_RECURSOS) {
        const [primera] = recursos.keys()
        if (primera !== undefined) {
          const vieja = recursos.get(primera)
          if (vieja !== undefined) URL.revokeObjectURL(vieja)
          recursos.delete(primera)
        }
      }
      recursos.set(path, url)

      return url
    })()

    enVuelo.set(path, promesa)
    try {
      return await promesa
    } finally {
      enVuelo.delete(path)
    }
  }

  /*
    El volcado también al ocultar la app: Android puede matar el WebView sin
    avisar, y perder la última escritura en una biblioteca es lo que más se nota.
  */
  const alOcultar = (): void => {
    if (document.visibilityState === 'hidden') void volcar()
  }
  document.addEventListener('visibilitychange', alOcultar)
  window.addEventListener('pagehide', alOcultar)

  const dispose = async (): Promise<void> => {
    document.removeEventListener('visibilitychange', alOcultar)
    window.removeEventListener('pagehide', alOcultar)
    for (const url of recursos.values()) URL.revokeObjectURL(url)
    recursos.clear()
    await cerrar()
  }

  /**
   * Un MP4 directo, por el transporte y convertido en `blob:`.
   *
   * No se cachea: un episodio puede pesar cientos de megabytes y quedarse con él
   * en memoria después de cambiar de fuente es peor que volver a pedirlo.
   */
  const loadMedia = async (path: string): Promise<string> => {
    const respuesta = await transport(path, {})
    if (!respuesta.ok) throw new Error(`el medio ${path} respondió ${respuesta.status}`)

    return URL.createObjectURL(await respuesta.blob())
  }

  return { fetch: transport, loadResource, loadMedia, dispose, features }
}
