/**
 * Apertura de la base y sus ajustes de conexión.
 *
 * Este paquete es el **único** que abre SQLite: ningún otro importa `bun:sqlite`,
 * y hay un test que lo comprueba recorriendo el resto de los paquetes. Sin esa
 * regla, la política de caché y de TTL acabaría reimplementada en cada consumidor
 * y con criterios distintos.
 *
 * Los tres `PRAGMA` no son adorno:
 *
 * - `journal_mode = WAL`: lectura y escritura a la vez. Sin él, la interfaz
 *   leyendo mientras se escribe la revalidación da `SQLITE_BUSY`.
 * - `foreign_keys = ON`: SQLite viene con las claves foráneas **apagadas**, así
 *   que `ON DELETE CASCADE` no hace nada y quedan huérfanos. Es el ajuste que
 *   más se olvida porque el esquema se lee como si estuviera activo.
 * - `busy_timeout = 5000`: esperar a que el otro termine en vez de fallar al
 *   instante. La cola de revalidación escribe en paralelo con las lecturas.
 */

import { Database } from 'bun:sqlite'
import type { SqlBinding, SqlDatabase } from '@rona/core'

/** Milisegundos que una conexión espera a que se libere el bloqueo. */
export const BUSY_TIMEOUT_MS = 5000

/**
 * El tipo de conexión, con nombre propio.
 *
 * Los demás paquetes lo importan de aquí en lugar de importar el módulo de
 * SQLite de Bun: este paquete es su único dueño, y hay un test que recorre todos
 * los paquetes para comprobar que nadie más lo nombra. El tipo es el puerto de
 * `core`, no el de Bun: el día que la cáscara móvil abra la base con Rust, los
 * repositorios no cambian.
 */
export type StoreConnection = SqlDatabase

/**
 * Abre la base en la ruta indicada, creándola si no existe.
 *
 * Funciona con `:memory:` además de con un archivo, porque los tests de
 * `recsys` tienen que correr sin tocar el disco.
 *
 * No devuelve un `Result`: no poder abrir la base no es algo de lo que la
 * aplicación pueda recuperarse con una alternativa. Falla, y quien arranca lo
 * cuenta.
 */
/** Intentos al abrir la base si el archivo está ocupado un instante. */
export const OPEN_DB_ATTEMPTS = 4

/** Espera base entre intentos; crece con cada uno (300, 600, 900 ms…). */
export const OPEN_DB_RETRY_MS = 300

export interface OpenDbOptions {
  readonly attempts?: number
  readonly retryMs?: number
}

/**
 * ¿Es un fallo que puede desaparecer solo?
 *
 * SQLite abre el archivo en **sólo lectura** sin avisar cuando otro proceso
 * (un antivirus, una copia de seguridad, la instancia anterior cerrándose) lo
 * tiene un instante sin compartir escritura. La conexión queda viva, las
 * lecturas van, y la primera escritura —guardar episodios, una marca, el
 * progreso— falla con «attempt to write a readonly database». Reabrir tras una
 * pausa corta lo resuelve; por eso se reconoce como fallo pasajero.
 */
function esFalloPasajero(cause: unknown): boolean {
  const texto = cause instanceof Error ? `${cause.name} ${cause.message}` : String(cause)
  return /readonly|read-only|locked|busy|unable to open/i.test(texto)
}

/**
 * Comprueba que la conexión acepta escritura sin tocar datos.
 *
 * No vale `BEGIN IMMEDIATE`: en modo WAL esa orden sólo toma bloqueos y una
 * conexión abierta en sólo lectura la supera. El fallo aparece al escribir la
 * primera página. Por eso se reescribe `user_version` con el mismo valor que ya
 * tiene: fuerza una escritura real de la cabecera sin cambiar ni una fila. Si la
 * conexión es de sólo lectura, aquí salta `SQLITE_READONLY` y se puede reintentar
 * antes de entregar una base que parece buena pero no guarda nada.
 */
function comprobarEscritura(db: Database): void {
  const fila = (db.query('PRAGMA user_version').get() ?? {}) as Record<string, unknown>
  const actual = Number(fila.user_version ?? Object.values(fila)[0] ?? 0)
  const version = Number.isInteger(actual) && actual >= 0 ? actual : 0
  db.exec(`PRAGMA user_version = ${version}`)
}

export function openDb(path: string, options: OpenDbOptions = {}): SqlDatabase {
  const attempts = Math.max(1, options.attempts ?? OPEN_DB_ATTEMPTS)
  const retryMs = Math.max(0, options.retryMs ?? OPEN_DB_RETRY_MS)
  let lastError: unknown

  for (let attempt = 0; attempt < attempts; attempt++) {
    const db = new Database(path, { create: true })
    try {
      db.exec('PRAGMA journal_mode = WAL')
      db.exec('PRAGMA foreign_keys = ON')
      db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
      comprobarEscritura(db)

      return wrapDatabase(db)
    } catch (cause) {
      lastError = cause
      try {
        db.close()
      } catch {
        // Una conexión que no llegó a abrirse del todo no siempre se puede cerrar.
      }
      if (attempt + 1 >= attempts || !esFalloPasajero(cause)) throw cause
      Bun.sleepSync(retryMs * (attempt + 1))
    }
  }

  throw lastError
}

/**
 * Envuelve una conexión de Bun en el puerto.
 *
 * Se exporta para la verificación de copias, que abre en sólo lectura y no debe
 * pasar por los `PRAGMA` de escritura de `openDb`.
 */
export function wrapDatabase(db: Database): SqlDatabase {
  /*
    El adaptador traduce el puerto al API de Bun.

    No se puede devolver `Database` directamente: su `query` acepta una unión de
    tuplas de parámetros que no es asignable al contrato genérico, y el puerto
    tiene que poder implementarlo también el comando SQLite de Android. La
    traducción es una capa de tres métodos; lo que se prepara y se ejecuta sigue
    siendo la misma sentencia de Bun.
  */
  return {
    filename: db.filename,
    query<Row = unknown, Params extends readonly SqlBinding[] = readonly SqlBinding[]>(
      sql: string,
    ) {
      const statement = db.query<Row, SqlBinding[]>(sql)

      return {
        get: (...params: Params) => statement.get(...params),
        all: (...params: Params) => statement.all(...params),
        run: (...params: Params) => statement.run(...params),
      }
    },
    exec: (sql) => {
      db.exec(sql)
    },
    transaction: <T>(fn: () => T) => db.transaction(fn),
    close: () => {
      db.close()
    },
  }
}
