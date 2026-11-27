import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ProviderRef, SearchResult, SqlDatabase } from '@rona/core'
import { findCoverUrl } from './cover-ref'
import { openDb } from './db'
import { runMigrations } from './migrations/runner'
import { createFeedRepository } from './repositories/feed'
import { createSearchRepository } from './repositories/search'
import { createTrendingRepository } from './repositories/trending'

/**
 * La portada que sale de un listado cacheado.
 *
 * Es el camino que hace que las tarjetas de la búsqueda tengan imagen sin abrir
 * la ficha: el `SearchResult` trae `coverUrl`, pero hasta ahora se guardaba sólo
 * en la caché de resultados y la ruta de portadas no la miraba.
 */

const REF: ProviderRef = { providerId: 'fixture', value: 'aurora-nocturna' }

function resultado(titulo: string, overrides: Partial<SearchResult> = {}): SearchResult {
  const ref = titulo.toLowerCase().replace(/\s+/g, '-')

  return {
    ref: { providerId: 'fixture', value: ref },
    title: titulo,
    coverUrl: `https://fixture.invalid/portada/${ref}.webp`,
    ...overrides,
  }
}

/** Cierra la base sin lanzar: algún test la cierra por su cuenta. */
function cerrarBase(db: SqlDatabase): void {
  try {
    db.close()
  } catch {
    // Ya estaba cerrada: no hay nada que hacer.
  }
}

async function withDb<T>(body: (db: SqlDatabase) => T): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'rona-portada-'))
  const db = openDb(join(dir, 'rona.db'))

  try {
    runMigrations(db)

    return body(db)
  } finally {
    // Windows no deja borrar un archivo abierto, y SQLite mantiene la base y sus
    // `-wal`/`-shm` hasta el cierre: cerrarla antes del `rm` es lo que permite
    // borrar el directorio sin un EBUSY que tape el resultado del test.
    cerrarBase(db)
    await rm(dir, { recursive: true, force: true })
  }
}

describe('findCoverUrl', () => {
  test('la saca de una búsqueda cacheada, sin detalle', async () => {
    await withDb((db) => {
      createSearchRepository(db).write('fixture', 'aurora', [resultado('Aurora Nocturna')])

      expect(findCoverUrl(db, REF)).toBe('https://fixture.invalid/portada/aurora-nocturna.webp')
    })
  })

  test('la saca también de las tendencias', async () => {
    await withDb((db) => {
      createTrendingRepository(db).write('fixture', [resultado('Aurora Nocturna')])

      expect(findCoverUrl(db, REF)).toBe('https://fixture.invalid/portada/aurora-nocturna.webp')
    })
  })

  /**
   * La fila de novedades es la que más lo necesita: es la única de la home que
   * sale entera de un listado, así que sin esta vía cada tarjeta pedía una
   * portada que la ruta contestaba 404 y la fila se pintaba de huecos.
   *
   * La entrada lleva `publishedAt`, y esa fecha es justo lo que la distingue: el
   * schema de `SearchResult` es estricto y la rechazaría, así que la prueba
   * también fija con qué forma se lee la fila del feed.
   */
  test('la saca del feed de novedades, que trae fecha', async () => {
    await withDb((db) => {
      createFeedRepository(db).write('fixture', [
        { ...resultado('Aurora Nocturna'), publishedAt: '2026-10-01T12:00:00.000Z' },
      ])

      expect(findCoverUrl(db, REF)).toBe('https://fixture.invalid/portada/aurora-nocturna.webp')
    })
  })

  test('una novedad de otro proveedor no cuenta', async () => {
    await withDb((db) => {
      createFeedRepository(db).write('otro', [
        { ...resultado('Aurora Nocturna'), publishedAt: '2026-10-01T12:00:00.000Z' },
      ])

      expect(findCoverUrl(db, REF)).toBeUndefined()
    })
  })

  test('sin listado cacheado no hay portada', async () => {
    await withDb((db) => {
      expect(findCoverUrl(db, REF)).toBeUndefined()
    })
  })

  test('un resultado de otro proveedor no cuenta', async () => {
    await withDb((db) => {
      createSearchRepository(db).write('otro', 'aurora', [resultado('Aurora Nocturna')])

      expect(findCoverUrl(db, REF)).toBeUndefined()
    })
  })

  test('un resultado sin portada no inventa una', async () => {
    await withDb((db) => {
      const sinPortada = resultado('Aurora Nocturna')
      createSearchRepository(db).write('fixture', 'aurora', [
        { ref: sinPortada.ref, title: sinPortada.title },
      ])

      expect(findCoverUrl(db, REF)).toBeUndefined()
    })
  })

  test('una fila ilegible en la caché no tumba la consulta', async () => {
    await withDb((db) => {
      // El respaldo y la escritura saltan las filas que no son JSON válido; la
      // consulta no las mira, pero la caché puede tenerlas de una versión
      // anterior y no puede ser un error de la ruta de portadas.
      db.query(
        `INSERT INTO search_cache (provider_id, query, results_json, fetched_at, ttl_s)
         VALUES ('fixture', 'rota', 'no es json', 0, 3600)`,
      ).run()
      db.query(
        `INSERT INTO search_cache (provider_id, query, results_json, fetched_at, ttl_s)
         VALUES ('fixture', 'forma', '[{"title": 1}]', 0, 3600)`,
      ).run()
      createSearchRepository(db).write('fixture', 'aurora', [resultado('Aurora Nocturna')])

      expect(findCoverUrl(db, REF)).toBe('https://fixture.invalid/portada/aurora-nocturna.webp')
    })
  })

  test('una portada con un esquema que no se admite no sale', async () => {
    await withDb((db) => {
      createSearchRepository(db).write('fixture', 'aurora', [
        resultado('Aurora Nocturna', { coverUrl: 'javascript:alert(1)' }),
      ])

      expect(findCoverUrl(db, REF)).toBeUndefined()
    })
  })

  test('la portada más reciente gana y una caché vieja no la borra', async () => {
    await withDb((db) => {
      createSearchRepository(db).write('fixture', 'aurora', [resultado('Aurora Nocturna')], 2_000)
      createTrendingRepository(db).write(
        'fixture',
        [resultado('Aurora Nocturna', { coverUrl: 'https://fixture.invalid/nueva.webp' })],
        1_000,
      )

      // La de tendencias es más vieja: no pisa la de la búsqueda.
      expect(findCoverUrl(db, REF)).toBe('https://fixture.invalid/portada/aurora-nocturna.webp')

      createTrendingRepository(db).write(
        'fixture',
        [resultado('Aurora Nocturna', { coverUrl: 'https://fixture.invalid/nueva.webp' })],
        3_000,
      )

      expect(findCoverUrl(db, REF)).toBe('https://fixture.invalid/nueva.webp')
    })
  })

  test('la consulta es una búsqueda por clave, no un recorrido', async () => {
    await withDb((db) => {
      const plan = db
        .query<{ detail: string }, []>(
          `EXPLAIN QUERY PLAN
           SELECT url FROM known_cover WHERE provider_id = 'fixture' AND provider_ref = 'x'`,
        )
        .all()
        .map((fila) => fila.detail)
        .join(' ')

      expect(plan).toContain('known_cover')
      expect(plan).toContain('USING')
    })
  })
})
