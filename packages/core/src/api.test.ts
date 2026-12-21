import { describe, expect, test } from 'bun:test'
import {
  anilistRelatedResponseSchema,
  episodeResponseSchema,
  episodesResponseSchema,
  feedItemSchema,
  planToWatchRequestSchema,
  planToWatchResponseSchema,
  profileExportSchema,
  profileExportV1Schema,
  profileImportResponseSchema,
  profileResponseSchema,
  providerDraftSchema,
  providerFieldMapSchema,
  providerRepoRecordSchema,
  providerRepoSelectionSchema,
  providerReposResponseSchema,
  providerRepoUrlSchema,
  providerRepoViewSchema,
  relatedResponseSchema,
  searchEventSchema,
  streamResolveResponseSchema,
  userListAddItemRequestSchema,
  userListRequestSchema,
  userListSummarySchema,
  watchedResponseSchema,
  watchHistoryResponseSchema,
} from './api'
import { MAX_ENABLED_REPO_FILES, MAX_REPO_PATH_LENGTH, MAX_REPO_URL_LENGTH } from './repos'

const fila = {
  number: 3,
  mode: 'sub',
  positionS: 600,
  durationS: 1440,
  ratio: 0.4166,
  finished: false,
  watchedAt: '2026-10-12T10:00:00.000Z',
}

/**
 * La marca de adultos de una novedad del feed.
 *
 * Opcional y **sólo verdadera**: la entrada la publica un plugin que no dice la
 * edad, así que lo único que se puede afirmar de ella es que se comprobó que lo es.
 * Un `false` diría que se miró, y no consta.
 */
describe('feedItemSchema: la marca de adultos', () => {
  const item = { ref: { providerId: 'fuente-ejemplo', value: 'titulo-1' }, title: 'Un título' }

  test('sin marca vale: de una novedad del feed no consta la edad', () => {
    expect(feedItemSchema.safeParse(item).success).toBe(true)
  })

  test('con la marca puesta vale', () => {
    expect(feedItemSchema.safeParse({ ...item, adult: true }).success).toBe(true)
  })

  test('`adult: false` se rechaza', () => {
    expect(feedItemSchema.safeParse({ ...item, adult: false }).success).toBe(false)
  })
})

describe('watchedResponseSchema', () => {
  test('acepta una fila completa', () => {
    const parsed = watchedResponseSchema.safeParse({ episodes: [fila] })

    expect(parsed.success).toBe(true)
  })

  test('acepta el episodio decimal: el visionado de un 12.5 también se guarda', () => {
    expect(watchedResponseSchema.safeParse({ episodes: [{ ...fila, number: 12.5 }] }).success).toBe(
      true,
    )
  })

  test('rechaza una proporción fuera de [0, 1]', () => {
    // Sin el tope, un `durationS` mal calculado pintaría una barra que se sale
    // de su carril sin que nadie se entere hasta verla.
    expect(watchedResponseSchema.safeParse({ episodes: [{ ...fila, ratio: 1.2 }] }).success).toBe(
      false,
    )
    expect(watchedResponseSchema.safeParse({ episodes: [{ ...fila, ratio: -0.1 }] }).success).toBe(
      false,
    )
  })

  test('rechaza un modo que no existe', () => {
    expect(
      watchedResponseSchema.safeParse({ episodes: [{ ...fila, mode: 'latino' }] }).success,
    ).toBe(false)
  })
})

describe('relatedResponseSchema', () => {
  test('una lista vacía es válida: «no hay hermanos» no es un error', () => {
    expect(relatedResponseSchema.safeParse({ items: [] }).success).toBe(true)
  })

  test('rechaza una clave de más: el contrato es estricto', () => {
    expect(
      relatedResponseSchema.safeParse({
        items: [{ ref: { providerId: 'fixture', value: 'x' }, title: 'X', score: 1 }],
      }).success,
    ).toBe(false)
  })
})

const EPISODIO = {
  ref: { providerId: 'fixture', value: 'aurora-nocturna/12.5' },
  animeRef: { providerId: 'fixture', value: 'aurora-nocturna' },
  number: 12.5,
  mode: 'sub',
}

describe('episodesResponseSchema: la página', () => {
  test('una respuesta sin página sigue valiendo, y la página por defecto es la primera', () => {
    // El servidor aprendió a paginar después que el cliente a leer `episodes`:
    // un campo requerido nuevo habría roto a quien ya lo leía.
    const parsed = episodesResponseSchema.safeParse({ episodes: [EPISODIO] })

    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.page).toBe(1)
      expect(parsed.data.hasMore).toBe(false)
    }
  })

  test('acepta la página con su total y el episodio decimal', () => {
    const parsed = episodesResponseSchema.safeParse({
      episodes: [EPISODIO],
      page: 2,
      hasMore: true,
      total: 26,
    })

    expect(parsed.success).toBe(true)
  })

  test('rechaza la página 0: las páginas se numeran desde la uno', () => {
    expect(episodesResponseSchema.safeParse({ episodes: [], page: 0 }).success).toBe(false)
  })

  test('rechaza un hasMore que no es booleano', () => {
    expect(episodesResponseSchema.safeParse({ episodes: [], hasMore: 'sí' }).success).toBe(false)
  })
})

describe('episodeResponseSchema: el episodio suelto', () => {
  test('acepta el episodio que se pidió por número', () => {
    expect(episodeResponseSchema.safeParse({ episode: EPISODIO }).success).toBe(true)
  })

  test('rechaza un cuerpo sin episodio', () => {
    expect(episodeResponseSchema.safeParse({}).success).toBe(false)
  })
})

describe('providerDraftSchema: la ruta de un endpoint', () => {
  const draft = {
    id: 'mio',
    name: 'Mío',
    baseUrl: 'https://e.example',
    capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
    endpoints: {
      search: '/buscar?q={query}',
      anime: '/anime/{ref}',
      episodes: '/anime/{ref}/episodios',
      stream: '/ver/{ref}',
    },
    fields: providerFieldMapSchema.parse({}),
  }

  test('acepta una ruta relativa normal', () => {
    expect(providerDraftSchema.safeParse(draft).success).toBe(true)
  })

  test('rechaza //host: new URL lo interpretaría como otro sitio', () => {
    const parsed = providerDraftSchema.safeParse({
      ...draft,
      endpoints: { ...draft.endpoints, search: '//evil.example/x?q={query}' },
    })

    expect(parsed.success).toBe(false)
  })
})

const REPO = {
  url: 'https://github.com/zxuru/nn-anime-plugins',
  owner: 'zxuru',
  repo: 'nn-anime-plugins',
  ref: 'main',
  fetchedAt: '2026-10-13T10:00:00.000Z',
  enabled: ['jkanime.ts'],
  files: 7,
}

describe('providerRepoUrlSchema: la dirección del formulario', () => {
  test('acepta lo que se copia del navegador y lo que se teclea', () => {
    const formas = [
      'https://github.com/zxuru/nn-anime-plugins',
      'github.com/zxuru/nn-anime-plugins/tree/dev/src',
      'zxuru/nn-anime-plugins',
    ]

    for (const forma of formas) {
      expect(providerRepoUrlSchema.safeParse(forma).success).toBe(true)
    }
  })

  test('recorta el espacio de alrededor antes de juzgar', () => {
    const parsed = providerRepoUrlSchema.safeParse('  zxuru/nn-anime-plugins  ')

    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data).toBe('zxuru/nn-anime-plugins')
  })

  test('rechaza lo que no es un repositorio de GitHub, y lo dice', () => {
    const parsed = providerRepoUrlSchema.safeParse('https://gitlab.com/o/r')

    expect(parsed.success).toBe(false)
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toBe('no es una dirección de repositorio de GitHub')
    }
  })

  test('una ruta de más de lo que cabe en un repositorio se rechaza', () => {
    const larga = 'x'.repeat(MAX_REPO_PATH_LENGTH + 1)

    expect(
      providerReposResponseSchema.safeParse({
        repos: [
          {
            ...REPO,
            present: true,
            candidates: [{ path: larga }],
          },
        ],
      }).success,
    ).toBe(false)
    expect(providerRepoSelectionSchema.safeParse({ url: 'o/r', enabled: [larga] }).success).toBe(
      false,
    )
  })

  test('una ficha con una dirección imposible no se lee del store', () => {
    // Nada que salga del analizador mide esto, así que la única forma de que
    // llegue es que alguien la haya escrito: se rechaza en vez de circular.
    expect(
      providerRepoRecordSchema.safeParse({
        ...REPO,
        url: `https://github.com/${'u'.repeat(MAX_REPO_URL_LENGTH)}`,
      }).success,
    ).toBe(false)
  })
})

describe('providerRepoRecordSchema: lo que se guarda', () => {
  test('acepta una ficha completa', () => {
    expect(providerRepoRecordSchema.safeParse(REPO).success).toBe(true)
  })

  test('la fecha va en ISO: una fecha suelta no es una fecha', () => {
    expect(providerRepoRecordSchema.safeParse({ ...REPO, fetchedAt: 'ayer' }).success).toBe(false)
  })

  test('una clave de más es un error, no algo que se ignora', () => {
    expect(providerRepoRecordSchema.safeParse({ ...REPO, extra: 1 }).success).toBe(false)
  })

  test('una lista de habilitados vacía es un estado legítimo', () => {
    expect(providerRepoRecordSchema.safeParse({ ...REPO, enabled: [] }).success).toBe(true)
  })
})

describe('providerRepoViewSchema: lo guardado más lo que hay ahora', () => {
  test('acepta la vista con sus candidatos', () => {
    const parsed = providerRepoViewSchema.safeParse({
      ...REPO,
      present: true,
      candidates: [{ path: 'jkanime.ts', id: 'jkanime', name: 'JKanime' }, { path: 'src/otro.ts' }],
    })

    expect(parsed.success).toBe(true)
  })

  test('sin `present` no es una vista: la interfaz tiene que poder decir si falta', () => {
    expect(providerRepoViewSchema.safeParse({ ...REPO, candidates: [] }).success).toBe(false)
  })
})

describe('providerRepoSelectionSchema: qué se activa', () => {
  test('acepta la selección con sus rutas', () => {
    expect(
      providerRepoSelectionSchema.safeParse({
        url: 'zxuru/nn-anime-plugins',
        enabled: ['a.ts', 'src/b.ts'],
      }).success,
    ).toBe(true)
  })

  test('una ruta vacía no es un archivo', () => {
    expect(providerRepoSelectionSchema.safeParse({ url: 'o/r', enabled: [''] }).success).toBe(false)
  })

  test('la lista tiene tope: una selección sin límite es una fila que crece sin fin', () => {
    const demasiadas = Array.from({ length: MAX_ENABLED_REPO_FILES + 1 }, (_, i) => `p${i}.ts`)

    expect(providerRepoSelectionSchema.safeParse({ url: 'o/r', enabled: demasiadas }).success).toBe(
      false,
    )
  })
})

/** Una pieza de los relacionados de AniList, sin `ref`: la obra no está en la base. */
const RELACIONADA = {
  anilistId: 112151,
  title: 'Kimetsu no Yaiba: Mugen Ressha-hen',
  cover: '/api/anilist/image/cover/112151',
  year: 2020,
  adult: false,
  kind: 'movie',
  relation: 'sequel',
}

describe('anilistRelatedResponseSchema: la pieza con su motivo', () => {
  test('acepta la pieza con su relación y con la referencia local cuando la hay', () => {
    expect(anilistRelatedResponseSchema.safeParse({ items: [RELACIONADA] }).success).toBe(true)
    expect(
      anilistRelatedResponseSchema.safeParse({
        items: [{ ...RELACIONADA, ref: { providerId: 'jkanime', value: 'kimetsu' } }],
      }).success,
    ).toBe(true)
  })

  test('un motivo que no es de la lista cerrada no vale', () => {
    // El nombre de AniList —`SEQUEL`— no es el del contrato: si viaja tal cual,
    // la interfaz traduce una clave que no existe y la pieza sale sin motivo.
    expect(
      anilistRelatedResponseSchema.safeParse({ items: [{ ...RELACIONADA, relation: 'SEQUEL' }] })
        .success,
    ).toBe(false)
    expect(
      anilistRelatedResponseSchema.safeParse({ items: [{ ...RELACIONADA, relation: 'crossover' }] })
        .success,
    ).toBe(false)
  })

  test('sin motivo no es una pieza relacionada', () => {
    const { relation: _sinMotivo, ...sinRelacion } = RELACIONADA

    expect(anilistRelatedResponseSchema.safeParse({ items: [sinRelacion] }).success).toBe(false)
  })
})

/**
 * El evento de la búsqueda cruzada.
 *
 * Sus piezas son las del descubrimiento —con `anilistId` y portada local— y no las
 * de un proveedor, porque una obra que ninguna fuente tiene no tiene referencia que
 * ofrecer. Es la forma la que decide qué puede pintar la rejilla, así que se mide
 * aquí y no en la interfaz.
 */
describe('searchEventSchema: la búsqueda cruzada con AniList', () => {
  const EVENTO = { type: 'anilist', items: [RELACIONADA] }

  test('acepta las piezas de AniList, con referencia local o sin ella', () => {
    const { relation: _motivo, ...pieza } = RELACIONADA

    expect(searchEventSchema.safeParse({ type: 'anilist', items: [pieza] }).success).toBe(true)
    expect(
      searchEventSchema.safeParse({
        type: 'anilist',
        items: [{ ...pieza, adult: true, ref: { providerId: 'jkanime', value: 'kimetsu' } }],
      }).success,
    ).toBe(true)
  })

  test('la pieza tiene que ser del descubrimiento, no de un proveedor', () => {
    // Un resultado de proveedor —`ref` y `title`, sin `anilistId` ni portada por la
    // ruta local— no se puede pintar en la rejilla de AniList: si viajara así, la
    // tarjeta saldría sin portada y sin saber a qué obra pertenece.
    expect(
      searchEventSchema.safeParse({
        type: 'anilist',
        items: [{ ref: { providerId: 'jkanime', value: 'naruto' }, title: 'Naruto' }],
      }).success,
    ).toBe(false)
  })

  test('el evento no admite campos de más', () => {
    expect(searchEventSchema.safeParse({ ...EVENTO, providerId: 'catalog' }).success).toBe(false)
  })

  test('los eventos de siempre siguen valiendo', () => {
    expect(
      searchEventSchema.safeParse({
        type: 'results',
        providerId: 'catalog',
        results: [{ ref: { providerId: 'jkanime', value: 'naruto' }, title: 'Naruto' }],
      }).success,
    ).toBe(true)
    expect(searchEventSchema.safeParse({ type: 'done', providers: 2 }).success).toBe(true)
  })
})

/**
 * La pista de subtítulos que cruza la frontera.
 *
 * La regla que sostiene este contrato es que el cliente nunca ve la dirección del
 * upstream, y una cadena cualquiera la deja en convención: se comprueba el
 * prefijo del proxy, no que sea una cadena.
 */
describe('streamResolveResponseSchema: las pistas de subtítulos', () => {
  const pista = { lang: 'es', label: 'Español', url: '/api/subtitles/abc', format: 'srt' }
  const fuente = { url: '/stream/abc', kind: 'hls' }

  test('acepta una pista con la ruta del proxy', () => {
    expect(
      streamResolveResponseSchema.safeParse({ sources: [{ ...fuente, subtitles: [pista] }] })
        .success,
    ).toBe(true)
  })

  test('rechaza la dirección del upstream, que es lo que no puede llegar al navegador', () => {
    const tercera = { ...pista, url: 'https://tercero.example/es.srt' }

    expect(
      streamResolveResponseSchema.safeParse({ sources: [{ ...fuente, subtitles: [tercera] }] })
        .success,
    ).toBe(false)
  })

  test('rechaza una ruta del proxy que no sea la de las pistas', () => {
    const otra = { ...pista, url: '/stream/abc' }

    expect(
      streamResolveResponseSchema.safeParse({ sources: [{ ...fuente, subtitles: [otra] }] })
        .success,
    ).toBe(false)
  })
})

/** Una marca de obra: la forma que comparten «quiero ver» y el favorito. */
const MARCA = { ref: { providerId: 'fuente-ejemplo', value: 'titulo-1' }, value: true }

describe('planToWatchRequestSchema', () => {
  test('acepta el alta y la baja: el mismo cuerpo dice el estado que queda', () => {
    expect(planToWatchRequestSchema.safeParse(MARCA).success).toBe(true)
    expect(planToWatchRequestSchema.safeParse({ ...MARCA, value: false }).success).toBe(true)
  })

  test('exige la referencia entera: sin proveedor no hay marca posible', () => {
    expect(planToWatchRequestSchema.safeParse({ ref: { value: 'x' }, value: true }).success).toBe(
      false,
    )
  })

  test('no admite campos de más', () => {
    expect(planToWatchRequestSchema.safeParse({ ...MARCA, createdAt: 1 }).success).toBe(false)
  })
})

describe('planToWatchResponseSchema', () => {
  const resumen = { ref: { providerId: 'fuente-ejemplo', value: 'titulo-1' }, title: 'Un título' }

  test('acepta la lista vacía: no haber marcado nada no es un error', () => {
    expect(planToWatchResponseSchema.safeParse({ items: [] }).success).toBe(true)
  })

  test('acepta un resumen con sus campos opcionales', () => {
    expect(
      planToWatchResponseSchema.safeParse({
        items: [{ ...resumen, coverUrl: 'https://portadas.example/a.jpg', year: 2024 }],
      }).success,
    ).toBe(true)
  })

  test('rechaza un resumen sin título', () => {
    expect(planToWatchResponseSchema.safeParse({ items: [{ ref: resumen.ref }] }).success).toBe(
      false,
    )
  })
})

/**
 * Una fila de visionado con su `finished`.
 *
 * La forma base es la de «continuar viendo», que **no** lleva `finished` porque esa
 * fila descarta lo terminado. El historial sí lo lleva, y sin él la pantalla no
 * puede decir qué se dejó a la mitad.
 */
const VISIONADO = {
  id: 7,
  animeRef: { providerId: 'fuente-ejemplo', value: 'titulo-1' },
  title: 'Un título',
  episodeRef: { providerId: 'fuente-ejemplo', value: 'titulo-1#3' },
  episodeNumber: 3,
  mode: 'sub',
  positionS: 600,
  durationS: 1440,
  ratio: 0.4166,
  watchedAt: '2026-10-12T10:00:00.000Z',
  finished: false,
}

describe('watchHistoryResponseSchema', () => {
  test('acepta una página con su fila', () => {
    expect(
      watchHistoryResponseSchema.safeParse({ items: [VISIONADO], page: 1, hasMore: true }).success,
    ).toBe(true)
  })

  test('acepta una página vacía al final del historial', () => {
    expect(
      watchHistoryResponseSchema.safeParse({ items: [], page: 7, hasMore: false }).success,
    ).toBe(true)
  })

  test('exige `finished`: sin él no se distingue lo acabado de lo dejado a medias', () => {
    const { finished: _finished, ...sinTerminar } = VISIONADO

    expect(
      watchHistoryResponseSchema.safeParse({ items: [sinTerminar], page: 1, hasMore: false })
        .success,
    ).toBe(false)
  })

  test('exige el identificador de la fila: dos episodios de la misma obra comparten tarjeta', () => {
    const { id: _id, ...sinId } = VISIONADO

    expect(
      watchHistoryResponseSchema.safeParse({ items: [sinId], page: 1, hasMore: false }).success,
    ).toBe(false)
    // Y no vale cualquier cosa: es la clave de una fila, un entero positivo.
    expect(
      watchHistoryResponseSchema.safeParse({
        items: [{ ...VISIONADO, id: 0 }],
        page: 1,
        hasMore: false,
      }).success,
    ).toBe(false)
  })

  test('rechaza una página que no es un entero positivo', () => {
    expect(
      watchHistoryResponseSchema.safeParse({ items: [], page: 0, hasMore: false }).success,
    ).toBe(false)
    expect(
      watchHistoryResponseSchema.safeParse({ items: [], page: 1.5, hasMore: false }).success,
    ).toBe(false)
  })
})

describe('profileExportSchema', () => {
  const entrada = { providerId: 'fuente-ejemplo', ref: 'titulo-1', title: 'Un título' }
  const perfil = {
    version: 2,
    favorites: [entrada],
    watched: [entrada],
    planToWatch: [entrada],
    lists: [{ name: 'Con amigos', items: [entrada] }],
  }

  test('acepta un archivo de la versión 2 con las marcas y las listas', () => {
    expect(profileExportSchema.safeParse(perfil).success).toBe(true)
  })

  test('rechaza una versión que no es la 2: el importador no adivina el formato', () => {
    expect(profileExportSchema.safeParse({ ...perfil, version: 1 }).success).toBe(false)
    expect(profileExportSchema.safeParse({ ...perfil, version: 3 }).success).toBe(false)
    expect(profileExportSchema.safeParse({ ...perfil, version: '2' }).success).toBe(false)
  })

  test('exige las cuatro colecciones, aunque estén vacías', () => {
    expect(
      profileExportSchema.safeParse({ version: 2, favorites: [], watched: [], planToWatch: [] })
        .success,
    ).toBe(false)
    expect(
      profileExportSchema.safeParse({
        version: 2,
        favorites: [],
        watched: [],
        planToWatch: [],
        lists: [],
      }).success,
    ).toBe(true)
  })

  test('la versión 1 se sigue leyendo sin listas, y no admite listas dentro', () => {
    const v1 = { version: 1, favorites: [entrada], watched: [], planToWatch: [] }
    expect(profileExportV1Schema.safeParse(v1).success).toBe(true)
    expect(profileExportV1Schema.safeParse({ ...v1, lists: [] }).success).toBe(false)
    expect(profileExportSchema.safeParse(v1).success).toBe(false)
  })

  test('una lista exige nombre y obras, y las obras son marcas normales', () => {
    expect(
      profileExportSchema.safeParse({ ...perfil, lists: [{ name: '   ', items: [] }] }).success,
    ).toBe(false)
    expect(
      profileExportSchema.safeParse({ ...perfil, lists: [{ name: 'Sin obras' }] }).success,
    ).toBe(false)
    expect(
      profileExportSchema.safeParse({
        ...perfil,
        lists: [{ name: 'Con portada', items: [{ ...entrada, portada: 'x' }] }],
      }).success,
    ).toBe(false)
  })

  test('una entrada exige proveedor, referencia y título', () => {
    expect(
      profileExportSchema.safeParse({
        ...perfil,
        favorites: [{ providerId: 'fuente-ejemplo', ref: 'titulo-1' }],
      }).success,
    ).toBe(false)
  })

  test('no admite secretos ni campos que no se exportan', () => {
    expect(
      profileExportSchema.safeParse({ ...perfil, tmdbApiKey: '0123456789abcdef' }).success,
    ).toBe(false)
    expect(
      profileExportSchema.safeParse({
        ...perfil,
        favorites: [{ ...entrada, coverUrl: 'https://ejemplo.test/portada.jpg' }],
      }).success,
    ).toBe(false)
  })
})

describe('profileImportResponseSchema', () => {
  test('cuenta las marcas, las listas y los omitidos', () => {
    expect(
      profileImportResponseSchema.safeParse({
        favorites: 3,
        watched: 1,
        planToWatch: 0,
        lists: 2,
        listItems: 4,
        skipped: 2,
      }).success,
    ).toBe(true)
  })

  test('un recuento negativo no describe una importación', () => {
    expect(
      profileImportResponseSchema.safeParse({
        favorites: -1,
        watched: 0,
        planToWatch: 0,
        lists: 0,
        listItems: 0,
        skipped: 0,
      }).success,
    ).toBe(false)
  })
})

describe('las listas personalizadas', () => {
  const resumen = {
    id: 1,
    name: 'Con amigos',
    itemCount: 2,
    updatedAt: '2026-12-21T10:00:00.000Z',
  }

  test('el resumen acepta contains y lo rechaza como texto', () => {
    expect(userListSummarySchema.safeParse(resumen).success).toBe(true)
    expect(userListSummarySchema.safeParse({ ...resumen, contains: true }).success).toBe(true)
    expect(userListSummarySchema.safeParse({ ...resumen, contains: 'sí' }).success).toBe(false)
  })

  test('el nombre se recorta y no puede quedar vacío ni pasar de 60', () => {
    expect(userListRequestSchema.parse({ name: '  Con amigos  ' })).toEqual({ name: 'Con amigos' })
    expect(userListRequestSchema.safeParse({ name: '   ' }).success).toBe(false)
    expect(userListRequestSchema.safeParse({ name: 'x'.repeat(61) }).success).toBe(false)
    expect(userListRequestSchema.safeParse({ name: 'x'.repeat(60) }).success).toBe(true)
    expect(userListRequestSchema.safeParse({ name: 'Con amigos', id: 3 }).success).toBe(false)
  })

  test('la pertenencia lleva la referencia y nada más', () => {
    expect(
      userListAddItemRequestSchema.safeParse({
        ref: { providerId: 'fuente-ejemplo', value: 'titulo-1' },
      }).success,
    ).toBe(true)
    expect(userListAddItemRequestSchema.safeParse({ animeRef: {} }).success).toBe(false)
  })
})

describe('profileResponseSchema', () => {
  const resumen = { ref: { providerId: 'fuente-ejemplo', value: 'titulo-1' }, title: 'Un título' }
  const vacio = { items: [], page: 1, hasMore: false }

  test('acepta un perfil entero, con las cuatro listas vacías', () => {
    expect(
      profileResponseSchema.safeParse({
        favorites: [],
        watched: [],
        planToWatch: [],
        history: vacio,
      }).success,
    ).toBe(true)
  })

  test('exige las cuatro secciones: un perfil sin historial no describe el estado del usuario', () => {
    expect(
      profileResponseSchema.safeParse({ favorites: [], watched: [], planToWatch: [] }).success,
    ).toBe(false)
  })

  test('acepta las tres marcas con su tarjeta y el historial con su página', () => {
    expect(
      profileResponseSchema.safeParse({
        favorites: [resumen],
        watched: [resumen],
        planToWatch: [resumen],
        history: { items: [VISIONADO], page: 1, hasMore: false },
      }).success,
    ).toBe(true)
  })
})
