import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { LogEntry } from '@rona/core'
import { fileLogSink, LOG_FILE_NAME, logFilePath } from './log-file'

const temporales: string[] = []

async function carpeta(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'rona-log-'))
  temporales.push(dir)

  return dir
}

function entrada(msg: string): LogEntry {
  return { ts: '2026-11-30T00:00:00.000Z', level: 'info', msg, fields: { puerto: 7717 } }
}

/**
 * El sink también escribe a `stdout`; en una prueba eso ensucia la salida, así
 * que se captura y se restaura. Se comprueba de paso que no se perdió.
 */
function capturarSalida(): { lineas: string[]; restaurar: () => void } {
  const lineas: string[] = []
  const original = process.stdout.write.bind(process.stdout)

  process.stdout.write = ((trozo: string | Uint8Array): boolean => {
    lineas.push(typeof trozo === 'string' ? trozo : new TextDecoder().decode(trozo))

    return true
  }) as typeof process.stdout.write

  return { lineas, restaurar: () => (process.stdout.write = original) }
}

afterEach(async () => {
  for (const dir of temporales.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('registro del servidor en archivo', () => {
  test('escribe la misma línea en la consola y en cache/servidor.log', async () => {
    const dir = await carpeta()
    const ruta = logFilePath(dir)
    const salida = capturarSalida()

    try {
      fileLogSink(ruta)(entrada('servidor en marcha'))
    } finally {
      salida.restaurar()
    }

    const archivo = await readFile(ruta, 'utf8')
    const linea = JSON.parse(archivo.trim())

    expect(archivo.trim().split('\n')).toHaveLength(1)
    expect(linea.msg).toBe('servidor en marcha')
    expect(linea.puerto).toBe(7717)
    expect(salida.lineas).toHaveLength(1)
    expect(ruta.endsWith(LOG_FILE_NAME)).toBe(true)
  })

  test('rota a servidor.log.1 al pasar del límite', async () => {
    const dir = await carpeta()
    const ruta = logFilePath(dir)
    const salida = capturarSalida()
    const sink = fileLogSink(ruta, 20)

    try {
      sink(entrada('primera'))
      sink(entrada('segunda'))
    } finally {
      salida.restaurar()
    }

    expect((await readFile(`${ruta}.1`, 'utf8')).trim()).toContain('primera')
    expect((await readFile(ruta, 'utf8')).trim()).toContain('segunda')
  })

  test('un destino imposible no lanza ni pierde la consola', async () => {
    const dir = await carpeta()
    const bloqueo = join(dir, 'archivo')

    await writeFile(bloqueo, 'no es una carpeta')

    const salida = capturarSalida()

    try {
      expect(() => fileLogSink(join(bloqueo, LOG_FILE_NAME))(entrada('sin sitio'))).not.toThrow()
    } finally {
      salida.restaurar()
    }

    expect(salida.lineas).toHaveLength(1)
    expect((await stat(bloqueo)).isFile()).toBe(true)
  })
})
