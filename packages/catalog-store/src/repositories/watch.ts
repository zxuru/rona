/**
 * Historial de visionado y progreso.
 *
 * `recordWatch` abre una fila y `updateWatchPosition` la mueve. Son dos
 * operaciones distintas a propósito: el reproductor informa cada quince segundos,
 * y con un `insert` por informe el historial tendría cuatro filas por minuto del
 * mismo episodio. Aquí se escribe una vez al empezar y se actualiza después, que
 * es lo que hace que «seguir viendo» muestre un episodio y no catorce.
 *
 * La lista se lee en **una consulta** con `JOIN`, no una por fila: el spec lo
 * prohíbe expresamente, y es el error clásico de esta pantalla —veinte filas,
 * veinte consultas, y una home que tarda un segundo con una base diminuta—.
 */

import type { SqlDatabase } from '@rona/core'
import {
  isFinished,
  modeSchema,
  type ProviderRef,
  StoreError,
  type WatchEventInput,
  type WatchRecord,
} from '@rona/core'
import { clasificacionDe } from './clasificacion'
import { animeIdOf, episodeIdOf } from './episodes'

interface WatchRow {
  readonly id: number
  readonly provider_id: string
  readonly mode: string
  readonly position_s: number
  readonly duration_s: number
  readonly started_at: number
  readonly finished: number
  readonly episode_number: number
  readonly episode_provider_ref: string
  readonly episode_season: number | null
  readonly anime_provider: string
  readonly anime_ref: string
  readonly title: string
  readonly cover_url: string | null
  readonly year: number | null
  readonly raw_json: string | null
}

function toRecord(row: WatchRow): WatchRecord {
  const mode = modeSchema.safeParse(row.mode)
  if (!mode.success) {
    throw new StoreError({
      message: `el visionado ${row.id} tiene un modo que no existe: ${row.mode}`,
      scope: 'catalog-store',
      op: 'listRecentlyWatched',
    })
  }

  return {
    id: row.id,
    anime: {
      ref: { providerId: row.anime_provider, value: row.anime_ref },
      title: row.title,
      ...(row.cover_url === null ? {} : { coverUrl: row.cover_url }),
      ...(row.year === null ? {} : { year: row.year }),
      // El formato viaja con la fila: «continuar viendo» lo necesita para
      // respetar el filtro de formato de la pantalla.
      ...clasificacionDe(row.raw_json),
    },
    providerId: row.provider_id,
    episodeRef: { providerId: row.provider_id, value: row.episode_provider_ref },
    episodeNumber: row.episode_number,
    ...(row.episode_season === null ? {} : { season: row.episode_season }),
    mode: mode.data,
    positionS: row.position_s,
    durationS: row.duration_s,
    startedAt: new Date(row.started_at),
    finished: row.finished === 1,
  }
}

/**
 * La proyección de un visionado con los datos del anime.
 *
 * Va en una constante porque la leen **dos** consultas —la de «continuar viendo»
 * y la del historial— y tienen que devolver exactamente la misma forma: con dos
 * copias, añadir una columna a una sola daría dos `WatchRecord` distintos según
 * por dónde se llegue, y el que se dejara atrás saldría con un campo en `undefined`
 * sin que nada avisara.
 *
 * El `JOIN` es lo que evita el N+1 que el spec prohíbe: veinte filas son una
 * consulta, no veinte.
 */
const WATCH_SELECT = `SELECT w.id AS id, w.provider_id AS provider_id, w.mode AS mode,
                             w.position_s AS position_s, w.duration_s AS duration_s,
                             w.started_at AS started_at, w.finished AS finished,
                             e.number AS episode_number,
                             e.provider_ref AS episode_provider_ref,
                             e.season AS episode_season,
                             a.provider_id AS anime_provider, a.provider_ref AS anime_ref,
                             a.title AS title, a.cover_url AS cover_url, a.year AS year,
                             a.raw_json AS raw_json
                        FROM watch_event w
                        JOIN episode e ON e.id = w.episode_id
                        JOIN anime a ON a.id = w.anime_id`

export function createWatchRepository(db: SqlDatabase) {
  const episodeLookup = (ref: ProviderRef): number | undefined => episodeIdOf(db, ref)

  return {
    /**
     * Abre una fila de visionado y devuelve su identificador.
     *
     * El contrato dice `Promise<void>`, pero el identificador es necesario: la
     * ruta que registra el inicio de la reproducción tiene que devolverlo para
     * que el reproductor pueda actualizar la posición después. Devolverlo es
     * aditivo; quien no lo mire, no lo ve.
     */
    recordWatch(event: WatchEventInput): number {
      const animeId = animeIdOf(db, event.animeRef)
      if (animeId === undefined) {
        throw new StoreError({
          message: `no se puede registrar un visionado de un anime que no está: ${event.animeRef.value}`,
          scope: 'catalog-store',
          op: 'recordWatch',
        })
      }

      const episodeId = episodeLookup(event.episodeRef)
      if (episodeId === undefined) {
        throw new StoreError({
          message: `no se puede registrar un visionado de un episodio que no está: ${event.episodeRef.value}`,
          scope: 'catalog-store',
          op: 'recordWatch',
        })
      }

      db.query(
        `INSERT INTO watch_event
           (anime_id, episode_id, provider_id, mode, position_s, duration_s, started_at, finished)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      ).run(
        animeId,
        episodeId,
        event.animeRef.providerId,
        event.mode,
        event.positionS,
        event.durationS,
        event.startedAt.getTime(),
      )

      const row = db.query<{ id: number }, []>('SELECT last_insert_rowid() AS id').get()

      return row?.id ?? 0
    },

    /**
     * Mueve la fila indicada. No crea ninguna.
     *
     * `finished` se escribe aquí y no en una ruta aparte: la proporción vista
     * sólo se conoce en el momento de guardar la posición, y calcularla después
     * obligaría a releer todas las filas para marcarlas. El umbral vive en
     * `core` porque lo lee también la interfaz que pinta el episodio.
     */
    updateWatchPosition(eventId: number, positionS: number, durationS: number): void {
      const resultado = db
        .query('UPDATE watch_event SET position_s = ?, duration_s = ?, finished = ? WHERE id = ?')
        .run(positionS, durationS, isFinished(positionS, durationS) ? 1 : 0, eventId)

      if (resultado.changes === 0) {
        throw new StoreError({
          message: `no hay ningún visionado con el identificador ${eventId}`,
          scope: 'catalog-store',
          op: 'updateWatchPosition',
        })
      }
    },

    /**
     * Lo visto hace poco, con los datos del anime en la misma consulta.
     *
     * Una fila por visionado, no por actualización: el progreso se mueve en su
     * sitio, así que el mismo episodio aparece una sola vez.
     */
    listRecentlyWatched(limit: number): readonly WatchRecord[] {
      const rows = db
        .query<WatchRow, [number]>(
          `${WATCH_SELECT}
            ORDER BY w.started_at DESC
            LIMIT ?`,
        )
        .all(limit)

      return rows.map(toRecord)
    },

    /**
     * Borra **todas** las reproducciones de un episodio. Devuelve cuántas eran.
     *
     * Se borra por episodio y no por fila porque `watch_event` guarda una fila
     * por reproducción y por modo: quitar sólo la más reciente dejaría las viejas
     * del mismo episodio y la tarjeta volvería en la lectura siguiente, que es
     * justo lo que el gesto venía a evitar. No toca otros episodios ni el resto
     * del perfil: los favoritos y las marcas de visto de la obra se quedan.
     *
     * Cero filas es una respuesta —«ese episodio no está en el historial»— y no
     * un error: quien pulsa dos veces, o desde dos pantallas, no ha roto nada.
     */
    deleteEpisodeWatches(episodeRef: ProviderRef): number {
      const episodeId = episodeLookup(episodeRef)
      if (episodeId === undefined) return 0

      return db.query('DELETE FROM watch_event WHERE episode_id = ?').run(episodeId).changes
    },

    /**
     * El historial, por páginas: **un episodio, un renglón**.
     *
     * La pantalla es una rejilla de tarjetas, y repetir la misma obra porque se
     * volvió a abrir el episodio llenaba la rejilla de duplicados. Se queda la
     * reproducción **más reciente** de cada episodio, que es la que dice cuándo se
     * vio por última vez; el resto de episodios de la obra siguen apareciendo.
     *
     * Se agrupa en la consulta y no después de leer la página: con el recorte
     * hecho, dos páginas podrían enseñar el mismo episodio —su fila más nueva en
     * una y una vieja en la otra— y una página llena de duplicados llegaría corta.
     *
     * Lo terminado **no** se descarta: al contrario que «continuar viendo», el
     * historial cuenta lo que pasó, no lo que queda por terminar.
     *
     * El desplazamiento y no un cursor porque el orden es por fecha de inicio y el
     * historial se escribe por detrás: una página que se desplaza sola mientras se
     * mira es peor que un salto entre páginas, y el usuario está mirando lo que ya
     * tiene delante. El `id` desempata: dos altas en el mismo milisegundo, sin él,
     * podían repetirse o perderse entre páginas.
     */
    listWatchHistory(limit: number, offset: number): readonly WatchRecord[] {
      const rows = db
        .query<WatchRow, [number, number]>(
          `${WATCH_SELECT}
            WHERE w.id = (
              SELECT w2.id
                FROM watch_event w2
               WHERE w2.episode_id = w.episode_id
               ORDER BY w2.started_at DESC, w2.id DESC
               LIMIT 1
            )
            ORDER BY w.started_at DESC, w.id DESC
            LIMIT ? OFFSET ?`,
        )
        .all(limit, offset)

      return rows.map(toRecord)
    },
  }
}

export type WatchStore = ReturnType<typeof createWatchRepository>
