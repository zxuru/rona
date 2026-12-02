/**
 * Repositorio de listas de episodios.
 *
 * Una lista de episodios pertenece a un anime, así que la escritura necesita que
 * el anime exista: la clave foránea lo exige y el error que da SQLite al
 * incumplirla no dice cuál falta. Aquí se comprueba antes y se nombra.
 *
 * Un anime **sin episodios** no es un MISS. Una obra anunciada tiene cero
 * episodios y eso es un dato, no la ausencia de un dato: si se devolviera
 * `null`, cada visita volvería a pedir la lista al proveedor para recibir otra
 * vez la lista vacía. El MISS es que no haya fila del anime.
 */

import type { SqlDatabase } from '@rona/core'
import {
  type CacheHit,
  type Episode,
  episodeSchema,
  type ProviderRef,
  StoreError,
} from '@rona/core'
import { cacheHit, TTL_SECONDS } from '../cache-policy'

interface AnimeClockRow {
  readonly id: number
  readonly provider_id: string
  readonly provider_ref: string
  readonly fetched_at: number
  readonly ttl_s: number
  readonly episodes_fetched_at: number | null
  readonly episodes_ttl_s: number | null
}

interface EpisodeRow {
  readonly provider_ref: string
  readonly fetched_at: number
  readonly ttl_s: number
  readonly number: number
  readonly season: number | null
  readonly title: string | null
  readonly duration_s: number | null
  readonly mode: string
}

function parseEpisode(row: EpisodeRow, anime: ProviderRef): Episode {
  const parsed = episodeSchema.safeParse({
    ref: { providerId: anime.providerId, value: row.provider_ref },
    animeRef: anime,
    number: row.number,
    ...(row.season === null ? {} : { season: row.season }),
    ...(row.title === null ? {} : { title: row.title }),
    ...(row.duration_s === null ? {} : { durationS: row.duration_s }),
    mode: row.mode,
  })

  if (!parsed.success) {
    throw new StoreError({
      message: `el episodio ${row.provider_ref} de ${anime.providerId}/${anime.value} no cumple el schema: ${parsed.error.message}`,
      scope: 'catalog-store',
      op: 'readEpisodes',
    })
  }

  return parsed.data
}

/**
 * Reemplaza la lista de episodios de un anime. **No abre transacción**: quien
 * llama decide si esto va solo o junto con la escritura del detalle, que es lo
 * que necesita T23 para no dejar un anime sin sus episodios si algo falla en
 * medio.
 *
 * **Los episodios que siguen en la lista conservan su fila.** Antes se
 * borraban todos y se volvían a insertar, y eso se llevaba por delante el
 * visionado: `watch_event.episode_id` apunta a `episode (id)` con
 * `ON DELETE CASCADE`, así que refrescar la lista —cosa que pasa cada seis horas
 * o al volver a abrir la ficha— borraba el historial y el progreso del título.
 * Ahora se actualizan en su sitio y sólo se borra lo que el proveedor retiró:
 * un episodio que ya no está no puede quedarse, pero uno que sigue no cambia de
 * identidad por el hecho de haberse vuelto a pedir.
 */
export function replaceEpisodes(
  db: SqlDatabase,
  animeId: number,
  episodes: readonly Episode[],
  now: number,
  ttlS: number,
): void {
  const present = new Set(episodes.map((episode) => episode.ref.value))

  // Dos episodios con la misma referencia son un proveedor roto, no una lista:
  // antes los rechazaba la clave única al insertar el segundo. Se dice antes de
  // tocar nada, para que la transacción que llama no deje nada a medias.
  if (present.size !== episodes.length) {
    throw new StoreError({
      message: `la lista de episodios del anime ${animeId} repite una referencia`,
      scope: 'catalog-store',
      op: 'replaceEpisodes',
    })
  }

  const existing = db
    .query<{ id: number; provider_ref: string }, [number]>(
      'SELECT id, provider_ref FROM episode WHERE anime_id = ?',
    )
    .all(animeId)

  const removed = existing.filter((row) => !present.has(row.provider_ref)).map((row) => row.id)

  if (removed.length > 0) {
    db.query(`DELETE FROM episode WHERE id IN (${removed.map(() => '?').join(', ')})`).run(
      ...removed,
    )
  }

  upsertEpisodes(db, animeId, episodes, now, ttlS)
}

/**
 * Añade o actualiza episodios **sin borrar los de otras páginas**.
 *
 * Una fuente que pagina sus episodios guarda cada página en `episode_page`, pero
 * el visionado y el historial necesitan la fila del episodio. Sin este alta,
 * abrir un episodio de una fuente paginada contestaba «el episodio no está» y no
 * se guardaba ni la posición ni el historial. Se actualiza por referencia y no
 * se toca el resto.
 */
export function upsertEpisodes(
  db: SqlDatabase,
  animeId: number,
  episodes: readonly Episode[],
  now: number,
  ttlS: number,
): void {
  const insert = db.query(
    `INSERT INTO episode (anime_id, provider_ref, number, season, title, duration_s, mode, fetched_at, ttl_s)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (anime_id, provider_ref) DO UPDATE SET
       number     = excluded.number,
       season     = excluded.season,
       title      = excluded.title,
       duration_s = excluded.duration_s,
       mode       = excluded.mode,
       fetched_at = excluded.fetched_at,
       ttl_s      = excluded.ttl_s`,
  )

  for (const episode of episodes) {
    insert.run(
      animeId,
      episode.ref.value,
      episode.number,
      episode.season ?? null,
      episode.title ?? null,
      episode.durationS ?? null,
      episode.mode,
      now,
      ttlS,
    )
  }
}

/**
 * Identificador interno de un episodio, a partir de su referencia.
 *
 * Hace falta un `JOIN` con el anime porque la tabla de episodios no guarda el
 * proveedor: lo hereda del anime al que pertenece, y una referencia de episodio
 * sólo es única dentro de su proveedor.
 */
export function episodeIdOf(db: SqlDatabase, ref: ProviderRef): number | undefined {
  return db
    .query<{ id: number }, [string, string]>(
      `SELECT episode.id AS id
         FROM episode
         JOIN anime ON anime.id = episode.anime_id
        WHERE anime.provider_id = ? AND episode.provider_ref = ?`,
    )
    .get(ref.providerId, ref.value)?.id
}

/**
 * Anota que la lista de episodios se pidió, con su reloj y su TTL.
 *
 * Va aparte de `replaceEpisodes` porque la lista vacía es un caso legítimo: sin
 * la marca, cero filas es indistinguible de «nunca se pidió», y un título
 * anunciado se pediría en cada visita o —peor— se serviría vacío para siempre.
 */
export function markEpisodesFetched(
  db: SqlDatabase,
  animeId: number,
  now: number,
  ttlS: number,
): void {
  db.query('UPDATE anime SET episodes_fetched_at = ?, episodes_ttl_s = ? WHERE id = ?').run(
    now,
    ttlS,
    animeId,
  )
}

/** Identificador interno de un anime, o `undefined` si no está. */
export function animeIdOf(db: SqlDatabase, ref: ProviderRef): number | undefined {
  return db
    .query<{ id: number }, [string, string]>(
      'SELECT id FROM anime WHERE provider_id = ? AND provider_ref = ?',
    )
    .get(ref.providerId, ref.value)?.id
}

export function createEpisodesRepository(db: SqlDatabase, ttlS: number = TTL_SECONDS.episodes) {
  const animeSelect = db.query<AnimeClockRow, [string, string]>(
    `SELECT id, provider_id, provider_ref, fetched_at, ttl_s, episodes_fetched_at, episodes_ttl_s
       FROM anime WHERE provider_id = ? AND provider_ref = ?`,
  )

  // Con temporadas, el orden es el de la fuente: temporada y después número. Los
  // episodios sin temporada van al final para no intercalarse con una que sí se
  // declaró. Sin ninguna temporada, esto ordena por número, como siempre.
  const episodesSelect = db.query<EpisodeRow, [number]>(
    `SELECT provider_ref, number, season, title, duration_s, mode, fetched_at, ttl_s
       FROM episode WHERE anime_id = ?
      ORDER BY season IS NULL, season, number`,
  )

  return {
    read(ref: ProviderRef, now: number = Date.now()): CacheHit<readonly Episode[]> | null {
      const anime = animeSelect.get(ref.providerId, ref.value)
      if (anime === null) return null

      // La marca es lo que distingue «la lista se pidió y estaba vacía» de
      // «nunca se pidió». Sin ella, un título con cero episodios parecería
      // cacheado en cuanto existiera su fila de detalle.
      if (anime.episodes_fetched_at === null) return null

      const animeRef: ProviderRef = { providerId: anime.provider_id, value: anime.provider_ref }
      const episodes = episodesSelect.all(anime.id).map((row) => parseEpisode(row, animeRef))

      return cacheHit(episodes, anime.episodes_fetched_at, anime.episodes_ttl_s ?? ttlS, now)
    },

    write(ref: ProviderRef, episodes: readonly Episode[], now: number = Date.now()): void {
      const anime = animeSelect.get(ref.providerId, ref.value)
      if (anime === null) {
        throw new StoreError({
          message: `no se pueden guardar episodios de un anime que no está: ${ref.providerId}/${ref.value}`,
          scope: 'catalog-store',
          op: 'writeEpisodes',
        })
      }

      db.transaction(() => {
        replaceEpisodes(db, anime.id, episodes, now, ttlS)

        // La marca de «pedida» se escribe en la misma transacción que la lista:
        // si se escribieran por separado, una lista vacía sin marca se volvería
        // a pedir para siempre y una marca sin lista serviría una vacía falsa.
        markEpisodesFetched(db, anime.id, now, ttlS)
      })()
    },
  }
}

export type EpisodesStore = ReturnType<typeof createEpisodesRepository>
