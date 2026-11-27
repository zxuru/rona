/**
 * Las tres cachés de AniList.
 *
 * Cada una guarda lo que caduca a su ritmo, y las tres comparten una regla: **son
 * para no repetir una consulta, no para tener el catálogo de AniList en disco**.
 * Sus términos de uso prohíben usarla «como servicio de respaldo o de
 * almacenamiento», y una caché sin TTL de lo que un tercero publica es
 * exactamente eso. Por eso cada escritura lleva su `ttl_s` y nada se guarda que
 * nadie haya pedido antes.
 *
 * `readList` pide el **schema** del contenido, como `getSetting`: la tabla guarda
 * el JSON de listas con dos formas —obras del top y capítulos de la parrilla— y el
 * repositorio no puede saber cuál le toca. Validar en quien lee es lo que hace
 * que una fila de otra forma sea un error visible y no un dato que se cuela.
 */

import type { SqlDatabase } from '@rona/core'
import {
  type AniListEntry,
  type AniListImageKind,
  anilistEntrySchema,
  type CacheHit,
  StoreError,
} from '@rona/core'
import type { z } from 'zod'
import { cacheHit, TTL_SECONDS } from '../cache-policy'

interface MediaRow {
  readonly title_key: string
  readonly media_json: string | null
  readonly fetched_at: number
  readonly ttl_s: number
}

interface ListRow {
  readonly query_key: string
  readonly payload_json: string
  readonly fetched_at: number
  readonly ttl_s: number
}

interface ImageRow {
  readonly url: string
}

interface MalRow {
  readonly mal_id: number | null
}

export interface AniListRepository {
  /** El emparejamiento guardado. `value: null` es «se buscó y no hay». */
  readMedia(titleKey: string, now?: number): CacheHit<AniListEntry | null> | null
  /**
   * Guarda el emparejamiento **con sus direcciones de imagen** y con los dos ids.
   *
   * Las tres cosas van juntas porque la ficha pide la imagen por el id de esta
   * fila: guardar la obra y no sus direcciones deja la portada y el banner en un
   * 404 que el navegador pinta como una imagen rota. `null` —«se buscó y no
   * hay»— no tiene imágenes ni ids que guardar.
   *
   * `anilist_id` y `mal_id` se escriben en la misma sentencia para que la vuelta
   * de AniList a MAL exista en cuanto el emparejamiento se guarda: la ruta de los
   * saltos no puede esperar a que alguien vuelva a leer el JSON.
   */
  writeMedia(titleKey: string, media: AniListEntry | null, now?: number): void
  /**
   * El id de MyAnimeList de una obra, por su id de AniList.
   *
   * Es la vuelta que la ruta de los saltos necesita: recibe un id de AniList —el
   * único que conoce el reproductor— y AniSkip se pide por el de MAL. `undefined`
   * significa «no hay con qué»: ni fila para ese id, ni `mal_id` en ella —AniList
   * dice que la obra no tiene ficha de MAL—. Los dos casos se tratan igual porque
   * ninguno tiene saltos que pedir; lo que hay que distinguir es «no hay» de «hay»,
   * y eso lo dice el número.
   */
  readMalId(anilistId: number): number | undefined
  readList<T>(key: string, schema: z.ZodType<T>, now?: number): CacheHit<readonly T[]> | null
  writeList<T>(key: string, items: readonly T[], ttlS: number, now?: number): void
  readImage(mediaId: number, kind: AniListImageKind): string | undefined
  /**
   * Guarda las direcciones de imagen de una obra.
   *
   * Las listas también traen obras —y sus portadas—, así que esto se llama al
   * cachear un emparejamiento **y** al cachear una lista: la ruta de la imagen
   * tiene que poder resolver un id que la vitrina está enseñando, sin salir a la
   * red y sin que nadie haya abierto su ficha.
   */
  writeImages(media: AniListEntry): void
}

export function createAniListRepository(db: SqlDatabase): AniListRepository {
  const selectMedia = db.query<MediaRow, [string]>(
    'SELECT title_key, media_json, fetched_at, ttl_s FROM anilist_media WHERE title_key = ?',
  )
  const upsertMedia = db.query(
    `INSERT INTO anilist_media (title_key, media_json, anilist_id, mal_id, fetched_at, ttl_s)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (title_key) DO UPDATE SET
       media_json = excluded.media_json,
       anilist_id = excluded.anilist_id,
       mal_id     = excluded.mal_id,
       fetched_at = excluded.fetched_at,
       ttl_s      = excluded.ttl_s`,
  )
  const selectMalId = db.query<MalRow, [number]>(
    'SELECT mal_id FROM anilist_media WHERE anilist_id = ?',
  )
  const selectList = db.query<ListRow, [string]>(
    'SELECT query_key, payload_json, fetched_at, ttl_s FROM anilist_list_cache WHERE query_key = ?',
  )
  const upsertList = db.query(
    `INSERT INTO anilist_list_cache (query_key, payload_json, fetched_at, ttl_s)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (query_key) DO UPDATE SET
       payload_json = excluded.payload_json,
       fetched_at   = excluded.fetched_at,
       ttl_s        = excluded.ttl_s`,
  )
  const selectImage = db.query<ImageRow, [number, string]>(
    'SELECT url FROM anilist_image WHERE media_id = ? AND kind = ?',
  )
  const upsertImage = db.query(
    `INSERT INTO anilist_image (media_id, kind, url)
     VALUES (?, ?, ?)
     ON CONFLICT (media_id, kind) DO UPDATE SET url = excluded.url`,
  )

  /**
   * Las direcciones de imagen de una obra, por su id.
   *
   * El banner es opcional —hay obras sin él— y el `undefined` no escribe fila:
   * una fila con la cadena «undefined» sería una dirección que la ruta intentaría
   * resolver y no resolvería.
   */
  function guardarImagenes(media: AniListEntry): void {
    upsertImage.run(media.id, 'cover', media.coverUrl)
    if (media.bannerUrl !== undefined) upsertImage.run(media.id, 'banner', media.bannerUrl)
  }

  return {
    readMedia(titleKey, now = Date.now()) {
      const fila = selectMedia.get(titleKey)
      if (fila === null) return null

      if (fila.media_json === null) {
        return cacheHit<AniListEntry | null>(null, fila.fetched_at, fila.ttl_s, now)
      }

      const crudo: unknown = JSON.parse(fila.media_json)
      const media = anilistEntrySchema.safeParse(crudo)

      if (!media.success) {
        throw new StoreError({
          message: 'el emparejamiento de AniList tiene una forma que no se entiende',
          context: { titleKey },
          op: 'readAniListMedia',
        })
      }

      return cacheHit<AniListEntry | null>(media.data, fila.fetched_at, fila.ttl_s, now)
    },

    writeMedia(titleKey, media, now = Date.now()) {
      const ttlS = media === null ? TTL_SECONDS.anilistMiss : TTL_SECONDS.anilistMedia

      // Los ids se escriben siempre, con `null` cuando no hay obra: una fila que
      // pasa a «se buscó y no hay» no puede conservar el id del emparejamiento
      // anterior, o la ruta de los saltos seguiría dando los intervalos de una
      // obra que ya no es la de este título.
      upsertMedia.run(
        titleKey,
        media === null ? null : JSON.stringify(media),
        media === null ? null : media.id,
        media === null ? null : (media.malId ?? null),
        now,
        ttlS,
      )

      // El emparejamiento y sus imágenes, en la misma escritura: quien sirve la
      // ficha resuelve el banner contra `anilist_image` por el id de esta fila, y
      // guardar sólo una de las dos mitades dejaba la ficha sin imagen.
      if (media !== null) guardarImagenes(media)
    },

    readMalId(anilistId) {
      // Sin fila y con `mal_id` nulo dan lo mismo a quien pregunta —no hay saltos
      // que pedir—, así que la lectura no los separa: `undefined` es «no hay con
      // qué», y el número es la clave con la que se le pregunta a AniSkip.
      const fila = selectMalId.get(anilistId)

      return fila === null || fila.mal_id === null ? undefined : fila.mal_id
    },

    readList<T>(key: string, schema: z.ZodType<T>, now = Date.now()) {
      const fila = selectList.get(key)
      if (fila === null) return null

      const crudo: unknown = JSON.parse(fila.payload_json)
      const items = schema.array().safeParse(crudo)

      if (!items.success) {
        throw new StoreError({
          message: 'una lista cacheada de AniList tiene una forma que no se entiende',
          context: { key },
          op: 'readAniListList',
        })
      }

      return cacheHit<readonly T[]>(items.data, fila.fetched_at, fila.ttl_s, now)
    },

    writeList<T>(key: string, items: readonly T[], ttlS: number, now = Date.now()) {
      upsertList.run(key, JSON.stringify(items), now, ttlS)
    },

    readImage(mediaId, kind) {
      return selectImage.get(mediaId, kind)?.url
    },

    writeImages(media) {
      guardarImagenes(media)
    },
  }
}
