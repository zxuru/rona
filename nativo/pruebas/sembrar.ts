// Siembra la base temporal de la prueba con el emparejamiento de AniList y la
// caché de AniSkip de "Aurora Nocturna". Así `cargarSaltos` recorre el contrato
// real (enriquecimiento y /api/skip-times) sin depender de servicios externos.
import { join } from 'node:path'
import { createCatalogStore, openDb, runMigrations, TTL_SECONDS } from '@rona/catalog-store'
import { anilistEntrySchema } from '@rona/core'

const datos = process.env.RONA_DATA_DIR
if (!datos) throw new Error('falta RONA_DATA_DIR')

const db = openDb(join(datos, 'rona.db'))
runMigrations(db)
const store = createCatalogStore(db)

const entrada = anilistEntrySchema.parse({
  id: 555,
  names: { romaji: 'Aurora Nocturna' },
  adult: false,
  genres: [],
  studios: [],
  coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/555.jpg',
  siteUrl: 'https://anilist.co/anime/555',
  malId: 16498,
})

await store.writeAniListMedia('aurora nocturna|2019', entrada)
await store.writeSkipTimes(
  '16498:1:1440',
  [
    { type: 'op', start: 12.5, end: 42.5 },
    { type: 'ed', start: 1300, end: 1360 },
  ],
  TTL_SECONDS.aniskip,
)
await store.close()
