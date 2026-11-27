import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  AniListEntry,
  AnimeDetail,
  Episode,
  ProviderRef,
  SqlDatabase,
  WatchEventInput,
} from '@rona/core'
import { z } from 'zod'
import { TTL_SECONDS } from './cache-policy'
import { openDb } from './db'
import { listMigrations } from './migrations/runner'
import { createRevalidator, markRevalidateError } from './revalidate'
import { createCatalogStore } from './store'
import { createWriteQueue } from './write-queue'

const AURORA: ProviderRef = { providerId: 'fixture', value: 'aurora-nocturna' }
const MAR: ProviderRef = { providerId: 'fixture', value: 'mar-de-cristal' }

/**
 * Una obra de AniList con lo que el schema exige y su id de MAL.
 *
 * Es la forma que deja `toEntry` en el servidor —el `malId` siempre presente—,
 * y basta para lo que mide la fachada: que la vuelta de AniList a MAL y la caché
 * de saltos se lean donde se escriben.
 */
const ENTRADA: AniListEntry = {
  id: 101922,
  names: { romaji: 'Kimetsu no Yaiba' },
  adult: false,
  genres: ['Action'],
  studios: ['ufotable'],
  coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922.jpg',
  siteUrl: 'https://anilist.co/anime/101922',
  malId: 38000,
}

function detalle(ref: ProviderRef): AnimeDetail {
  return {
    ref,
    title: `Título ${ref.value}`,
    year: 2019,
    kind: 'tv',
    coverUrl: `https://fixture.invalid/${ref.value}.webp`,
    synopsis: 'Una sinopsis.',
    status: 'finished',
    episodeCount: 2,
    genres: ['Acción', 'Fantasía'],
    studios: ['Estudio Cobre'],
  }
}

function episodios(ref: ProviderRef): readonly Episode[] {
  return [1, 2].map((numero) => ({
    ref: { providerId: 'fixture', value: `${ref.value}#${numero}` },
    animeRef: ref,
    number: numero,
    title: `Episodio ${numero}`,
    mode: 'sub',
  }))
}

function visionado(ref: ProviderRef, numero = 1): WatchEventInput {
  return {
    animeRef: ref,
    episodeRef: { providerId: 'fixture', value: `${ref.value}#${numero}` },
    mode: 'sub',
    positionS: 0,
    durationS: 1440,
    startedAt: new Date(1_000_000),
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

async function withStore<T>(
  body: (context: {
    store: ReturnType<typeof createCatalogStore>
    queue: ReturnType<typeof createWriteQueue>
    dir: string
  }) => Promise<T> | T,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'rona-fachada-'))
  const db = openDb(join(dir, 'rona.db'))
  const queue = createWriteQueue()
  const store = createCatalogStore(db, { queue, migrations: listMigrations() })

  try {
    await store.runMigrations()
    return await body({ store, queue, dir })
  } finally {
    // Windows no deja borrar un archivo abierto: hay que cerrar la base (y sus
    // `-wal`/`-shm`) antes del `rm`, o el EBUSY del `finally` tapa el resultado
    // del test. `store.close()` ya la cierra; el cierre defensivo cubre el caso
    // de que el test la haya cerrado antes.
    await store.close().catch(() => {})
    cerrarBase(db)
    await rm(dir, { recursive: true, force: true })
  }
}

describe('lecturas y escrituras', () => {
  test('escribe y lee un detalle con géneros y estudios', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnime(AURORA, detalle(AURORA))

      const hit = await store.readAnime(AURORA)

      expect(hit?.value.genres).toEqual(['Acción', 'Fantasía'])
      expect(hit?.value.studios).toEqual(['Estudio Cobre'])
      expect(hit?.value.ref).toEqual(AURORA)
      expect(hit?.stale).toBe(false)
    })
  })

  test('un MISS es null, no una excepción', async () => {
    await withStore(async ({ store }) => {
      expect(await store.readAnime(AURORA)).toBeNull()
      expect(await store.readEpisodes(AURORA)).toBeNull()
      expect(await store.readSearch('fixture', 'aurora')).toBeNull()
      expect(await store.readFeed('fixture')).toBeNull()
      expect(await store.readStream({ providerId: 'fixture', value: 'x#1' }, 'sub')).toBeNull()
    })
  })

  test('detalle y episodios juntos, y la lista se lee entera', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))

      expect(await store.readAnime(AURORA)).not.toBeNull()
      expect((await store.readEpisodes(AURORA))?.value).toHaveLength(2)
    })
  })

  test('el feed va y vuelve por la fachada, con sus fechas', async () => {
    await withStore(async ({ store }) => {
      await store.writeFeed('fixture', [
        { ref: AURORA, title: 'Aurora Nocturna', publishedAt: '2026-10-01T12:00:00.000Z' },
      ])

      const hit = await store.readFeed('fixture')

      expect(hit?.value[0]?.publishedAt).toBe('2026-10-01T12:00:00.000Z')
      expect(hit?.ttlS).toBe(TTL_SECONDS.feed)
    })
  })

  test('las búsquedas y los streams también van y vuelven', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))
      await store.writeSearch('fixture', 'aurora', [{ ref: AURORA, title: 'Aurora Nocturna' }])
      await store.writeStream(
        { episodeRef: { providerId: 'fixture', value: 'aurora-nocturna#1' }, mode: 'sub' },
        [{ url: 'https://fixture.invalid/a.m3u8', kind: 'hls' }],
      )

      expect((await store.readSearch('fixture', '  AURORA '))?.value).toHaveLength(1)
      expect(
        (await store.readStream({ providerId: 'fixture', value: 'aurora-nocturna#1' }, 'sub'))
          ?.kind,
      ).toBe('hls')
      expect(
        await store.invalidateStream({ providerId: 'fixture', value: 'aurora-nocturna#1' }, 'sub'),
      ).toBe(1)
      expect(
        await store.readStream({ providerId: 'fixture', value: 'aurora-nocturna#1' }, 'sub'),
      ).toBeNull()
    })
  })

  /**
   * Las dos lecturas que añade T60 para el reproductor.
   *
   * Van por la fachada y no sólo por el repositorio porque es lo que va a usar la
   * ruta de los saltos: la vuelta de AniList a MAL y la caché de intervalos, con
   * el mismo reloj y la misma cola que el resto.
   */
  test('los saltos y la vuelta a MAL, de punta a punta por la fachada', async () => {
    await withStore(async ({ store }) => {
      expect(await store.readMalId(101922)).toBeUndefined()
      expect(await store.readSkipTimes('38000:1:1440')).toBeNull()

      await store.writeAniListMedia('kimetsu|2019', ENTRADA)
      await store.writeSkipTimes(
        '38000:1:1440',
        [{ type: 'op', start: 90, end: 180 }],
        TTL_SECONDS.aniskip,
      )

      expect(await store.readMalId(101922)).toBe(38000)

      const hit = await store.readSkipTimes('38000:1:1440')
      expect(hit?.value).toEqual([{ type: 'op', start: 90, end: 180 }])
      expect(hit?.ttlS).toBe(TTL_SECONDS.aniskip)
      // Otra duración del mismo episodio es otra pregunta y no la contesta esta
      // fila: la clave la compone el servidor con la longitud redondeada.
      expect(await store.readSkipTimes('38000:1:1441')).toBeNull()
    })
  })

  test('la escritura de los saltos pasa por la cola, como las demás', async () => {
    await withStore(async ({ store, queue }) => {
      let pasadas = 0
      const original = queue.run.bind(queue)
      queue.run = <T>(tarea: () => T | Promise<T>): Promise<T> => {
        pasadas += 1
        return original(tarea)
      }

      await store.writeSkipTimes('38000:1:1440', [], TTL_SECONDS.aniskipMiss)

      expect(pasadas).toBe(1)
    })
  })

  test('el historial y los favoritos, de punta a punta', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))
      const id = await store.recordWatch(visionado(AURORA))
      await store.updateWatchPosition(id, 300, 1440)
      await store.setFavorite(AURORA, true)
      await store.recordSearch('aurora', 'fixture', 1)

      expect((await store.listRecentlyWatched(10))[0]?.positionS).toBe(300)
      expect((await store.listFavorites())[0]?.title).toBe('Título aurora-nocturna')
      expect((await store.listRecentSearches(10))[0]?.query).toBe('aurora')
    })
  })

  /**
   * Las dos lecturas nuevas del Perfil, por la fachada.
   *
   * La fachada es el único camino de escritura del sistema, así que probar el
   * repositorio por su cuenta no basta: lo que hay que medir es que las dos rutas
   * existen en el contrato que usa el server y que escriben donde se lee.
   */
  test('la marca de quiero ver y el historial paginado, por la fachada', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))
      // Dos episodios distintos: el historial enseña uno por episodio, que es lo
      // que trocea. Tres altas del mismo darían una sola fila.
      await store.recordWatch(visionado(AURORA, 1))
      await store.recordWatch(visionado(AURORA, 2))
      await store.setPlanToWatch(AURORA, true)

      expect((await store.listPlanToWatch())[0]?.title).toBe('Título aurora-nocturna')
      expect((await store.listWatchHistory(1, 0))[0]?.episodeNumber).toBe(2)

      // El troceado es de verdad: la segunda página trae la fila que queda.
      expect(await store.listWatchHistory(1, 0)).toHaveLength(1)
      expect(await store.listWatchHistory(1, 1)).toHaveLength(1)

      await store.setPlanToWatch(AURORA, false)

      expect(await store.listPlanToWatch()).toEqual([])
      // Y quitarla de pendientes no ha tocado el historial.
      expect(await store.listWatchHistory(10, 0)).toHaveLength(2)
    })
  })

  /**
   * Quitar un episodio del historial.
   *
   * La fila que se pinta es una, pero el episodio tiene **una por reproducción y
   * por modo**: si el borrado se quedara en la última, una fila vieja del mismo
   * episodio lo haría reaparecer en la lectura siguiente. Se mide que se van
   * todas, que las de otros episodios se quedan y que la segunda baja dice cero
   * en vez de fallar.
   */
  test('quitar un episodio borra todas sus reproducciones y sólo las suyas', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))
      await store.writeAnimeWithEpisodes(MAR, detalle(MAR), episodios(MAR))
      await store.recordWatch(visionado(AURORA, 1))
      await store.recordWatch({ ...visionado(AURORA, 1), mode: 'dub' })
      await store.recordWatch({ ...visionado(AURORA, 1), startedAt: new Date(2_000_000) })
      await store.recordWatch(visionado(AURORA, 2))
      await store.recordWatch(visionado(MAR, 1))

      expect(
        await store.deleteEpisodeWatches({ providerId: 'fixture', value: 'aurora-nocturna#1' }),
      ).toBe(3)

      const quedan = (await store.listWatchHistory(10, 0))
        .map((fila) => `${fila.anime.ref.value}#${fila.episodeNumber}`)
        .sort()

      expect(quedan).toEqual(['aurora-nocturna#2', 'mar-de-cristal#1'])
      // La segunda baja no rompe: el episodio ya no estaba.
      expect(
        await store.deleteEpisodeWatches({ providerId: 'fixture', value: 'aurora-nocturna#1' }),
      ).toBe(0)
    })
  })

  /**
   * El formato, en las lecturas que arman una tarjeta.
   *
   * Vive en `raw_json` y no en una columna: cada lectura lo sacaba —o no— a su
   * manera. Se mide que las cuatro listas del perfil, el historial y lo último
   * conocido lo devuelven, y que una ficha vieja sin él sigue leyéndose sin
   * inventar nada.
   */
  test('el formato sale de `raw_json` en todas las tarjetas', async () => {
    await withStore(async ({ store }) => {
      const clasificada: AnimeDetail = { ...detalle(AURORA), format: 'movie' }
      await store.writeAnimeWithEpisodes(AURORA, clasificada, episodios(AURORA))
      await store.recordWatch(visionado(AURORA))
      await store.setFavorite(AURORA, true)
      await store.setPlanToWatch(AURORA, true)
      await store.setWatchedTitle(AURORA, true)

      const esperado = { format: 'movie' }

      expect((await store.listFavorites())[0]).toMatchObject(esperado)
      expect((await store.listPlanToWatch())[0]).toMatchObject(esperado)
      expect((await store.listWatchedTitles())[0]).toMatchObject(esperado)
      expect((await store.listWatchHistory(10, 0))[0]?.anime).toMatchObject(esperado)
      expect((await store.listRecentlyWatched(10))[0]?.anime).toMatchObject(esperado)
      expect(
        (await store.listRecentSummaries(10)).find((item) => item.ref.value === AURORA.value),
      ).toMatchObject(esperado)
    })
  })

  test('una ficha vieja sin formato no inventa el campo', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))
      await store.setFavorite(AURORA, true)

      const favorito = (await store.listFavorites())[0]

      expect(favorito).toBeDefined()
      expect(favorito?.format).toBeUndefined()
    })
  })

  test('los ajustes se guardan con JSON y se validan al leer', async () => {
    await withStore(async ({ store }) => {
      await store.setSetting('tema', 'claro')

      expect(await store.getSetting('tema', z.enum(['oscuro', 'claro']), 'oscuro')).toBe('claro')
      expect(await store.getSetting('tema', z.number(), 20)).toBe(20)
      expect(await store.getSetting('otra', z.string(), 'por defecto')).toBe('por defecto')
    })
  })
})

describe('un solo escritor', () => {
  test('todas las escrituras de la fachada pasan por la cola', async () => {
    await withStore(async ({ store, queue }) => {
      const vistas: number[] = []
      const original = queue.run.bind(queue)

      // Se envuelve la cola para contar lo que pasa por ella: si alguna escritura
      // se saltara la cola, el contador no la vería.
      queue.run = <T>(tarea: () => T | Promise<T>): Promise<T> => {
        vistas.push(1)
        return original(tarea)
      }

      await store.writeAnime(AURORA, detalle(AURORA))
      await store.setFavorite(AURORA, true)
      await store.recordSearch('aurora', 'fixture', 1)
      await store.pruneOrphans()
      await store.runMigrations()

      expect(vistas.length).toBe(5)
    })
  })

  test('cincuenta escrituras simultáneas se serializan y no fallan', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))

      await Promise.all(
        Array.from({ length: 50 }, (_item, indice) =>
          store.setSetting(`clave-${indice}`, { indice }),
        ),
      )

      expect(
        await store.getSetting('clave-49', z.object({ indice: z.number() }), { indice: -1 }),
      ).toEqual({
        indice: 49,
      })
    })
  })
})

describe('cierre', () => {
  test('cierra la revalidación, vacía la cola y cierra la base', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rona-fachada-'))
    const db = openDb(join(dir, 'rona.db'))
    const queue = createWriteQueue()
    const revalidator = createRevalidator()
    const store = createCatalogStore(db, { queue, revalidator, migrations: listMigrations() })

    try {
      await store.runMigrations()
      revalidator.schedule('algo', async () => {})

      await store.close()

      expect(revalidator.closed()).toBe(true)
      expect(queue.closed()).toBe(true)
      // Y la base queda cerrada de verdad: consultarla ahora falla.
      expect(() => db.query('SELECT 1').get()).toThrow(/closed|cerrada/)
    } finally {
      cerrarBase(db)
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('después de cerrar, escribir falla en vez de tocar una base cerrada', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rona-fachada-'))
    const db = openDb(join(dir, 'rona.db'))
    const store = createCatalogStore(db, { migrations: listMigrations() })

    try {
      await store.runMigrations()
      await store.close()

      await expect(store.writeAnime(AURORA, detalle(AURORA))).rejects.toThrow(/cerrada/)
    } finally {
      cerrarBase(db)
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('lo que quedaba en la cola se escribe antes de cerrar', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rona-fachada-'))
    const db = openDb(join(dir, 'rona.db'))
    const store = createCatalogStore(db, { migrations: listMigrations() })

    try {
      await store.runMigrations()

      // Cincuenta escrituras encoladas y se cierra sin esperarlas. Si la base se
      // cerrara antes de vaciar la cola, las últimas fallarían por «base
      // cerrada» y no estarían al reabrir: lo que se mide es el orden de los
      // pasos del cierre, no la escritura en sí.
      const pendientes = Array.from({ length: 50 }, (_item, indice) =>
        store.setSetting(`clave-${indice}`, indice),
      )
      await store.close()
      await Promise.all(pendientes.map((promesa) => promesa.catch(() => {})))

      const reabierta = openDb(join(dir, 'rona.db'))

      try {
        const fila = reabierta.query('SELECT COUNT(*) AS total FROM setting').get() as {
          total: number
        }

        expect(fila.total).toBe(50)
      } finally {
        // La reapertura es del test, no del helper: se cierra aquí para que el
        // `rm` de fuera no se encuentre el archivo todavía abierto.
        cerrarBase(reabierta)
      }
    } finally {
      cerrarBase(db)
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('mantenimiento desde la fachada', () => {
  test('runMigrations es idempotente', async () => {
    await withStore(async ({ store }) => {
      const segunda = await store.runMigrations()

      expect(segunda.applied).toEqual([])
      expect(segunda.version).toBeGreaterThan(0)
    })
  })

  test('pruneOrphans informa por tabla y no toca lo vivo', async () => {
    await withStore(async ({ store }) => {
      await store.writeAnimeWithEpisodes(AURORA, detalle(AURORA), episodios(AURORA))
      await store.writeAnimeWithEpisodes(MAR, detalle(MAR), episodios(MAR))
      await store.setFavorite(MAR, true)

      const informe = await store.pruneOrphans(new Date(Date.now() + 400 * 24 * 60 * 60 * 1000))

      expect(informe.deleted.anime).toBe(1)
      expect(informe.deleted.favorite).toBe(0)
      expect(await store.readAnime(AURORA)).toBeNull()
      expect(await store.readAnime(MAR)).not.toBeNull()
    })
  })

  test('los avisos de revalidación se leen desde el mismo sitio', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rona-fachada-'))
    const db = openDb(join(dir, 'rona.db'))
    const store = createCatalogStore(db, { migrations: listMigrations() })

    try {
      await store.runMigrations()
      markRevalidateError(db, 'anime', 'fixture/aurora', 'el proveedor falló')

      expect(db.query('SELECT COUNT(*) AS total FROM revalidate_error').get()).toEqual({ total: 1 })
    } finally {
      await store.close()
      cerrarBase(db)
      await rm(dir, { recursive: true, force: true })
    }
  })
})
