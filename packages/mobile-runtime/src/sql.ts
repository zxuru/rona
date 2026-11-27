/**
 * SQLite en el WebView, por el puerto `SqlDatabase`.
 *
 * En escritorio la base la abre Bun; en el móvil no hay `bun:sqlite`, así que
 * SQLite viaja compilado a WebAssembly (`sql.js`). El dominio no cambia: sigue
 * preparando sentencias y esperando resultados sincrónicos, que es lo que el
 * puerto promete.
 *
 * La base vive en memoria. `persistencia.ts` la vuelca a IndexedDB después de
 * cada escritura (con retardo) y al ocultar la app. Exportar el archivo entero es
 * barato para el tamaño de un catálogo y evita inventar un diario propio.
 */

import type { SqlBinding, SqlDatabase, SqlRunResult, SqlStatement } from '@rona/core'
import type { Database, SqlValue } from 'sql.js'

function valor(entrada: SqlBinding): SqlValue {
  if (typeof entrada === 'bigint') return Number(entrada)
  if (typeof entrada === 'boolean') return entrada ? 1 : 0
  if (entrada instanceof ArrayBuffer) return new Uint8Array(entrada)

  return entrada
}

export interface SqlJsOptions {
  /** Se llama después de una escritura, para programar el volcado. */
  readonly onWrite?: (() => void) | undefined
  readonly filename?: string | undefined
}

/**
 * Envuelve la conexión de sql.js en el puerto de `core`.
 *
 * No se cachean las sentencias preparadas: los repositorios piden una por
 * llamada y sql.js libera la memoria de cada una. Cachear por SQL ahorraría
 * poco y añadiría un dueño de la vida de cada `Statement`, que es justo donde
 * aparecen las fugas.
 */
export function wrapSqlJs(raw: Database, options: SqlJsOptions = {}): SqlDatabase {
  let profundidad = 0

  const avisar = (): void => {
    options.onWrite?.()
  }

  function ultimaFila(): number {
    const resultado = raw.exec('SELECT last_insert_rowid()')
    const valorCrudo = resultado[0]?.values[0]?.[0]

    return typeof valorCrudo === 'number' ? valorCrudo : 0
  }

  return {
    filename: options.filename ?? ':memory:',

    query<Row = unknown, Params extends readonly SqlBinding[] = readonly SqlBinding[]>(
      sql: string,
    ): SqlStatement<Row, Params> {
      function preparar(params: Params) {
        const sentencia = raw.prepare(sql)
        sentencia.bind(params.map(valor))

        return sentencia
      }

      return {
        get: (...params: Params): Row | null => {
          const sentencia = preparar(params)
          try {
            if (!sentencia.step()) return null

            return sentencia.getAsObject() as Row
          } finally {
            sentencia.free()
          }
        },
        all: (...params: Params): Row[] => {
          const sentencia = preparar(params)
          const filas: Row[] = []
          try {
            while (sentencia.step()) filas.push(sentencia.getAsObject() as Row)

            return filas
          } finally {
            sentencia.free()
          }
        },
        run: (...params: Params): SqlRunResult => {
          const sentencia = preparar(params)
          try {
            sentencia.step()
            const changes = raw.getRowsModified()
            const lastInsertRowid = ultimaFila()
            avisar()

            return { changes, lastInsertRowid }
          } finally {
            sentencia.free()
          }
        },
      }
    },

    exec: (sql) => {
      raw.exec(sql)
      avisar()
    },

    transaction: <T>(fn: () => T) => {
      return (): T => {
        const nivel = profundidad
        const punto = `rona_sp_${nivel}`
        raw.exec(nivel === 0 ? 'BEGIN' : `SAVEPOINT ${punto}`)
        profundidad = nivel + 1

        try {
          const resultado = fn()
          raw.exec(nivel === 0 ? 'COMMIT' : `RELEASE ${punto}`)
          avisar()

          return resultado
        } catch (cause) {
          try {
            if (nivel === 0) {
              raw.exec('ROLLBACK')
            } else {
              raw.exec(`ROLLBACK TO ${punto}`)
              raw.exec(`RELEASE ${punto}`)
            }
          } catch {
            // Una transacción que ya no existe no se puede deshacer otra vez;
            // el error que importa es el original.
          }

          throw cause
        } finally {
          profundidad = nivel
        }
      }
    },

    close: () => {
      raw.close()
    },
  }
}
