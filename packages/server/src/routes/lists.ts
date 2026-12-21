/**
 * Las listas personalizadas: `/api/lists` y sus obras.
 *
 * Mismo contrato que las otras marcas del usuario -favorito, visto y «quiero
 * ver»- con lo que añade tener nombre y ser varias:
 *
 * - `GET /api/lists` → `{ lists: [{ id, name, itemCount, updatedAt }] }`. Con
 *   `?providerId=..&ref=..` cada lista lleva además `contains` (los interruptores
 *   de la ficha). Si llega solo uno de los dos parámetros es un 400: media
 *   pregunta no tiene respuesta.
 * - `POST /api/lists { name }` → 201 con el resumen; 400 si el nombre no valida
 *   (recortado, 1 a 60 caracteres), 409 si ya hay una lista con ese nombre sin
 *   distinguir mayúsculas.
 * - `PATCH /api/lists/:id { name }` → 200 con el resumen; 404 si no existe; 409
 *   si el nombre choca con otra.
 * - `DELETE /api/lists/:id` → 204; 404 si no existe.
 * - `GET /api/lists/:id` → `{ id, name, items: AnimeSummary[] }`, con las obras
 *   filtradas por contenido adulto como «quiero ver».
 * - `POST /api/lists/:id/items { ref }` → 204 idempotente; 404 si la lista o la
 *   obra no existen.
 * - `DELETE /api/lists/:id/items?providerId=..&ref=..` → 204 idempotente; 404
 *   solo si la lista no existe.
 */

import {
  ListItemAnimeNotFoundError,
  ListNameConflictError,
  ListNotFoundError,
  type UserListDetails,
  type UserListSummary,
} from '@rona/catalog-store'
import {
  errorResponseSchema,
  type ProviderRef,
  providerRefSchema,
  userListAddItemRequestSchema,
  userListRequestSchema,
  userListResponseSchema,
  userListSummarySchema,
  userListsResponseSchema,
} from '@rona/core'
import type { Context, Hono } from 'hono'
import { sinMarcadas } from '../adultos'
import type { ServerContainer } from '../container'
import { adultContentOf } from './settings'

export interface ListsRouteOptions {
  readonly container: ServerContainer
}

/** El resumen que viaja por HTTP: la fecha como ISO, no como `Date`. */
function resumen(lista: UserListSummary): Record<string, unknown> {
  return {
    id: lista.id,
    name: lista.name,
    itemCount: lista.itemCount,
    updatedAt: lista.updatedAt.toISOString(),
    ...(lista.contains === undefined ? {} : { contains: lista.contains }),
  }
}

/** La lista con sus obras, filtradas por el interruptor de adultos. */
async function listaConItems(
  container: ServerContainer,
  lista: UserListDetails,
): Promise<Record<string, unknown>> {
  const conAdultos = await adultContentOf(container.store)
  const items = await sinMarcadas(container.store, lista.items, conAdultos, (item) => item.ref)

  return { id: lista.id, name: lista.name, items }
}

/** El id de la ruta, o `undefined` si no es un entero positivo. */
function idDeRuta(raw: string): number | undefined {
  if (!/^[1-9]\d*$/.test(raw)) return undefined
  const id = Number(raw)
  return Number.isSafeInteger(id) ? id : undefined
}

/** El error como respuesta HTTP; lo que no es de listas se deja subir. */
function respuestaDeError(c: Context, cause: unknown): Response {
  const mensaje = cause instanceof Error ? cause.message : String(cause)

  if (cause instanceof ListNameConflictError) {
    return c.json(errorResponseSchema.parse({ error: mensaje }), 409)
  }
  if (cause instanceof ListNotFoundError || cause instanceof ListItemAnimeNotFoundError) {
    return c.json(errorResponseSchema.parse({ error: mensaje }), 404)
  }

  throw cause
}

/** Lee un cuerpo JSON de lista; `undefined` si no es JSON válido. */
async function cuerpoJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    return undefined
  }
}

export function registerListsRoutes(app: Hono, options: ListsRouteOptions): void {
  const store = options.container.store

  app.get('/api/lists', async (c) => {
    const providerId = c.req.query('providerId')
    const ref = c.req.query('ref')

    // O los dos parámetros o ninguno: uno solo es una pregunta a medias.
    if ((providerId === undefined) !== (ref === undefined)) {
      return c.json(
        errorResponseSchema.parse({
          error: 'para preguntar por una obra hacen falta providerId y ref',
        }),
        400,
      )
    }

    let objetivo: ProviderRef | undefined
    if (providerId !== undefined && ref !== undefined) {
      const parsed = providerRefSchema.safeParse({ providerId, value: ref })
      if (!parsed.success) {
        return c.json(
          errorResponseSchema.parse({ error: `petición inválida: ${parsed.error.message}` }),
          400,
        )
      }
      objetivo = parsed.data
    }

    const listas = await store.listUserLists(objetivo)
    return c.json(userListsResponseSchema.parse({ lists: listas.map(resumen) }))
  })

  app.post('/api/lists', async (c) => {
    const crudo = await cuerpoJson(c)
    if (crudo === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'el cuerpo no es JSON válido' }), 400)
    }

    const parsed = userListRequestSchema.safeParse(crudo)
    if (!parsed.success) {
      return c.json(
        errorResponseSchema.parse({ error: `petición inválida: ${parsed.error.message}` }),
        400,
      )
    }

    try {
      const creada = await store.createUserList(parsed.data.name)
      return c.json(userListSummarySchema.parse(resumen(creada)), 201)
    } catch (cause) {
      return respuestaDeError(c, cause)
    }
  })

  app.patch('/api/lists/:id', async (c) => {
    const id = idDeRuta(c.req.param('id'))
    if (id === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'no existe la lista' }), 404)
    }

    const crudo = await cuerpoJson(c)
    if (crudo === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'el cuerpo no es JSON válido' }), 400)
    }

    const parsed = userListRequestSchema.safeParse(crudo)
    if (!parsed.success) {
      return c.json(
        errorResponseSchema.parse({ error: `petición inválida: ${parsed.error.message}` }),
        400,
      )
    }

    try {
      const renombrada = await store.renameUserList(id, parsed.data.name)
      if (renombrada === undefined) {
        return c.json(errorResponseSchema.parse({ error: `no existe la lista ${id}` }), 404)
      }

      return c.json(userListSummarySchema.parse(resumen(renombrada)))
    } catch (cause) {
      return respuestaDeError(c, cause)
    }
  })

  app.delete('/api/lists/:id', async (c) => {
    const id = idDeRuta(c.req.param('id'))
    if (id === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'no existe la lista' }), 404)
    }

    const borrada = await store.deleteUserList(id)
    if (!borrada) {
      return c.json(errorResponseSchema.parse({ error: `no existe la lista ${id}` }), 404)
    }

    return c.body(null, 204)
  })

  app.get('/api/lists/:id', async (c) => {
    const id = idDeRuta(c.req.param('id'))
    if (id === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'no existe la lista' }), 404)
    }

    const lista = await store.getUserList(id)
    if (lista === undefined) {
      return c.json(errorResponseSchema.parse({ error: `no existe la lista ${id}` }), 404)
    }

    return c.json(userListResponseSchema.parse(await listaConItems(options.container, lista)))
  })

  app.post('/api/lists/:id/items', async (c) => {
    const id = idDeRuta(c.req.param('id'))
    if (id === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'no existe la lista' }), 404)
    }

    const crudo = await cuerpoJson(c)
    if (crudo === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'el cuerpo no es JSON válido' }), 400)
    }

    const parsed = userListAddItemRequestSchema.safeParse(crudo)
    if (!parsed.success) {
      return c.json(
        errorResponseSchema.parse({ error: `petición inválida: ${parsed.error.message}` }),
        400,
      )
    }

    try {
      await store.setUserListItem(id, parsed.data.ref, true)
    } catch (cause) {
      return respuestaDeError(c, cause)
    }

    return c.body(null, 204)
  })

  app.delete('/api/lists/:id/items', async (c) => {
    const id = idDeRuta(c.req.param('id'))
    if (id === undefined) {
      return c.json(errorResponseSchema.parse({ error: 'no existe la lista' }), 404)
    }

    const providerId = c.req.query('providerId')
    const ref = c.req.query('ref')
    const parsed = providerRefSchema.safeParse({ providerId, value: ref })
    if (!parsed.success) {
      return c.json(
        errorResponseSchema.parse({
          error: 'para quitar una obra de una lista hacen falta providerId y ref',
        }),
        400,
      )
    }

    try {
      await store.setUserListItem(id, parsed.data, false)
    } catch (cause) {
      return respuestaDeError(c, cause)
    }

    return c.body(null, 204)
  })
}
