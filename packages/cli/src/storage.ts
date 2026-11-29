/**
 * El espacio libre de la carpeta de descargas, medido por la cáscara.
 *
 * `statfs` es una operación del sistema de archivos; el servidor no la hace para
 * que su composición no dependa de Node. El CLI la inyecta en el motor de
 * descargas, y el móvil pondrá la suya.
 */

import { mkdir, statfs } from 'node:fs/promises'

export async function freeBytes(root: string): Promise<number> {
  // La carpeta puede no existir todavía: el espacio se mide en el disco que la
  // va a contener, no en una ruta que aún no está.
  await mkdir(root, { recursive: true })
  const espacio = await statfs(root)

  return espacio.bavail * espacio.bsize
}
