/**
 * El registro del servidor, también en un archivo dentro de `cache`.
 *
 * El registro estructurado escribe a la salida estándar, y eso basta cuando hay
 * una consola delante. No basta cuando se arranca desde un acceso directo o un
 * anfitrión: si el proceso falla, la ventana se cierra y no queda nada que leer.
 * Por eso se añade una copia en `<cache>/servidor.log`.
 *
 * Dos reglas:
 *
 * 1. **No puede tumbar el arranque.** Un disco lleno, una carpeta sin permisos o
 *    un archivo bloqueado se tragan en silencio; el registro en consola sigue.
 * 2. **No crece sin fin.** Al pasar del límite se rota a `servidor.log.1` y se
 *    descarta la copia anterior. Un registro de meses no se lee, se borra.
 */

import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { type LogEntry, toJsonLine } from '@rona/core'

/** El nombre del archivo dentro de la carpeta de caché. */
export const LOG_FILE_NAME = 'servidor.log'

/** A partir de aquí se rota. Dos megas son muchas líneas de diagnóstico. */
export const LOG_FILE_LIMIT = 2 * 1024 * 1024

export function logFilePath(cacheDir: string): string {
  return join(cacheDir, LOG_FILE_NAME)
}

/**
 * Deja sitio para la línea siguiente, si el archivo ya pasó del límite.
 *
 * `renameSync` no reemplaza en Windows: si queda un `servidor.log.1` de la
 * rotación anterior hay que borrarlo antes o el renombrado falla.
 */
function rotar(ruta: string, limite: number): void {
  try {
    if (statSync(ruta).size < limite) return

    rmSync(`${ruta}.1`, { force: true })
    renameSync(ruta, `${ruta}.1`)
  } catch {
    // Sin archivo, sin permisos o sin espacio: no hay nada que rotar.
  }
}

/**
 * Destino que escribe la misma línea en la consola y en el archivo.
 *
 * La entrada llega ya redactada por `createLogger`, así que aquí no se decide
 * qué es sensible: sólo se serializa igual que la salida estándar.
 */
export function fileLogSink(ruta: string, limite = LOG_FILE_LIMIT): (entry: LogEntry) => void {
  return (entry: LogEntry): void => {
    const linea = `${toJsonLine(entry)}\n`

    process.stdout.write(linea)

    try {
      mkdirSync(dirname(ruta), { recursive: true })
      rotar(ruta, limite)
      appendFileSync(ruta, linea, 'utf8')
    } catch {
      // El registro en archivo es una ayuda: su fallo no puede ser el fallo.
    }
  }
}
