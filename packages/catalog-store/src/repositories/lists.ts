/**
 * Las listas personalizadas del usuario.
 *
 * Son listas con nombre libre -«Pendientes con amigos», «Para un maratón»- y
 * viven aparte de favorito, visto y «quiero ver»: meter una obra en una lista no
 * escribe en ninguna de esas tres marcas ni al contrario.
 *
 * Las reglas que comparten con las otras marcas:
 * - La pertenencia es idempotente: `user_list_item` tiene la pareja lista + obra
 *   como clave primaria y se escribe con `ON CONFLICT DO NOTHING`.
 * - Una obra que no está en la base lanza `ListItemAnimeNotFoundError`, que la
 *   ruta contesta como 404. Las listas solo contienen títulos que el catálogo
 *   local ya conoce.
 * - El nombre se guarda recortado y con los espacios colapsados; la comparación
 *   para impedir duplicados usa `name_key` (minúsculas, NFC), así que «Waifus» y
 *   «waifus» son la misma lista y la segunda da `ListNameConflictError`.
 */

import type { SqlDatabase } from '@rona/core'
import { type AnimeSummary, type ProviderRef, StoreError } from '@rona/core'
import { clasificacionDe } from './clasificacion'
import { animeIdOf } from './episodes'

/** El nombre de una lista, ya normalizado para comparar. */
export interface ListName {
  /** El nombre que se pinta: recortado y con los espacios colapsados. */
  readonly name: string
  /** La clave única: el nombre en minúsculas y NFC. */
  readonly key: string
}

/** Recorta y colapsa los espacios del nombre, y calcula su clave de unicidad. */
export function normalizeListName(raw: string): ListName {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name === '') {
    throw new StoreError({
      message: 'el nombre de la lista no puede estar vacío',
      scope: 'catalog-store',
      op: 'userList',
    })
  }

  return { name, key: name.normalize('NFC').toLocaleLowerCase('es') }
}

/** Ya existe otra lista con ese nombre, sin distinguir mayúsculas. */
export class ListNameConflictError extends StoreError {
  constructor(name: string) {
    super({
      message: `ya existe una lista llamada «${name}»`,
      scope: 'catalog-store',
      op: 'userList',
    })
    this.name = 'ListNameConflictError'
  }
}

/** La lista no existe. */
export class ListNotFoundError extends StoreError {
  constructor(id: number) {
    super({ message: `no existe la lista ${id}`, scope: 'catalog-store', op: 'userList' })
    this.name = 'ListNotFoundError'
  }
}

/** La obra que se quiere meter en la lista no está en el catálogo local. */
export class ListItemAnimeNotFoundError extends StoreError {
  constructor(ref: ProviderRef) {
    super({
      message: `no se puede añadir a una lista una obra que no está: ${ref.value}`,
      scope: 'catalog-store',
      op: 'userList',
    })
    this.name = 'ListItemAnimeNotFoundError'
  }
}

/** Una lista tal y como la lee el lateral y la ficha. */
export interface UserListSummary {
  readonly id: number
  readonly name: string
  readonly itemCount: number
  readonly updatedAt: Date
  /** Solo cuando la lectura preguntó por una obra concreta. */
  readonly contains?: boolean
}

/** Una lista con sus obras. */
export interface UserListDetails {
  readonly id: number
  readonly name: string
  readonly items: readonly AnimeSummary[]
}

interface ListRow {
  readonly id: number
  readonly name: string
  readonly item_count: number
  readonly updated_at: number
  readonly contained?: number
}

interface ListItemRow {
  readonly provider_id: string
  readonly provider_ref: string
  readonly title: string
  readonly cover_url: string | null
  readonly year: number | null
  readonly raw_json: string | null
}

function summaryOf(row: ListRow, withContains: boolean): UserListSummary {
  return {
    id: row.id,
    name: row.name,
    itemCount: Number(row.item_count),
    updatedAt: new Date(row.updated_at),
    ...(withContains ? { contains: Number(row.contained ?? 0) === 1 } : {}),
  }
}

function esConflictoDeNombre(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false
  return /UNIQUE constraint failed: user_list\.name_key/i.test(cause.message)
}

export function createUserListsRepository(db: SqlDatabase) {
  const leerResumen = (id: number): UserListSummary | undefined => {
    const row = db
      .query<ListRow, [number]>(
        `SELECT l.id AS id, l.name AS name, l.updated_at AS updated_at,
                (SELECT COUNT(*) FROM user_list_item i WHERE i.list_id = l.id) AS item_count
           FROM user_list l
          WHERE l.id = ?`,
      )
      .get(id)

    return row === undefined || row === null ? undefined : summaryOf(row, false)
  }

  return {
    /** Crea una lista vacía. Lanza `ListNameConflictError` si el nombre ya existe. */
    createUserList(rawName: string): UserListSummary {
      const { name, key } = normalizeListName(rawName)
      const ahora = Date.now()

      try {
        const resultado = db
          .query(
            `INSERT INTO user_list (name, name_key, created_at, updated_at)
             VALUES (?, ?, ?, ?)`,
          )
          .run(name, key, ahora, ahora)

        return {
          id: Number(resultado.lastInsertRowid),
          name,
          itemCount: 0,
          updatedAt: new Date(ahora),
        }
      } catch (cause) {
        if (esConflictoDeNombre(cause)) throw new ListNameConflictError(name)
        throw cause
      }
    },

    /** Renombra una lista. `undefined` si no existe; `ListNameConflictError` si el nombre choca. */
    renameUserList(id: number, rawName: string): UserListSummary | undefined {
      if (leerResumen(id) === undefined) return undefined

      const { name, key } = normalizeListName(rawName)
      const ahora = Date.now()

      try {
        db.query('UPDATE user_list SET name = ?, name_key = ?, updated_at = ? WHERE id = ?').run(
          name,
          key,
          ahora,
          id,
        )
      } catch (cause) {
        if (esConflictoDeNombre(cause)) throw new ListNameConflictError(name)
        throw cause
      }

      return leerResumen(id)
    },

    /** Borra una lista y sus pertenencias. `false` si no existía. */
    deleteUserList(id: number): boolean {
      const resultado = db.query('DELETE FROM user_list WHERE id = ?').run(id)
      return Number(resultado.changes) > 0
    },

    /**
     * Todas las listas, por nombre.
     *
     * Con `ref`, cada resumen lleva `contains`. Sin ella, el campo no existe: el
     * schema del contrato es estricto y `contains: false` significaría «la miré y
     * no está», que es distinto de «no pregunté».
     */
    listUserLists(ref?: ProviderRef): readonly UserListSummary[] {
      if (ref === undefined) {
        const rows = db
          .query<ListRow, []>(
            `SELECT l.id AS id, l.name AS name, l.updated_at AS updated_at,
                    (SELECT COUNT(*) FROM user_list_item i WHERE i.list_id = l.id) AS item_count
               FROM user_list l
              ORDER BY l.name COLLATE NOCASE, l.id`,
          )
          .all()

        return rows.map((row) => summaryOf(row, false))
      }

      const rows = db
        .query<ListRow, [string, string]>(
          `SELECT l.id AS id, l.name AS name, l.updated_at AS updated_at,
                  (SELECT COUNT(*) FROM user_list_item i WHERE i.list_id = l.id) AS item_count,
                  EXISTS (
                    SELECT 1 FROM user_list_item i
                      JOIN anime a ON a.id = i.anime_id
                     WHERE i.list_id = l.id AND a.provider_id = ? AND a.provider_ref = ?
                  ) AS contained
             FROM user_list l
            ORDER BY l.name COLLATE NOCASE, l.id`,
        )
        .all(ref.providerId, ref.value)

      return rows.map((row) => summaryOf(row, true))
    },

    /** Una lista con sus obras, de la añadida más recientemente a la más antigua. */
    getUserList(id: number): UserListDetails | undefined {
      const lista = db
        .query<{ id: number; name: string }, [number]>(
          'SELECT id, name FROM user_list WHERE id = ?',
        )
        .get(id)
      if (lista === undefined || lista === null) return undefined

      const rows = db
        .query<ListItemRow, [number]>(
          `SELECT a.provider_id AS provider_id, a.provider_ref AS provider_ref, a.title AS title,
                  a.cover_url AS cover_url, a.year AS year, a.raw_json AS raw_json
             FROM user_list_item i
             JOIN anime a ON a.id = i.anime_id
            WHERE i.list_id = ?
            ORDER BY i.added_at DESC, i.rowid DESC`,
        )
        .all(id)

      return {
        id: lista.id,
        name: lista.name,
        items: rows.map((row) => ({
          ref: { providerId: row.provider_id, value: row.provider_ref },
          title: row.title,
          ...(row.cover_url === null ? {} : { coverUrl: row.cover_url }),
          ...(row.year === null ? {} : { year: row.year }),
          ...clasificacionDe(row.raw_json),
        })),
      }
    },

    /**
     * Mete o saca una obra de una lista. Idempotente en los dos sentidos.
     *
     * Sacarla de una lista que existe nunca falla aunque la obra no esté en ella
     * (ni en el catálogo): el resultado pedido -«que no esté»- ya se cumple.
     * Meterla sí exige que la lista y la obra existan.
     */
    setUserListItem(listId: number, ref: ProviderRef, value: boolean): void {
      const existe = db
        .query<{ id: number }, [number]>('SELECT id FROM user_list WHERE id = ?')
        .get(listId)
      if (existe === undefined || existe === null) throw new ListNotFoundError(listId)

      const animeId = animeIdOf(db, ref)
      if (!value) {
        if (animeId === undefined) return
        db.query('DELETE FROM user_list_item WHERE list_id = ? AND anime_id = ?').run(
          listId,
          animeId,
        )
        return
      }

      if (animeId === undefined) throw new ListItemAnimeNotFoundError(ref)

      const resultado = db
        .query(
          `INSERT INTO user_list_item (list_id, anime_id, added_at) VALUES (?, ?, ?)
           ON CONFLICT (list_id, anime_id) DO NOTHING`,
        )
        .run(listId, animeId, Date.now())

      if (Number(resultado.changes) > 0) {
        db.query('UPDATE user_list SET updated_at = ? WHERE id = ?').run(Date.now(), listId)
      }
    },
  }
}

export type UserListsStore = ReturnType<typeof createUserListsRepository>
