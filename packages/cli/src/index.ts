#!/usr/bin/env bun
/**
 * Punto de entrada del CLI.
 *
 * Cablea el arranque real: base de datos, sesión, servidor en `127.0.0.1`,
 * apertura del navegador y cierre ordenado ante una señal.
 *
 * La migración es la de verdad —la aplica `catalog-store`, con su copia de
 * seguridad antes de tocar nada— y una que falla **no impide arrancar**: la base
 * se queda en la versión anterior, con lo que tenía, y el aviso lo dice. El
 * motivo está en `migrate`, más abajo.
 */

import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import {
  listMigrations,
  migrateDatabase,
  openDb,
  pruneOrphans,
  shouldPrune,
} from '@rona/catalog-store'
import { createLogger, DEFAULT_LOCALE, t } from '@rona/core'
import {
  ALLOW_LOOPBACK_ENV,
  allowLoopbackFromEnv,
  hasMpv,
  pluginFetchFactory,
} from '@rona/media-proxy'
import { loadProviders } from '@rona/provider-sdk'
import {
  createBootToken,
  createContainer,
  createPresenceService,
  createSession,
} from '@rona/server'
import { version } from '../package.json'
import { boot, listenOnFreePort, type Migrate } from './boot'
import { loadConfig } from './config'
import { configEnvironment } from './env'
import { createLifecycle, waitForClose } from './lifecycle'
import { fileLogSink, logFilePath } from './log-file'
import { openInBrowser } from './open-browser'
import { resolveResources } from './resources'
import { type CliIO, run } from './run'
import { serverEnvironment } from './server-env'
import { readSettings } from './settings'
import { createStarter } from './start'

const io: CliIO = {
  out: (line) => {
    process.stdout.write(`${line}\n`)
  },
  err: (line) => {
    process.stderr.write(`${line}\n`)
  },
}

/**
 * Los recursos del arranque, resueltos una sola vez.
 *
 * `Bun.embeddedFiles` está vacío fuera de un ejecutable compilado, y ese es el
 * dato que distingue los dos mundos: dentro del binario `import.meta.dir` es la
 * raíz de su sistema de archivos —donde `--asset` dejó la interfaz y las
 * migraciones—, y fuera es un directorio del árbol de fuentes. Preguntarlo en
 * vez de suponerlo deja el orden de `resolveResources` legible.
 */
const resources = resolveResources({
  env: process.env,
  embeddedRoot: Bun.embeddedFiles.length > 0 ? import.meta.dir : undefined,
  sourceDir: import.meta.dir,
  exists: existsSync,
})

/**
 * Migrar al arrancar, y limpiar si la base se ha hecho grande.
 *
 * Se llama a `migrateDatabase`, no a `runMigrations`: la copia de seguridad y la
 * restauración necesitan cerrar y reabrir la conexión, y el runner sólo recibe
 * una abierta. El motor deja una copia en `dataDir/backups` antes de tocar nada
 * y, si una migración falla, restaura la anterior.
 *
 * **Una migración fallida no impide arrancar**, y es deliberado: el requisito es
 * que la actualización nunca deje la aplicación sin datos. La base se queda en
 * la versión anterior, con todo lo que había, y el aviso dice que la
 * actualización no se pudo aplicar. Seguir con un esquema viejo es peor que
 * restaurar y contarlo, pero mejor que no arrancar y dejar al usuario sin
 * acceso a sus datos.
 *
 * El directorio de migraciones se resuelve fuera porque dentro del binario los
 * `.sql` no están donde el runner los busca por defecto. Sin directorio —el caso
 * de `bun run start`— el runner usa el suyo, que es el camino de siempre.
 */
const migrate: Migrate = async (config) => {
  let resultado: ReturnType<typeof migrateDatabase>

  try {
    resultado = migrateDatabase({
      dbPath: config.dbPath,
      ...(resources.migrationsDir === undefined
        ? {}
        : { migrations: listMigrations(resources.migrationsDir) }),
    })
  } catch (error) {
    // `migrateDatabase` devuelve los fallos esperados; lo que llega aquí es un
    // fallo al abrir o al copiar que ni siquiera permite decidir.
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      path: config.dbPath,
    }
  }

  if (!resultado.ok) {
    if (resultado.restored) {
      // Con la copia restaurada los datos están a salvo: se arranca con la
      // versión anterior y se dice qué pasó. Devolver un fallo aquí dejaría al
      // usuario sin aplicación por una migración que ya se revirtió.
      return {
        ok: true,
        note: t(DEFAULT_LOCALE, 'cli.migration.restored', {
          version: String(resultado.version ?? 0),
          message: resultado.message,
        }),
      }
    }

    return { ok: false, message: resultado.message, path: config.dbPath }
  }

  let db: ReturnType<typeof openDb> | undefined

  try {
    const info = await stat(config.dbPath).catch(() => undefined)
    if (info !== undefined && shouldPrune(info.size)) {
      db = openDb(config.dbPath)
      const informe = pruneOrphans(db)
      const filas = Object.values(informe.deleted).reduce((suma, total) => suma + total, 0)

      return { ok: true, note: t(DEFAULT_LOCALE, 'cli.prune.atStartup', { rows: filas }) }
    }

    return { ok: true }
  } catch (error) {
    // Se devuelve también la ruta absoluta: `unable to open database file` sin
    // ella no distingue un directorio que no existe de uno sin permisos, y este
    // mensaje es lo único que queda en el registro cuando no hay consola.
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      path: config.dbPath,
    }
  } finally {
    db?.close()
  }
}

const envLang = process.env.RONA_LANG

/**
 * El entorno del modo servidor, resuelto una sola vez.
 *
 * Un valor inválido no se corrige aquí: se pasa a `createStarter`, que lo dice
 * con el idioma ya resuelto y sale con 1 sin migrar ni abrir un socket.
 */
const serverEnv = serverEnvironment(process.env)

/**
 * Si hay mpv, se mira **una vez** al arrancar.
 *
 * Mirarlo en cada petición es un `stat` por reproducción, y el resultado no
 * cambia mientras el proceso vive. El arranque puede esperar; una petición, no.
 *
 * En modo restringido ni se busca: un servidor no debe ofrecer lanzar un
 * reproductor local a quien tenga el token.
 */
const mpvDisponible =
  serverEnv.ok && serverEnv.value.locked
    ? false
    : await hasMpv(async (binario) => Bun.which(binario) ?? undefined)

/**
 * La versión de mpv, para poder enseñarla en los ajustes.
 *
 * Se mira al arrancar, igual que la disponibilidad: `mpv --version` es un proceso
 * que no se lanza en cada carga de la página de ajustes.
 */
async function versionDeMpv(): Promise<string | undefined> {
  if (!mpvDisponible) return undefined

  try {
    const proceso = Bun.spawn(['mpv', '--version'], { stdout: 'pipe', stderr: 'ignore' })
    const salida = await new Response(proceso.stdout).text()
    await proceso.exited

    return /mpv\s+([\d.]+)/.exec(salida)?.[1]
  } catch {
    return undefined
  }
}

const mpvVersion = await versionDeMpv()

/**
 * La excepción de loopback, si el entorno la pide.
 *
 * Se dice **en voz alta** al arrancar: una excepción silenciosa es una excepción
 * que alguien deja puesta sin saberlo, y esta abre la puerta a la red local.
 */
const allowLoopback = allowLoopbackFromEnv()
if (allowLoopback) {
  // Se dice por la salida de error y no por un registro estructurado: esto pasa
  // antes de que exista el registro, y una excepción silenciosa es una excepción
  // que alguien deja puesta sin saberlo.
  process.stderr.write(
    `aviso: ${ALLOW_LOOPBACK_ENV} activa; el proxy aceptará direcciones locales\n`,
  )
}

/**
 * La copia del registro dentro de `cache`, o `undefined` si no se puede saber.
 *
 * Se resuelve con las mismas reglas que la base (`RONA_CACHE_DIR`, XDG, la
 * carpeta del producto), así que el archivo cae donde el usuario ya busca. Si
 * la configuración no se puede leer —sin `HOME`, por ejemplo— no se inventa una
 * ruta: el registro se queda sólo en la consola.
 */
function rutaDelRegistro(): string | undefined {
  try {
    return logFilePath(loadConfig({ env: configEnvironment(process.env) }).cacheDir)
  } catch {
    return undefined
  }
}

const code = await run(Bun.argv.slice(2), {
  io,
  version,
  envLang,
  start: createStarter({
    io,
    version,
    envLang,
    env: configEnvironment(process.env),
    serverEnv,
    publicOrigin: process.env.RONA_DEV_ORIGIN,
    webRoot: resources.webRoot,
    listen: listenOnFreePort,
    migrate,
    readSettings,
    loadProviders: (directory, files) => loadProviders({ directory, files }),
    /**
     * El store del server: una conexión que vive lo que vive el proceso.
     *
     * La migración abre y cierra la suya, y ésta se abre después. Compartir una
     * sola conexión obligaría a que la migración no la cerrara, y a que el
     * cierre del server supiera si le toca cerrarla o no.
     */
    openContainer: (config) =>
      createContainer({
        db: openDb(config.dbPath),
        mpvAvailable: mpvDisponible,
        presence: createPresenceService(),
        pluginFetch: pluginFetchFactory,
      }),
    mpvVersion,
    allowLoopback,
    createSession,
    createBootToken,
    openUrl: (url) =>
      openInBrowser(url, {
        spawn: (argv) =>
          Bun.spawn([...argv], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' }),
      }),
    createLogger: (verbose) => {
      const registro = rutaDelRegistro()

      return createLogger({
        level: verbose ? 'debug' : 'info',
        ...(registro === undefined ? {} : { sink: fileLogSink(registro) }),
      })
    },
    createLifecycle: (onError) => createLifecycle({ onError }),
    boot,
    // Las tres formas de pedir el cierre: Ctrl+C, `SIGTERM` y la línea `shutdown`
    // por la entrada estándar. La tercera es la que puede usar un anfitrión de
    // escritorio en Windows, donde `SIGTERM` no existe de verdad.
    waitForClose: () => waitForClose(process, process.stdin),
  }),
}).catch((error: unknown) => {
  io.err(error instanceof Error ? error.message : String(error))
  return 1
})

process.exit(code)
