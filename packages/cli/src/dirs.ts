/**
 * La preparación de directorios de escritorio.
 *
 * El núcleo sólo guarda el tipo de las rutas: qué directorios hacen falta, cómo
 * trasladar los del nombre anterior y cómo endurecer permisos es de la cáscara.
 * Aquí se hace con el `FileStore` de Bun y la plataforma real, que es la que
 * decide si `chmod` es una garantía o sólo el bit de sólo lectura de Windows.
 */

import { join } from 'node:path'
import {
  APP_DIR_NAME,
  AppError,
  type ConfigPaths,
  type FileStore,
  LEGACY_APP_DIR_NAME,
} from '@rona/core'
import { bunFileStore } from './files'

/** Los sufijos de la base: el archivo y sus compañeros de WAL. */
const DB_SUFFIXES = ['', '-wal', '-shm'] as const

async function existe(files: Pick<FileStore, 'exists'>, ruta: string): Promise<boolean> {
  return await files.exists(ruta)
}

/**
 * La ruta hermana con el nombre anterior, o `undefined` si `dir` no es una de
 * las carpetas del producto.
 *
 * Sólo se toca el último segmento —o el penúltimo, para `cache` en Windows—:
 * buscar el nombre en cualquier posición renombraría una carpeta del usuario que
 * se llamara igual, y eso sería un desastre.
 */
function hermanaAnterior(dir: string): string | undefined {
  const separador = dir.includes('\\') ? '\\' : '/'
  const partes = dir.split(/[\\/]/)
  const ultimo = partes.at(-1)

  if (ultimo === APP_DIR_NAME) {
    return [...partes.slice(0, -1), LEGACY_APP_DIR_NAME].join(separador)
  }

  if (ultimo === 'cache' && partes.at(-2) === APP_DIR_NAME) {
    return [...partes.slice(0, -2), LEGACY_APP_DIR_NAME, 'cache'].join(separador)
  }

  return undefined
}

/**
 * Traslada una sola vez lo que quedó con el nombre anterior.
 *
 * Sin esto, el primer arranque con «RoNa» abriría una base vacía y el historial
 * parecería perdido. Se hace **antes** de crear las carpetas: si la nueva ya
 * existe, no se mezcla nada —manda la nueva—; y si el traslado falla, se lanza
 * para no arrancar con una base vacía sin decirlo.
 *
 * La base también cambia de nombre (`nn-anime.db` → `rona.db`) dentro de la
 * carpeta de datos, que es el caso de Docker, donde el directorio se monta y no
 * se renombra.
 */
export async function migrateLegacyDirs(config: ConfigPaths): Promise<void> {
  const files = bunFileStore

  for (const nuevo of [config.dataDir, config.configDir, config.cacheDir]) {
    const viejo = hermanaAnterior(nuevo)
    if (viejo === undefined || (await existe(files, nuevo)) || !(await existe(files, viejo))) {
      continue
    }

    try {
      await files.rename(viejo, nuevo)
    } catch (error) {
      throw new AppError({
        code: 'config',
        message: `no se pudo trasladar ${viejo} a ${nuevo}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        context: { viejo, nuevo },
        scope: 'config',
        op: 'migrateLegacyDirs',
      })
    }
  }

  for (const sufijo of DB_SUFFIXES) {
    const vieja = join(config.dataDir, `nn-anime.db${sufijo}`)
    const nueva = join(config.dataDir, `rona.db${sufijo}`)

    if ((await existe(files, nueva)) || !(await existe(files, vieja))) continue
    await files.rename(vieja, nueva)
  }
}

export async function ensureDirs(config: ConfigPaths): Promise<readonly string[]> {
  const files = bunFileStore
  const platform = process.platform

  await migrateLegacyDirs(config)

  const dirs = [config.dataDir, config.configDir, config.cacheDir, config.providersDir]

  const fallos: string[] = []

  for (const dir of dirs) {
    try {
      await files.mkdir(dir, { recursive: true })

      try {
        await files.chmod(dir, 0o700)
      } catch (error) {
        // En Windows `chmod` no son permisos: sólo toca el bit de sólo lectura, y
        // quién puede entrar lo decide la ACL que el directorio hereda de
        // `%LOCALAPPDATA%`, que ya es del usuario. Abortar aquí no protege nada y
        // deja la aplicación sin arrancar en cuanto el proceso no puede cambiar
        // atributos —un perfil restringido, una carpeta administrada, un contenedor—.
        // En POSIX sí se aborta: ahí el `0700` **es** la garantía de que nadie más
        // entra, y seguir con los datos a la vista sería peor que no arrancar.
        if (platform !== 'win32') throw error
      }
    } catch (error) {
      // Se sigue con los demás para poder decir **todas** las rutas que fallaron,
      // con su ruta absoluta y su error concreto. Quedarse en la primera obliga a
      // arreglar, reintentar y descubrir la siguiente, y en el registro del
      // anfitrión —que es donde acaba esto— no hay consola donde preguntar.
      fallos.push(`${dir}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  if (fallos.length > 0) {
    throw new Error(`no se pudieron preparar directorios:\n  ${fallos.join('\n  ')}`)
  }

  return dirs
}
