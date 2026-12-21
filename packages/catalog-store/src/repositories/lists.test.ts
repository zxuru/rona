import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AnimeDetail, ProviderRef, SqlDatabase } from '@rona/core'
import { openDb } from '../db'
import { runMigrations } from '../migrations/runner'
import { createAnimeRepository } from './anime'
import {
  createUserListsRepository,
  ListItemAnimeNotFoundError,
  ListNameConflictError,
  ListNotFoundError,
  normalizeListName,
} from './lists'

const REF: ProviderRef = { providerId: 'fixture', value: 'aurora-nocturna' }
const OTRA: ProviderRef = { providerId: 'fixture', value: 'mar-de-cristal' }

function detalle(ref: ProviderRef, title: string): AnimeDetail {
  return {
    ref,
    title,
    titleAlt: title,
    coverUrl: 'https://fixture.invalid/portada/aurora.webp',
    year: 2019,
    kind: 'tv',
    synopsis: 'Una sinopsis.',
    status: 'finished',
    episodeCount: 12,
    genres: ['Acción'],
    studios: ['Estudio Cobre'],
  }
}

async function withDb<T>(body: (db: SqlDatabase) => Promise<T> | T): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'rona-listas-repo-'))
  const db = openDb(join(dir, 'rona.db'))

  try {
    runMigrations(db)
    return await body(db)
  } finally {
    try {
      db.close()
    } catch {
      // Ya estaba cerrada.
    }
    await rm(dir, { recursive: true, force: true })
  }
}

describe('normalizeListName', () => {
  test('recorta, colapsa espacios y calcula la clave en minúsculas', () => {
    expect(normalizeListName('  Con   amigos  ')).toEqual({ name: 'Con amigos', key: 'con amigos' })
    expect(normalizeListName('WAIFUS').key).toBe(normalizeListName('waifus').key)
  })

  test('un nombre vacío no es un nombre', () => {
    expect(() => normalizeListName('   ')).toThrow()
  })
})

describe('el repositorio de listas personalizadas', () => {
  test('crea, renombra y borra; el nombre es único sin distinguir mayúsculas', async () => {
    await withDb((db) => {
      const listas = createUserListsRepository(db)

      const creada = listas.createUserList('  Con amigos  ')
      expect(creada.name).toBe('Con amigos')
      expect(creada.itemCount).toBe(0)
      expect(() => listas.createUserList('con amigos')).toThrow(ListNameConflictError)

      const segunda = listas.createUserList('Pendientes')
      expect(() => listas.renameUserList(segunda.id, 'CON AMIGOS')).toThrow(ListNameConflictError)
      expect(listas.renameUserList(segunda.id, 'Para el finde')?.name).toBe('Para el finde')
      expect(listas.renameUserList(999, 'Otra')).toBeUndefined()

      expect(listas.listUserLists().map((lista) => lista.name)).toEqual([
        'Con amigos',
        'Para el finde',
      ])
      expect(listas.deleteUserList(segunda.id)).toBe(true)
      expect(listas.deleteUserList(segunda.id)).toBe(false)
      expect(listas.getUserList(segunda.id)).toBeUndefined()
    })
  })

  test('la pertenencia es idempotente, se lee con contains y sale con delete', async () => {
    await withDb((db) => {
      createAnimeRepository(db).write(REF, detalle(REF, 'Aurora Nocturna'), 60_000)
      createAnimeRepository(db).write(OTRA, detalle(OTRA, 'Mar de Cristal'), 60_000)
      const listas = createUserListsRepository(db)
      const lista = listas.createUserList('Con amigos')

      listas.setUserListItem(lista.id, REF, true)
      listas.setUserListItem(lista.id, REF, true)
      listas.setUserListItem(lista.id, OTRA, true)

      expect(listas.listUserLists(REF)).toEqual([
        expect.objectContaining({ id: lista.id, itemCount: 2, contains: true }),
      ])
      expect(listas.listUserLists()).toEqual([expect.objectContaining({ itemCount: 2 })])
      expect(Object.hasOwn(listas.listUserLists()[0] ?? {}, 'contains')).toBe(false)

      // La más reciente primero.
      expect(listas.getUserList(lista.id)?.items.map((item) => item.title)).toEqual([
        'Mar de Cristal',
        'Aurora Nocturna',
      ])

      listas.setUserListItem(lista.id, REF, false)
      listas.setUserListItem(lista.id, REF, false)
      expect(listas.getUserList(lista.id)?.items.map((item) => item.title)).toEqual([
        'Mar de Cristal',
      ])
    })
  })

  test('añadir exige lista y obra; quitar solo exige que la lista exista', async () => {
    await withDb((db) => {
      createAnimeRepository(db).write(REF, detalle(REF, 'Aurora Nocturna'), 60_000)
      const listas = createUserListsRepository(db)
      const lista = listas.createUserList('Con amigos')

      expect(() => listas.setUserListItem(999, REF, true)).toThrow(ListNotFoundError)
      expect(() => listas.setUserListItem(lista.id, OTRA, true)).toThrow(ListItemAnimeNotFoundError)
      expect(() => listas.setUserListItem(lista.id, OTRA, false)).not.toThrow()
      expect(() => listas.setUserListItem(999, REF, false)).toThrow(ListNotFoundError)
    })
  })

  test('borrar una lista se lleva sus pertenencias', async () => {
    await withDb((db) => {
      createAnimeRepository(db).write(REF, detalle(REF, 'Aurora Nocturna'), 60_000)
      const listas = createUserListsRepository(db)
      const lista = listas.createUserList('Temporal')
      listas.setUserListItem(lista.id, REF, true)

      listas.deleteUserList(lista.id)

      const filas = db
        .query<{ total: number }, []>('SELECT COUNT(*) AS total FROM user_list_item')
        .get()
      expect(Number(filas?.total ?? -1)).toBe(0)
    })
  })
})
