/**
 * Las rutas de listas personalizadas, contra la aplicación montada.
 *
 * Lo que se mide es el contrato que consume la interfaz: el alta con su 201, el
 * nombre único sin distinguir mayúsculas (409), la pertenencia idempotente (204),
 * `contains` solo cuando se pregunta por una obra y las obras filtradas por el
 * interruptor de adultos.
 */

import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb, runMigrations } from '@rona/catalog-store'
import type { UserListResponse, UserListSummary, UserListsResponse } from '@rona/core'
import { createFixtureProvider } from '@rona/providers-fixture'
import { createApp, createContainer } from '../index'
import { TIEMPO_DE_PRUEBA_MS } from './tiempo-de-prueba'

setDefaultTimeout(TIEMPO_DE_PRUEBA_MS)

const PORT = 7721
const SESSION_COOKIE = 'nn_session'
const SESSION_VALUE = 'sesion-de-prueba'
const BASE = `http://127.0.0.1:${PORT}`
const GOOD = { cookie: `${SESSION_COOKIE}=${SESSION_VALUE}`, origin: BASE }
const JSON_HEADERS = { ...GOOD, 'content-type': 'application/json' }

const REF = 'aurora-nocturna'
const AURORA = { providerId: 'fixture', value: REF }

type Pedir = (ruta: string, init?: RequestInit) => Promise<Response>

async function conApp<T>(
  body: (contexto: { pedir: Pedir; db: ReturnType<typeof openDb> }) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'rona-listas-'))
  const db = openDb(join(dir, 'rona.db'))
  runMigrations(db)
  const container = createContainer({ db })
  const proveedor = createFixtureProvider()

  try {
    const servidor = createApp({
      port: PORT,
      session: {
        cookieName: SESSION_COOKIE,
        value: SESSION_VALUE,
        matches: (candidate) => candidate === SESSION_VALUE,
      },
      bootToken: 'token',
      version: '0.1.0',
      plugins: { active: [{ provider: proveedor, file: '/plugins/fixture.ts' }], rejected: [] },
      container,
    })

    return await body({
      pedir: async (ruta, init) =>
        await Promise.resolve(servidor.request(`${BASE}${ruta}`, init ?? { headers: GOOD })),
      db,
    })
  } finally {
    await container.close().catch(() => {})
    await rm(dir, { recursive: true, force: true })
  }
}

/** Abre la ficha: sin ella la obra no está en el catálogo local y no se puede añadir. */
async function abrirFicha(pedir: Pedir) {
  await pedir(`/api/anime/fixture/${REF}`, { headers: GOOD })
}

function crear(pedir: Pedir, name: unknown) {
  return pedir('/api/lists', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ name }),
  })
}

function renombrar(pedir: Pedir, id: number, name: unknown) {
  return pedir(`/api/lists/${id}`, {
    method: 'PATCH',
    headers: JSON_HEADERS,
    body: JSON.stringify({ name }),
  })
}

function anadir(pedir: Pedir, id: number, ref: unknown = AURORA) {
  return pedir(`/api/lists/${id}/items`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ ref }),
  })
}

function quitar(pedir: Pedir, id: number, providerId = AURORA.providerId, ref = AURORA.value) {
  return pedir(
    `/api/lists/${id}/items?providerId=${encodeURIComponent(providerId)}&ref=${encodeURIComponent(ref)}`,
    { method: 'DELETE', headers: GOOD },
  )
}

async function listas(pedir: Pedir, consulta = ''): Promise<UserListsResponse> {
  const respuesta = await pedir(`/api/lists${consulta}`)
  expect(respuesta.status).toBe(200)
  return (await respuesta.json()) as UserListsResponse
}

async function crearId(pedir: Pedir, name: string): Promise<number> {
  const respuesta = await crear(pedir, name)
  expect(respuesta.status).toBe(201)
  return ((await respuesta.json()) as UserListSummary).id
}

describe('las listas personalizadas', () => {
  test('sin listas la lectura es una lista vacía, no un error', async () => {
    await conApp(async ({ pedir }) => {
      const respuesta = await pedir('/api/lists')
      expect(respuesta.status).toBe(200)
      expect(await respuesta.json()).toEqual({ lists: [] })
    })
  })

  test('crear devuelve 201 con el resumen y la lista aparece después', async () => {
    await conApp(async ({ pedir }) => {
      const respuesta = await crear(pedir, '  Con amigos  ')
      expect(respuesta.status).toBe(201)

      const creada = (await respuesta.json()) as UserListSummary
      expect(creada.id).toBeGreaterThan(0)
      expect(creada.name).toBe('Con amigos')
      expect(creada.itemCount).toBe(0)
      expect(creada.contains).toBeUndefined()
      expect(Number.isNaN(Date.parse(creada.updatedAt))).toBe(false)

      const cuerpo = await listas(pedir)
      expect(cuerpo.lists).toEqual([creada])
    })
  })

  test('un nombre vacío, largo o con campos de más es 400; no JSON también', async () => {
    await conApp(async ({ pedir }) => {
      for (const nombre of ['', '   ', 'x'.repeat(61), 42, null]) {
        expect((await crear(pedir, nombre)).status).toBe(400)
      }
      expect(
        (
          await pedir('/api/lists', {
            method: 'POST',
            headers: JSON_HEADERS,
            body: JSON.stringify({ name: 'Válida', id: 9 }),
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await pedir('/api/lists', {
            method: 'POST',
            headers: JSON_HEADERS,
            body: '{',
          })
        ).status,
      ).toBe(400)
    })
  })

  test('el nombre es único sin distinguir mayúsculas ni espacios sobrantes', async () => {
    await conApp(async ({ pedir }) => {
      await crearId(pedir, 'Waifus')

      expect((await crear(pedir, 'waifus')).status).toBe(409)
      expect((await crear(pedir, '  WAIFUS  ')).status).toBe(409)
      expect((await listas(pedir)).lists).toHaveLength(1)
    })
  })

  test('renombrar cambia el nombre, respeta el 409 y el 404', async () => {
    await conApp(async ({ pedir }) => {
      const id = await crearId(pedir, 'Pendientes')
      await crearId(pedir, 'Favoritas')

      const cambiada = await renombrar(pedir, id, 'Para el finde')
      expect(cambiada.status).toBe(200)
      expect(((await cambiada.json()) as UserListSummary).name).toBe('Para el finde')

      // Renombrarse a sí misma con otras mayúsculas no es un choque consigo misma.
      expect((await renombrar(pedir, id, 'PARA EL FINDE')).status).toBe(200)

      expect((await renombrar(pedir, id, 'favoritas')).status).toBe(409)
      expect((await renombrar(pedir, 9999, 'Otra')).status).toBe(404)
      expect((await renombrar(pedir, id, '   ')).status).toBe(400)

      expect((await listas(pedir)).lists.map((l) => l.name)).toEqual(['Favoritas', 'PARA EL FINDE'])
    })
  })

  test('borrar una lista es 204, la quita de la lectura y deja 404 al repetir', async () => {
    await conApp(async ({ pedir }) => {
      const id = await crearId(pedir, 'Temporal')
      await abrirFicha(pedir)
      await anadir(pedir, id)

      const borrada = await pedir(`/api/lists/${id}`, { method: 'DELETE', headers: GOOD })
      expect(borrada.status).toBe(204)

      expect((await pedir(`/api/lists/${id}`)).status).toBe(404)
      expect((await pedir(`/api/lists/${id}`, { method: 'DELETE', headers: GOOD })).status).toBe(
        404,
      )
      expect((await listas(pedir)).lists).toEqual([])
    })
  })

  test('añadir una obra es idempotente y la lista la devuelve con la forma de quiero ver', async () => {
    await conApp(async ({ pedir }) => {
      await abrirFicha(pedir)
      const id = await crearId(pedir, 'Con amigos')

      expect((await anadir(pedir, id)).status).toBe(204)
      expect((await anadir(pedir, id)).status).toBe(204)

      const respuesta = await pedir(`/api/lists/${id}`)
      expect(respuesta.status).toBe(200)
      const lista = (await respuesta.json()) as UserListResponse
      expect(lista.id).toBe(id)
      expect(lista.name).toBe('Con amigos')
      expect(lista.items).toEqual([
        {
          ref: AURORA,
          title: 'Aurora Nocturna',
          coverUrl: 'https://fixture.invalid/portada/aurora-nocturna.webp',
          year: 2019,
          kind: 'tv',
          format: 'series',
        },
      ])

      expect((await listas(pedir)).lists[0]?.itemCount).toBe(1)
    })
  })

  test('añadir a una lista que no existe o una obra que no está es 404', async () => {
    await conApp(async ({ pedir }) => {
      await abrirFicha(pedir)
      const id = await crearId(pedir, 'Con amigos')

      expect((await anadir(pedir, 9999)).status).toBe(404)
      expect((await anadir(pedir, id, { providerId: 'fixture', value: 'no-existe' })).status).toBe(
        404,
      )
      expect((await anadir(pedir, id, { providerId: 'fixture' })).status).toBe(400)

      const lista = (await (await pedir(`/api/lists/${id}`)).json()) as UserListResponse
      expect(lista.items).toEqual([])
    })
  })

  test('sacar una obra es 204; sacar lo que no está también; una lista inexistente es 404', async () => {
    await conApp(async ({ pedir }) => {
      await abrirFicha(pedir)
      const id = await crearId(pedir, 'Con amigos')
      await anadir(pedir, id)

      expect((await quitar(pedir, id)).status).toBe(204)
      expect((await quitar(pedir, id)).status).toBe(204)
      expect((await quitar(pedir, 9999)).status).toBe(404)
      expect((await quitar(pedir, id, '')).status).toBe(400)

      const lista = (await (await pedir(`/api/lists/${id}`)).json()) as UserListResponse
      expect(lista.items).toEqual([])
      expect((await listas(pedir)).lists[0]?.itemCount).toBe(0)
    })
  })

  test('con providerId y ref cada lista dice si contiene la obra; con uno solo es 400', async () => {
    await conApp(async ({ pedir }) => {
      await abrirFicha(pedir)
      const con = await crearId(pedir, 'A')
      const sin = await crearId(pedir, 'B')
      await anadir(pedir, con)

      const consulta = `?providerId=${AURORA.providerId}&ref=${AURORA.value}`
      const cuerpo = await listas(pedir, consulta)
      expect(cuerpo.lists).toEqual([
        expect.objectContaining({ id: con, name: 'A', contains: true }),
        expect.objectContaining({ id: sin, name: 'B', contains: false }),
      ])

      // Sin la pregunta, `contains` no existe; con media pregunta, 400.
      for (const lista of (await listas(pedir)).lists) {
        expect(Object.hasOwn(lista, 'contains')).toBe(false)
      }
      expect((await pedir(`/api/lists?providerId=${AURORA.providerId}`)).status).toBe(400)
      expect((await pedir(`/api/lists?ref=${AURORA.value}`)).status).toBe(400)
    })
  })

  test('las listas no tocan favorito, visto ni quiero ver', async () => {
    await conApp(async ({ pedir }) => {
      await abrirFicha(pedir)
      const id = await crearId(pedir, 'Con amigos')
      await anadir(pedir, id)

      const favoritos = (await (await pedir('/api/favorites')).json()) as { favorites: unknown[] }
      const quieroVer = (await (await pedir('/api/plan-to-watch')).json()) as { items: unknown[] }
      const vistos = (await (await pedir('/api/watched-titles')).json()) as { items: unknown[] }
      expect(favoritos.favorites).toEqual([])
      expect(quieroVer.items).toEqual([])
      expect(vistos.items).toEqual([])
    })
  })

  test('una lista con la obra marcada para adultos se vacía con el interruptor apagado', async () => {
    await conApp(async ({ pedir, db }) => {
      await abrirFicha(pedir)
      const id = await crearId(pedir, 'Con amigos')
      await anadir(pedir, id)

      // Se marca la referencia como adulta por la puerta que usa el servidor: su
      // tabla de marcas. La obra sigue en la lista, pero no se enseña.
      db.query('INSERT OR REPLACE INTO adult_ref (provider_id, provider_ref) VALUES (?, ?)').run(
        AURORA.providerId,
        AURORA.value,
      )

      const lista = (await (await pedir(`/api/lists/${id}`)).json()) as UserListResponse
      expect(lista.items).toEqual([])
      // La pertenencia no se ha borrado: solo se filtra al servir.
      expect((await listas(pedir)).lists[0]?.itemCount).toBe(1)
    })
  })

  test('todas las rutas exigen sesión', async () => {
    await conApp(async ({ pedir }) => {
      for (const [ruta, metodo] of [
        ['/api/lists', 'GET'],
        ['/api/lists', 'POST'],
        ['/api/lists/1', 'GET'],
        ['/api/lists/1', 'PATCH'],
        ['/api/lists/1', 'DELETE'],
        ['/api/lists/1/items', 'POST'],
        ['/api/lists/1/items?providerId=fixture&ref=aurora-nocturna', 'DELETE'],
      ] as const) {
        const respuesta = await pedir(ruta, {
          method: metodo,
          // Con origen válido pero sin cookie: lo que falta es la sesión, no el CSRF.
          headers: {
            origin: BASE,
            ...(metodo === 'GET' ? {} : { 'content-type': 'application/json' }),
          },
          ...(metodo === 'POST' || metodo === 'PATCH'
            ? { body: JSON.stringify({ name: 'x', ref: AURORA }) }
            : {}),
        })
        expect(respuesta.status).toBe(401)
      }
    })
  })
})
