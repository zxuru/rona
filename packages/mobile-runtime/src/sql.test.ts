/**
 * El adaptador de SQLite del móvil, medido con sql.js de verdad.
 *
 * No se finge la base: lo que hay que comprobar es que el puerto se cumple con
 * el motor que corre en el WebView —parámetros, transacciones, cambios y el
 * último id—, y un doble habría escondido justo las diferencias entre Bun y
 * sql.js.
 */

import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import initSqlJs from 'sql.js'
import { wrapSqlJs } from './sql'

const SQL = await initSqlJs({
  locateFile: (archivo) => join(import.meta.dir, '..', 'node_modules', 'sql.js', 'dist', archivo),
})

function base(): ReturnType<typeof wrapSqlJs> {
  const db = wrapSqlJs(new SQL.Database())

  db.exec(
    'CREATE TABLE prueba (id INTEGER PRIMARY KEY, nombre TEXT, activo INTEGER, numero INTEGER)',
  )

  return db
}

describe('el puerto SqlDatabase sobre sql.js', () => {
  test('guarda y lee filas con parámetros', () => {
    const db = base()

    db.query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)').run('aurora', 1)
    const fila = db
      .query<{ nombre: string; activo: number }>('SELECT nombre, activo FROM prueba')
      .get()

    expect(fila).toEqual({ nombre: 'aurora', activo: 1 })

    db.close()
  })

  test('all devuelve todas las filas en orden', () => {
    const db = base()

    db.query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)').run('una', 1)
    db.query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)').run('dos', 0)

    const filas = db.query<{ nombre: string }>('SELECT nombre FROM prueba ORDER BY id').all()

    expect(filas.map((fila) => fila.nombre)).toEqual(['una', 'dos'])

    db.close()
  })

  test('una transacción que falla no deja la fila escrita', () => {
    const db = base()
    const escribe = db.transaction(() => {
      db.query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)').run('dentro', 1)
      throw new Error('a propósito')
    })

    expect(escribe).toThrow('a propósito')
    expect(db.query('SELECT COUNT(*) AS total FROM prueba').get()).toEqual({ total: 0 })

    db.close()
  })

  test('una transacción confirmada deja la fila', () => {
    const db = base()
    const escribe = db.transaction(() => {
      db.query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)').run('fuera', 1)
    })

    escribe()

    expect(db.query('SELECT COUNT(*) AS total FROM prueba').get()).toEqual({ total: 1 })

    db.close()
  })

  test('los booleanos y los bigint viajan como números', () => {
    const db = base()

    db.query('INSERT INTO prueba (nombre, activo, numero) VALUES (?, ?, ?)').run(
      'con-booleano',
      true,
      7n,
    )

    expect(
      db.query<{ activo: number; numero: number }>('SELECT activo, numero FROM prueba').get(),
    ).toEqual({ activo: 1, numero: 7 })

    db.close()
  })

  test('run devuelve los cambios y el último id insertado', () => {
    const db = base()
    db.query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)').run('primera', 1)

    const resultado = db
      .query('INSERT INTO prueba (nombre, activo) VALUES (?, ?)')
      .run('segunda', 1)

    expect(resultado.changes).toBe(1)
    expect(Number(resultado.lastInsertRowid)).toBe(2)

    db.close()
  })

  test('avisa de cada escritura para que la cáscara programe el volcado', () => {
    let escrituras = 0
    const db = wrapSqlJs(new SQL.Database(), { onWrite: () => escrituras++ })

    db.exec('CREATE TABLE prueba (id INTEGER PRIMARY KEY)')
    db.query('INSERT INTO prueba DEFAULT VALUES').run()

    expect(escrituras).toBe(2)

    db.close()
  })
})
