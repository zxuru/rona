/**
 * Aplicación de migraciones, sin sistema de archivos.
 *
 * El runner de escritorio lee los `.sql` con `node:fs`; esta mitad sólo aplica
 * una lista que ya viaja en memoria. El móvil importa los archivos como texto en
 * el build y llama a `runMigrations(db, migraciones)`, sin tocar disco.
 */

import type { SqlDatabase } from '@rona/core'
import { StoreError } from '@rona/core'

/** Nombre de archivo de una migración: cuatro dígitos, guion y nombre. */
export const MIGRATION_NAME = /^(\d{4})-([a-z0-9-]+)\.sql$/

/** Lo que una migración **no** puede traer: control de transacciones. */
const TRANSACTION_CONTROL = /^\s*(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i

/** Quita comentarios de SQL para que una palabra prohibida en un comentario no cuente. */
export function sinComentarios(sql: string): string {
  return sql
    .replaceAll(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((linea) => {
      const corte = linea.indexOf('--')

      return corte === -1 ? linea : linea.slice(0, corte)
    })
    .join('\n')
}

/** La primera sentencia de control de transacciones que trae un archivo, si la trae. */
export function transactionControl(sql: string): string | undefined {
  for (const sentencia of sinComentarios(sql).split(';')) {
    if (TRANSACTION_CONTROL.test(sentencia)) return sentencia.trim()
  }

  return undefined
}

export interface MigrationFile {
  readonly version: number
  readonly name: string
  readonly file: string
  readonly sql: string
}

export interface MigrationReport {
  /** Versiones aplicadas en esta llamada, en orden. Vacío si no había ninguna. */
  readonly applied: readonly number[]
  /** Versión del esquema al terminar. */
  readonly version: number
}

/**
 * Ordena y valida una lista de migraciones.
 *
 * La usan las dos mitades: el runner de escritorio después de leer el
 * directorio y el móvil después de reunir los `.sql` del bundle. Sin la
 * comprobación de huecos, un archivo que no entra en el paquete deja el esquema a
 * medias y la base se queda con una versión que ya no tiene sentido.
 */
export function validateMigrations(migrations: readonly MigrationFile[]): readonly MigrationFile[] {
  const ordenadas = [...migrations].sort((a, b) => a.version - b.version)

  for (const migration of ordenadas) {
    if (!Number.isInteger(migration.version) || migration.version < 1) {
      throw new StoreError({
        message: `la migración ${migration.file} tiene una versión que no es un entero positivo: ${migration.version}`,
        scope: 'catalog-store',
        op: 'validateMigrations',
      })
    }
  }

  const repetidas = ordenadas.filter(
    (migration, index) => index > 0 && ordenadas[index - 1]?.version === migration.version,
  )
  if (repetidas.length > 0) {
    throw new StoreError({
      message: `hay dos migraciones con la misma versión: ${repetidas.map((m) => m.file).join(', ')}`,
      scope: 'catalog-store',
      op: 'validateMigrations',
    })
  }

  const huecos = ordenadas.filter((migration, index) => migration.version !== index + 1)
  if (huecos.length > 0) {
    throw new StoreError({
      message: `las migraciones tienen que ser 1, 2, 3… sin huecos; la primera que no cuadra es ${huecos[0]?.file ?? '(desconocida)'}`,
      scope: 'catalog-store',
      op: 'validateMigrations',
    })
  }

  return ordenadas
}

function createVersionTable(db: SqlDatabase): void {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)',
  )
}

/** Versión aplicada más alta, o 0 si no hay ninguna. */
export function schemaVersion(db: SqlDatabase): number {
  createVersionTable(db)
  const row = db.query('SELECT MAX(version) AS version FROM schema_version').get()

  return typeof row === 'object' && row !== null && 'version' in row ? Number(row.version ?? 0) : 0
}

/**
 * Aplica las migraciones pendientes y devuelve qué se hizo.
 *
 * Se pueden inyectar las migraciones para probar un archivo que falla sin dejar
 * un `.sql` roto en el repositorio.
 */
export function runMigrations(
  db: SqlDatabase,
  migrations: readonly MigrationFile[],
): MigrationReport {
  const applied: number[] = []
  const pendientes = validateMigrations(migrations)

  const maxima = pendientes.reduce((mayor, migration) => Math.max(mayor, migration.version), 0)
  const actual = schemaVersion(db)

  if (actual > maxima) {
    throw new StoreError({
      message: `la base está en la versión ${actual} y estas migraciones sólo llegan a la ${maxima}; no se toca una base más nueva`,
      scope: 'catalog-store',
      op: 'runMigrations',
    })
  }

  for (const migration of pendientes) {
    if (migration.version <= schemaVersion(db)) continue

    const control = transactionControl(migration.sql)
    if (control !== undefined) {
      throw new StoreError({
        message: `la migración ${migration.file} trae control de transacciones («${control}»); el runner ya envuelve cada archivo en la suya`,
        scope: 'catalog-store',
        op: 'runMigrations',
      })
    }

    const apply = db.transaction(() => {
      db.exec(migration.sql)
      db.query('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        Date.now(),
      )
    })

    try {
      apply()
    } catch (cause) {
      throw new StoreError({
        message: `la migración ${migration.file} falló: ${cause instanceof Error ? cause.message : String(cause)}`,
        scope: 'catalog-store',
        op: 'runMigrations',
        cause,
      })
    }

    applied.push(migration.version)
  }

  return { applied, version: schemaVersion(db) }
}
