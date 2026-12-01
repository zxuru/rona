/**
 * Sustituto de los módulos de Node en el bundle móvil.
 *
 * El servidor se importa entero para montar la misma composición de rutas, y
 * algunos de sus módulos nombran `node:fs` o `bun:sqlite`. En el móvil esas
 * rutas no se registran (descargas, mpv, instalación de plugins), así que no se
 * ejecutan nunca; el bundle sólo necesita que el nombre exista para poder
 * enlazar.
 *
 * Un sustituto que finge funcionar sería peor: si alguna ruta de escritorio se
 * colara en el móvil, el fallo tiene que decir qué función no existe, no intentar
 * abrir un archivo que no está.
 */

function ausente(nombre: string): never {
  throw new Error(`«${nombre}» no existe en el WebView; esta función es sólo de escritorio`)
}

export const readdirSync = (..._args: unknown[]) => ausente('readdirSync')
export const readFileSync = (..._args: unknown[]) => ausente('readFileSync')
export const existsSync = (..._args: unknown[]) => ausente('existsSync')
export const openSync = (..._args: unknown[]) => ausente('openSync')
export const closeSync = (..._args: unknown[]) => ausente('closeSync')
export const copyFileSync = (..._args: unknown[]) => ausente('copyFileSync')
export const fsyncSync = (..._args: unknown[]) => ausente('fsyncSync')
export const mkdirSync = (..._args: unknown[]) => ausente('mkdirSync')
export const renameSync = (..._args: unknown[]) => ausente('renameSync')
export const rmSync = (..._args: unknown[]) => ausente('rmSync')

export const access = (..._args: unknown[]) => ausente('access')
export const mkdir = (..._args: unknown[]) => ausente('mkdir')
export const rm = (..._args: unknown[]) => ausente('rm')
export const rmdir = (..._args: unknown[]) => ausente('rmdir')
export const writeFile = (..._args: unknown[]) => ausente('writeFile')
export const lstat = (..._args: unknown[]) => ausente('lstat')
export const open = (..._args: unknown[]) => ausente('open')
export const readFile = (..._args: unknown[]) => ausente('readFile')
export const rename = (..._args: unknown[]) => ausente('rename')
export const stat = (..._args: unknown[]) => ausente('stat')
export const statfs = (..._args: unknown[]) => ausente('statfs')
export const readdir = (..._args: unknown[]) => ausente('readdir')

export const join = (..._args: unknown[]) => ausente('join')
export const dirname = (..._args: unknown[]) => ausente('dirname')
export const resolve = (..._args: unknown[]) => ausente('resolve')
export const basename = (..._args: unknown[]) => ausente('basename')
export const isAbsolute = (..._args: unknown[]) => ausente('isAbsolute')
export const relative = (..._args: unknown[]) => ausente('relative')
export const normalize = (..._args: unknown[]) => ausente('normalize')
export const sep = '/'
export const constants = {} as Readonly<Record<string, number>>
export const posix = { join, dirname, resolve, basename, isAbsolute, relative, normalize, sep }
export const win32 = posix

export const spawnSync = (..._args: unknown[]) => ausente('spawnSync')
export const homedir = (..._args: unknown[]) => ausente('homedir')

export const connect = (..._args: unknown[]) => ausente('connect')
export const createConnection = (..._args: unknown[]) => ausente('createConnection')

export const createHash = (..._args: unknown[]) => ausente('createHash')
export const createDecipheriv = (..._args: unknown[]) => ausente('createDecipheriv')
export const randomBytes = (..._args: unknown[]) => ausente('randomBytes')
export const timingSafeEqual = (..._args: unknown[]) => ausente('timingSafeEqual')
export const randomUUID = (..._args: unknown[]) => ausente('randomUUID')

export const inflateRawSync = (..._args: unknown[]) => ausente('inflateRawSync')
export const inflateSync = (..._args: unknown[]) => ausente('inflateSync')
export const gunzipSync = (..._args: unknown[]) => ausente('gunzipSync')
export const brotliDecompressSync = (..._args: unknown[]) => ausente('brotliDecompressSync')
export const lookup = (..._args: unknown[]) => ausente('lookup')
export const pathToFileURL = (..._args: unknown[]) => ausente('pathToFileURL')
export const request = (..._args: unknown[]) => ausente('request')
export const networkInterfaces = (..._args: unknown[]) => ausente('networkInterfaces')

export class Database {
  constructor() {
    ausente('Database (bun:sqlite)')
  }
}
