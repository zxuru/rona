/**
 * La base se usa **sólo** por el puerto.
 *
 * El adaptador de escritorio es una traducción fina; si un repositorio se
 * colara a `prepare`, `run` o cualquier método que no esté en `SqlDatabase`, el
 * móvil no podría abrir la misma base. Esta prueba envuelve la conexión en un
 * grabador que sólo expone el puerto y corre las migraciones por él.
 */

import { describe, expect, test } from 'bun:test'
import type { SqlBinding, SqlDatabase } from '@rona/core'
import { openDb } from './db'
import { runMigrations, schemaVersion } from './migrations/runner'

function grabando(base: SqlDatabase): {
  readonly db: SqlDatabase
  readonly consultas: readonly string[]
} {
  const consultas: string[] = []

  const db: SqlDatabase = {
    filename: base.filename,
    query<Row = unknown, Params extends readonly SqlBinding[] = readonly SqlBinding[]>(
      sql: string,
    ) {
      consultas.push(sql)

      return base.query<Row, Params>(sql)
    },
    exec: (sql) => {
      consultas.push(sql)
      base.exec(sql)
    },
    transaction: (fn) => base.transaction(fn),
    close: () => base.close(),
  }

  return { db, consultas }
}

describe('la conexión por el puerto', () => {
  test('las migraciones corren sin tocar métodos de Bun', () => {
    const base = openDb(':memory:')

    try {
      const { db, consultas } = grabando(base)
      const report = runMigrations(db)

      expect(report.applied.length).toBeGreaterThan(0)
      expect(schemaVersion(db)).toBe(report.version)
      expect(consultas.some((sql) => sql.includes('schema_version'))).toBe(true)
    } finally {
      base.close()
    }
  })

  test('una transacción del puerto se ejecuta y confirma', () => {
    const base = openDb(':memory:')

    try {
      const { db } = grabando(base)
      runMigrations(db)

      db.transaction(() => {
        db.exec('CREATE TABLE puerto_prueba (valor INTEGER)')
        db.query('INSERT INTO puerto_prueba (valor) VALUES (?)').run(7)
      })()

      expect(db.query<{ valor: number }, []>('SELECT valor FROM puerto_prueba').get()).toEqual({
        valor: 7,
      })
    } finally {
      base.close()
    }
  })
})
