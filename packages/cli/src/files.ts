/**
 * El `FileStore` de escritorio, sobre las APIs de Bun/Node.
 *
 * Es el adaptador que el núcleo no puede traer: `packages/core` define el
 * contrato y este archivo lo cumple con el sistema de archivos real. Otro
 * cliente tendrá el suyo sobre sus propias APIs de archivo, sin que
 * `readSettings` cambie.
 */

import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { DirEntry, FileStat, FileStore } from '@rona/core'

/**
 * Un `ENOENT` es «no está», y un `ENOTDIR` también: si un tramo anterior de la
 * ruta es un archivo, lo que hay debajo no puede existir. En Windows `stat` de
 * esa ruta da `ENOENT`, así que sin `ENOTDIR` la misma consulta se comportaba
 * distinto en POSIX y en Windows. Cualquier otro fallo sí se cuenta.
 */
function missing(cause: unknown): boolean {
  if (typeof cause !== 'object' || cause === null || !('code' in cause)) return false

  return cause.code === 'ENOENT' || cause.code === 'ENOTDIR'
}

export const bunFileStore: FileStore = {
  async readText(path: string): Promise<string> {
    return await readFile(path, 'utf8')
  },

  async writeText(path: string, text: string): Promise<void> {
    await writeFile(path, text, 'utf8')
  },

  async readBytes(path: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(path))
  },

  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    await writeFile(path, bytes)
  },

  async exists(path: string): Promise<boolean> {
    try {
      await stat(path)

      return true
    } catch (cause) {
      if (missing(cause)) return false

      throw cause
    }
  },

  async stat(path: string): Promise<FileStat | undefined> {
    try {
      const info = await stat(path)

      return {
        size: info.size,
        isFile: info.isFile(),
        isDirectory: info.isDirectory(),
        mtimeMs: info.mtimeMs,
      }
    } catch (cause) {
      if (missing(cause)) return undefined

      throw cause
    }
  },

  async readDir(path: string): Promise<readonly DirEntry[]> {
    const entries = await readdir(path, { withFileTypes: true })

    return entries.map((entry) => ({
      name: entry.name,
      isFile: entry.isFile(),
      isDirectory: entry.isDirectory(),
    }))
  },

  async mkdir(path: string, options: { readonly recursive?: boolean } = {}): Promise<void> {
    await mkdir(path, { recursive: options.recursive === true })
  },

  async chmod(path: string, mode: number): Promise<void> {
    await chmod(path, mode)
  },

  async remove(
    path: string,
    options: { readonly recursive?: boolean; readonly force?: boolean } = {},
  ): Promise<void> {
    await rm(path, {
      recursive: options.recursive === true,
      force: options.force === true,
    })
  },

  async rename(from: string, to: string): Promise<void> {
    await rename(from, to)
  },
}
