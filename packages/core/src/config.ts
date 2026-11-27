/**
 * Las rutas de la aplicación, como tipo compartido.
 *
 * **Qué directorios existen y cómo se calculan es de cada cáscara.** El
 * escritorio los deriva de `%LOCALAPPDATA%`, `%APPDATA%` o XDG en
 * `packages/cli/src/config.ts`; el móvil usará los directorios de su contenedor.
 * El núcleo sólo necesita saber la forma para pasarla al servidor y a los
 * repositorios, y por eso aquí no hay `node:path` ni `node:fs`.
 */

/** Nombre del directorio de la aplicación dentro de cada raíz del sistema. */
export const APP_DIR_NAME = 'rona'

/** El nombre del directorio que usaba la versión anterior. */
export const LEGACY_APP_DIR_NAME = 'nn-anime'

export interface ConfigPaths {
  readonly dataDir: string
  readonly configDir: string
  readonly cacheDir: string
  /** Directorio donde el usuario coloca sus plugins de proveedor. */
  readonly providersDir: string
  readonly dbPath: string
  readonly configFile: string
}
