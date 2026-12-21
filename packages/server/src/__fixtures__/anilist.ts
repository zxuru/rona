/**
 * Un AniList de mentira para las pruebas del servidor.
 *
 * Vive en `__fixtures__` porque lo usan tres: el cliente, el catálogo con su
 * caché y las rutas. Un doble escrito tres veces se separa, y el tercero
 * devolvería una forma distinta de la que el cliente valida.
 *
 * No sale a la red: contesta al POST de GraphQL mirando qué consulta es —el top,
 * la parrilla, lo recién emitido, el lote de búsqueda, la cruzada de estudio y
 * género— y devuelve la obra de cada caso con **nombres reales**, que es lo que
 * hace que las pruebas de emparejamiento midan la identidad de verdad y no una
 * cadena inventada.
 *
 * Los `calls` guardan la consulta y las variables de cada petición: es lo que
 * permite comprobar que la caché evita la segunda y que el lote va en una sola.
 */

import type { FetchLike } from '@rona/media-proxy'
import { ANILIST_IMAGE_HOSTS } from '../anilist/client'
import { isStreamingThumbnailUrl } from '../anilist/entries'

/** Una obra cruda de AniList, con lo que la aplicación lee. */
export interface RawMediaFixture {
  readonly id: number
  readonly romaji: string
  readonly english?: string
  readonly native?: string
  readonly synonyms?: readonly string[]
  readonly format?: string
  readonly status?: string
  readonly year?: number
  /** Si la obra es para adultos. Por defecto no: es el caso corriente. */
  readonly isAdult?: boolean
  readonly episodes?: number
  readonly duration?: number
  readonly score?: number
  readonly description?: string
  readonly genres?: readonly string[]
  readonly studios?: readonly string[]
  readonly cover?: string
  readonly banner?: string
  readonly siteUrl?: string
  /** La portada apunta a un host que no es el de AniList: el caso hostil. */
  readonly coverFuera?: boolean
}

export interface AniListCall {
  readonly query: string
  readonly variables: Readonly<Record<string, unknown>>
}

export interface FakeAniList {
  readonly impl: FetchLike
  readonly calls: readonly AniListCall[]
  /** Las peticiones a su CDN de imágenes, en orden. */
  readonly images: readonly string[]
}

/** El estado por defecto de una obra de prueba, en la forma de la API. */
export function mediaJson(media: RawMediaFixture): Record<string, unknown> {
  return {
    id: media.id,
    title: {
      romaji: media.romaji,
      english: media.english ?? null,
      native: media.native ?? null,
    },
    synonyms: media.synonyms ?? [],
    format: media.format ?? 'TV',
    status: media.status ?? 'FINISHED',
    isAdult: media.isAdult ?? false,
    startDate: { year: media.year ?? 2019, month: 4, day: 6 },
    episodes: media.episodes ?? 12,
    duration: media.duration ?? 24,
    averageScore: media.score ?? 80,
    description: media.description ?? 'Una sinopsis<br>con <i>etiquetas</i> y &amp; entidades.',
    genres: media.genres ?? ['Acción'],
    studios: { nodes: (media.studios ?? ['Estudio Cobre']).map((name) => ({ name })) },
    coverImage: {
      extraLarge:
        media.cover ??
        (media.coverFuera === true
          ? 'https://ejemplo.invalid/portada.jpg'
          : `https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx${media.id}-abc.jpg`),
      large: null,
    },
    bannerImage:
      media.banner ?? `https://s4.anilist.co/file/anilistcdn/media/anime/banner/${media.id}.jpg`,
    siteUrl: media.siteUrl ?? `https://anilist.co/anime/${media.id}`,
    nextAiringEpisode: null,
  }
}

export interface AniListFixture {
  /** El top, en orden. */
  readonly top?: readonly RawMediaFixture[]
  /** El top 100 por puntuación, en orden: el doble lo parte en p1 y p2 como AniList. */
  readonly top100?: readonly RawMediaFixture[]
  /** Lo que AniList tiene como tendencia ahora (`TRENDING_DESC`). */
  readonly trending?: readonly RawMediaFixture[]
  /** Las películas del año en curso por popularidad (`seasonYear`). */
  readonly movies?: readonly RawMediaFixture[]
  /** La parrilla: el capítulo que sale. */
  readonly airing?: readonly {
    readonly media: RawMediaFixture
    readonly episode: number
    readonly airingAt: number
  }[]
  /** Lo recién emitido. */
  readonly recent?: readonly {
    readonly media: RawMediaFixture
    readonly episode: number
    readonly airingAt: number
  }[]
  /** Lo que devuelve cada búsqueda, por el título con el que se preguntó. */
  readonly search?: Readonly<Record<string, readonly RawMediaFixture[]>>
  /**
   * Lo que devuelve la búsqueda cruzada: los estudios y la lista del género.
   *
   * Los estudios se declaran **con su nombre**, porque la consulta los busca por nombre
   * y cada uno publica su conexión de obras: es lo que deja medir que se miran las obras
   * del estudio que se ha pedido y no las de otro que se le parezca. Las dos listas van
   * en la misma consulta y con alias propios, así que el doble las contesta por separado
   * y el alias del género **sólo aparece cuando el término es un género**.
   */
  readonly cross?: {
    readonly studios?: readonly {
      readonly name: string
      readonly media: readonly RawMediaFixture[]
    }[]
    readonly genre?: readonly RawMediaFixture[]
  }
  /**
   * Las relaciones de cada obra, por su id de AniList.
   *
   * El tipo llega con el nombre que publica la API —`SEQUEL`, `SOURCE`— y no con
   * el del dominio: es lo que hace que la prueba mida el filtro de verdad y no
   * una traducción que el doble ya hizo.
   */
  readonly relations?: Readonly<
    Record<number, readonly { readonly relation: string; readonly media: RawMediaFixture }[]>
  >
  /** Los episodios en streaming de cada obra, por su id de AniList (lo que publica `streamingEpisodes`). */
  readonly streamingEpisodes?: Readonly<
    Record<
      number,
      readonly { readonly title: string; readonly thumbnail: string; readonly site?: string }[]
    >
  >
  /**
   * Estado exacto por consulta que contenga este texto.
   *
   * Va **sin `readonly`** a propósito: una prueba necesita que la primera
   * lectura funcione y la segunda falle —con la caché vencida de por medio—, y
   * eso se hace cambiando el fixture en mitad de la prueba.
   */
  status?: Readonly<Record<string, number>>
  /** Cabeceras extra por consulta que contenga este texto. Igual de mutable. */
  headers?: Readonly<Record<string, Readonly<Record<string, string>>>>
}

export function fakeAniList(fixture: AniListFixture = {}): FakeAniList {
  const calls: AniListCall[] = []
  const images: string[] = []

  const impl: FetchLike = async (input, init) => {
    // Su CDN de imágenes: un JPEG mínimo, para que la ruta de la imagen tenga
    // algo que servir sin salir a la red.
    if (
      ANILIST_IMAGE_HOSTS.some((host) => input.includes(`//${host}/`)) ||
      isStreamingThumbnailUrl(input)
    ) {
      images.push(input)

      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': '4' },
      })
    }

    const cuerpo = typeof init.body === 'string' ? init.body : '{}'
    const peticion = JSON.parse(cuerpo) as {
      query?: unknown
      variables?: unknown
    }
    const query = typeof peticion.query === 'string' ? peticion.query : ''
    const variables =
      typeof peticion.variables === 'object' && peticion.variables !== null
        ? (peticion.variables as Readonly<Record<string, unknown>>)
        : {}

    calls.push({ query, variables })

    /**
     * Un argumento que `Media` no tiene se contesta como lo contesta AniList: con un
     * error de validación.
     *
     * Es la lección de este doble y va escrita aquí: aceptaba `media(studio:)`, que no
     * existe —los filtros de `Media` son `genre`, `tag`, `search`, `licensedBy`…—, y con
     * eso la prueba pasaba mientras la consulta de verdad fallaba contra la API: AniList
     * devolvía el error de la consulta **entera** y con él caía también la lista del
     * género que viajaba al lado. Un doble más cómodo esconde el fallo que luego aparece
     * en vivo.
     */
    if (/media\([^)]*\bstudio\s*:/s.test(query)) {
      return Response.json({
        errors: [{ message: 'Cannot query field "studio" on type "Media".' }],
      })
    }

    for (const [marca, status] of Object.entries(fixture.status ?? {})) {
      if (query.includes(marca)) {
        const headers = fixture.headers?.[marca] ?? {}

        return new Response('{}', { status, headers })
      }
    }

    // Las miniaturas de episodio de una obra, por su id.
    if (query.includes('streamingEpisodes {')) {
      const id = typeof variables.id === 'number' ? variables.id : Number(variables.id)

      return Response.json({
        data: {
          Media: { id, streamingEpisodes: fixture.streamingEpisodes?.[id] ?? [] },
        },
      })
    }

    // Las relaciones de una obra, por su id.
    if (query.includes('relations {')) {
      const id = typeof variables.id === 'number' ? variables.id : Number(variables.id)
      const edges = (fixture.relations?.[id] ?? []).map((arista) => ({
        relationType: arista.relation,
        node: mediaJson(arista.media),
      }))

      return Response.json({ data: { Media: { relations: { edges } } } })
    }

    /**
     * La búsqueda cruzada: una página por alias.
     *
     * La del estudio devuelve `studios` con las obras de cada uno —la forma que publica
     * la API para `Page.studios`, con el nodo `Page` aplanado bajo el alias— y **no**
     * admite que se le pida el filtro de la mitad: la conexión de obras de un estudio no
     * tiene `format_in`, y por eso lo que devuelve aquí puede ser de cualquier formato.
     * Es lo que deja medir que el filtro se aplica después.
     *
     * El alias del género **sólo está cuando el término lo es** —la consulta lo omite a
     * propósito, porque un `genre:` que no está en la lista de AniList devuelve un error
     * y no una lista vacía—, así que el doble tampoco lo publica: devolverlo siempre
     * escondería que la consulta lo pide cuando no debe.
     */
    if (query.includes('porEstudio: Page(')) {
      const paginas: Record<string, unknown> = {
        porEstudio: {
          studios: (fixture.cross?.studios ?? []).map((estudio) => ({
            name: estudio.name,
            media: { nodes: estudio.media.map((una) => mediaJson(una)) },
          })),
        },
      }
      if (variables.genero !== undefined) {
        paginas.porGenero = { media: (fixture.cross?.genre ?? []).map((una) => mediaJson(una)) }
      }

      return Response.json({ data: paginas })
    }

    // El lote de búsqueda: una página por alias, con lo que el fixture tenga para
    // el título que se preguntó en esa variable.
    if (/t0: Page\(/.test(query)) {
      const paginas: Record<string, unknown> = {}

      for (const [clave, valor] of Object.entries(variables)) {
        if (!clave.startsWith('q') || typeof valor !== 'string') continue

        const indice = clave.slice(1)
        const media = fixture.search?.[valor] ?? []

        // AniList **aplana** la página de un alias: `t0: { media: […] }` y no
        // `t0: { Page: { media: […] } }`. El doble devuelve lo que devuelve la
        // API de verdad —medido—, porque un doble más cómodo esconde el fallo
        // que luego aparece en vivo.
        paginas[`t${indice}`] = { media: media.map((una) => mediaJson(una)) }
      }

      return Response.json({ data: paginas })
    }

    // El top 100: dos alias de la misma consulta, aplanados como los publica la API.
    if (query.includes('SCORE_DESC')) {
      const todas = fixture.top100 ?? []

      return Response.json({
        data: {
          p1: { media: todas.slice(0, 50).map((una) => mediaJson(una)) },
          p2: { media: todas.slice(50, 100).map((una) => mediaJson(una)) },
        },
      })
    }

    if (query.includes('sort: TRENDING_DESC')) {
      return Response.json({
        data: {
          Page: { media: (fixture.trending ?? []).map((una) => mediaJson(una)) },
        },
      })
    }

    // Las películas por año van antes que el resto de consultas con `[MOVIE]`,
    // que son los estrenos recientes y comparten el formato.
    if (query.includes('seasonYear:')) {
      return Response.json({
        data: {
          Page: { media: (fixture.movies ?? []).map((una) => mediaJson(una)) },
        },
      })
    }

    if (query.includes('airingSchedules')) {
      const emitidos = query.includes('TIME_DESC') ? (fixture.recent ?? []) : (fixture.airing ?? [])

      return Response.json({
        data: {
          Page: {
            airingSchedules: emitidos.map((cita) => ({
              episode: cita.episode,
              airingAt: cita.airingAt,
              media: mediaJson(cita.media),
            })),
          },
        },
      })
    }

    if (query.includes('format_in: [MOVIE]')) {
      const peliculas = fixture.airing?.map((cita) => cita.media) ?? []

      return Response.json({ data: { Page: { media: peliculas.map((una) => mediaJson(una)) } } })
    }

    return Response.json({
      data: { Page: { media: (fixture.top ?? []).map((una) => mediaJson(una)) } },
    })
  }

  return { impl, calls, images }
}
