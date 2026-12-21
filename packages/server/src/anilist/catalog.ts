/**
 * La caché delante de AniList: qué se pide, cuándo se reutiliza y qué se sirve
 * cuando el tercero no contesta.
 *
 * Es el mismo patrón que el resto de lecturas del proyecto, con una diferencia
 * declarada: aquí no hay `readThrough` ni revalidación de fondo porque no hay un
 * proveedor detrás al que revalidar. La regla es más simple y se lee en un sitio:
 *
 * - Dentro del TTL, la caché manda y no se sale a la red.
 * - Vencida, se pide otra vez **y se espera**: es una lectura de un dato que la
 *   pantalla está enseñando.
 * - Si la petición falla, se sirve lo viejo antes que nada. Una fila de la home
 *   no se vacía porque un tercero esté caído, y el 429 de AniList no puede
 *   convertirse en una pantalla en blanco.
 * - Nada se pide «por si acaso»: cada consulta responde a algo que se está
 *   pintando. Sus términos de uso prohíben el `hoarding` y esto no es un espejo.
 *
 * Las tres lecturas de lista van con **una sola petición en vuelo por clave**: dos
 * pantallas pidiendo el top a la vez comparten la respuesta, y el presupuesto del
 * cliente deja de gastarse dos veces en lo mismo.
 */

import type { CatalogStore } from '@rona/catalog-store'
import { isStale, TTL_SECONDS } from '@rona/catalog-store'
import {
  type AniListAiringEntry,
  type AniListEntry,
  type AniListImageKind,
  type AppError,
  anilistAiringEntrySchema,
  anilistEntrySchema,
  anilistGenre,
  err,
  genreTerm,
  kindOfFormat,
  type LocalWork,
  type Logger,
  type MediaFormat,
  namesOf,
  normalizeQuery,
  normalizeTerm,
  ok,
  type ProviderRef,
  pickAniListMatch,
  type Result,
  sameAniListWork,
} from '@rona/core'
import type { z } from 'zod'
import type { AniListClient, AniListOutcome } from './client'
import {
  airingPageSchema,
  crossSchema,
  mediaOfAlias,
  mediaPageSchema,
  mediaPagesSchema,
  type RawMedia,
  type RelatedEntry,
  relatedEntrySchema,
  relationsSchema,
  type StreamingEpisode,
  streamingEpisodeSchema,
  streamingEpisodesSchema,
  type studioPageSchema,
  type studioSchema,
  studiosOf,
  toAiringEntry,
  toEntry,
  toRelatedEntries,
  toStreamingEpisodes,
} from './entries'
import {
  AIRED_QUERY,
  AIRING_QUERY,
  crossQuery,
  matchQuery,
  moviesByYearQuery,
  moviesReleasedQuery,
  RELATED_QUERY,
  STREAMING_EPISODES_QUERY,
  top100Query,
  topQuery,
  trendingQuery,
} from './queries'

/** Los formatos seriados de AniList. Un OVA o un especial son series al navegar. */
const FORMATOS_SERIE = ['TV', 'TV_SHORT', 'SPECIAL', 'OVA', 'ONA'] as const
/** La película. Es el único formato que no es una serie. */
const FORMATO_PELICULA = 'MOVIE'

/** El tope que admite AniList por página. */
const PER_PAGE = 50
/** Lo que se enseña del top: diez puestos y «mostrar más». */
export const TOP_LIMIT = 30
/** Las obras que devuelve el top 100 por puntuación de AniList. */
export const TOP100_LIMIT = 100
/** La ventana de lo recién emitido. */
export const RECENT_DAYS = 3
/** La ventana de los estrenos recientes de películas, hacia atrás. */
export const MOVIE_RELEASED_DAYS = 365
/** Las obras que caben en una consulta de búsqueda. */
export const MATCH_BATCH = 8
/** Lo que se mira de la base al emparejar una obra: el prefiltro ya descarta. */
const LOCAL_SCAN_LIMIT = 200

/**
 * Lo que se enseña de la búsqueda cruzada: una fila de la rejilla, no el catálogo
 * del estudio. De un estudio con sesenta obras se pintan las más populares y la
 * pieza dice cuántas hay; traerlas todas sería el espejo que los términos de uso
 * de AniList prohíben.
 */
export const CROSS_LIMIT = 24

/**
 * Los formatos que se le piden a AniList para el formato pedido.
 *
 * Sin formato —«Todo»— se piden los seis: la pestaña de anime incluye sus
 * películas, que es el arreglo de este cambio. Con formato manda él:
 * `series` pide los cinco seriados y `movie` la película.
 */
export function formatosDe(format: MediaFormat | undefined): readonly string[] {
  if (format === 'movie') return [FORMATO_PELICULA]
  if (format === 'series') return FORMATOS_SERIE

  return [...FORMATOS_SERIE, FORMATO_PELICULA]
}

/**
 * El eje del formato en las claves de caché: sin él, «todos».
 *
 * T372 retiró la familia: AniList siempre fue sólo de anime, así que ya no hay
 * una segunda dimensión que separar en la clave.
 */
function ejeDeFormato(format: MediaFormat | undefined): string {
  return format ?? 'all'
}

/**
 * Los estudios que se miran de un término.
 *
 * `Page.studios(search:)` es una búsqueda por nombre: tres es lo que se necesita para
 * que un nombre exacto esté entre los primeros sin traer media docena de estudios que
 * sólo se parecen. Cada uno cuesta una conexión de obras en la misma petición.
 */
const ESTUDIOS_A_MIRAR = 3

/**
 * Las obras que se piden de cada estudio.
 *
 * Veinticinco es el tope que admite `Studio.media`, y **no se puede filtrar por mitad
 * en la consulta** —la conexión no acepta `format_in`—, así que se piden las más
 * populares y `crossEntries` descarta después lo que no es de la mitad pedida.
 */
const OBRAS_POR_ESTUDIO = 25

export interface AniListMatchRequest {
  /** La clave de la caché: el título normalizado y su año. */
  readonly key: string
  readonly local: LocalWork
}

/**
 * La clave con la que se cachea un emparejamiento.
 *
 * El título normalizado y el año: dos obras homónimas de años distintos son dos
 * obras, y la misma obra del mismo año es la misma aunque una fuente la llame con
 * mayúsculas y otra sin ellas. La normalización es la de la búsqueda —recorte,
 * minúsculas, NFC—, no una tercera inventada.
 */
export function matchKey(title: string, year: number | undefined): string {
  return `${normalizeQuery(title)}|${year ?? ''}`
}

export interface AniListCatalogOptions {
  readonly store: CatalogStore
  readonly client: AniListClient
  readonly logger?: Logger | undefined
  readonly now?: (() => number) | undefined
}

export interface AniListCatalog {
  /**
   * El ranking de anime, con el formato que se pida.
   *
   * AniList sólo sirve anime, así que la lista siempre es suya. Sin formato se
   * piden series y películas, que es lo que la pantalla enseña con «Todo».
   *
   * `adultAllowed` decide si la consulta filtra, y **la clave de caché lleva ese
   * eje**: encender el interruptor pide otra cosa, y servir la lista del estado
   * anterior hasta que venza el TTL haría que pareciera roto media hora.
   */
  top(
    format: MediaFormat | undefined,
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListEntry[], AppError>>
  /**
   * El top 100 de AniList por puntuación (`SCORE_DESC`), en orden.
   *
   * Son dos páginas de 50 pedidas con dos alias en una sola petición, porque
   * AniList no admite más de 50 por página. Caché de un día y eje de adultos
   * en la clave, como `top`.
   */
  top100(
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListEntry[], AppError>>
  /**
   * Lo que es tendencia en AniList ahora (`TRENDING_DESC`), hasta `TOP_LIMIT`.
   *
   * Caché de un día: es la fila que más se mueve de las tres, pero se sirve
   * como escaparate y no se vuelve a pedir a AniList en cada apertura.
   */
  trending(
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListEntry[], AppError>>
  /**
   * Las películas del año en curso por popularidad (`POPULARITY_DESC`), hasta
   * `TOP_LIMIT`. Solo las ya terminadas: las anunciadas para más adelante no las
   * ha visto nadie todavía.
   */
  movies(
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListEntry[], AppError>>
  /**
   * La búsqueda cruzada: lo que AniList tiene de un término como estudio y como
   * género, en una sola lista y sin repetir.
   *
   * Es la mitad que las fuentes no pueden contestar: ninguna busca por estudio ni
   * por género, así que una búsqueda de «ufotable» sólo podía devolver lo que ya
   * estuviera cacheado. El género se resuelve con `anilistGenre`, que traduce el
   * nombre en español al de su lista cerrada; si el término no es un género, la
   * consulta se hace sólo por estudio.
   *
   * Lista vacía es una respuesta —no hay nada con ese nombre— y un fallo del
   * tercero no es un error de la pantalla: la búsqueda sigue con lo local y con
   * los proveedores.
   */
  cross(
    term: string,
    format: MediaFormat | undefined,
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListEntry[], AppError>>
  /**
   * La parrilla de emisión.
   *
   * Sólo la contesta AniList y sólo para series de anime: una película no tiene
   * parrilla, así que devuelve la lista vacía **sin consultar**.
   */
  airing(
    format: MediaFormat | undefined,
    days: number,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListAiringEntry[], AppError>>
  /**
   * Lo recién emitido. La mitad de anime no se puede filtrar en la consulta
   * —`airingSchedules` no acepta `isAdult`—, así que su caché se comparte entre los
   * dos estados y el descarte lo hace la ruta. La de películas sí lleva el eje.
   */
  recent(
    format: MediaFormat | undefined,
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly AniListAiringEntry[], AppError>>
  /**
   * Empareja una obra con AniList, **sin filtrar**: preguntar es la única forma de
   * saber que una obra es para adultos. `adultAllowed` decide si su entrada se
   * guarda; con el interruptor apagado, de una obra marcada queda sólo la marca de
   * su referencia.
   */
  match(
    request: AniListMatchRequest,
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<Result<AniListEntry | null, AppError>>
  matchMany(
    requests: readonly AniListMatchRequest[],
    adultAllowed: boolean,
    signal?: AbortSignal | undefined,
  ): Promise<ReadonlyMap<string, AniListEntry | null>>
  /**
   * Las relaciones de una obra, por su id de AniList.
   *
   * Lista vacía es una respuesta: la obra no tiene secuelas ni precuelas que
   * enseñar. Un fallo del tercero sólo es un error si no hay nada cacheado.
   */
  related(
    mediaId: number,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly RelatedEntry[], AppError>>
  /** Las obras de estas listas que la base ya conoce, por id de AniList. */
  localRefs(entries: readonly AniListEntry[]): Promise<ReadonlyMap<number, ProviderRef>>
  image(mediaId: number, kind: AniListImageKind): Promise<string | undefined>
  /**
   * Las miniaturas de episodio que AniList publica para una obra.
   *
   * Lista vacía es una respuesta: AniList no tiene `streamingEpisodes` para esa
   * obra. Es opcional en la ficha: sin miniaturas, cada episodio enseña su número.
   */
  streamingEpisodes(
    mediaId: number,
    signal?: AbortSignal | undefined,
  ): Promise<Result<readonly StreamingEpisode[], AppError>>
  /** La dirección de la miniatura de un episodio, si su obra ya está en la caché. */
  episodeImage(mediaId: number, number: number): Promise<string | undefined>
}

/**
 * Una lectura de caché que no puede tumbar la pantalla.
 *
 * El repositorio valida lo que guardó y **lanza** si no lo entiende —es su
 * contrato—, pero aquí una fila corrupta no puede convertirse en un 500: se trata
 * como si no estuviera, se vuelve a pedir y la escritura la reemplaza. Un dato
 * ilegible es un dato que falta, no un error que el usuario tenga que ver.
 */
async function leerSinRomper<T>(leer: () => Promise<T | null>): Promise<T | null> {
  try {
    return await leer()
  } catch {
    return null
  }
}

/** Una fecha de AniList: `AAAAMMDD`, que es lo que aceptan sus filtros. */
export function fuzzyDate(epochMs: number): number {
  const fecha = new Date(epochMs)

  return fecha.getUTCFullYear() * 10_000 + (fecha.getUTCMonth() + 1) * 100 + fecha.getUTCDate()
}

/** El día de un estreno de AniList, o nada si no lo dice entero. */
function releaseDate(startDate: {
  readonly year?: number | null | undefined
  readonly month?: number | null | undefined
  readonly day?: number | null | undefined
}): string | undefined {
  const { year, month, day } = startDate
  if (year === null || year === undefined) return undefined
  if (month === null || month === undefined) return undefined
  if (day === null || day === undefined) return undefined

  return new Date(Date.UTC(year, month - 1, day)).toISOString()
}

/** Las palabras con las que se prefiltra la base para una obra de AniList. */
function palabrasDe(entrada: AniListEntry): readonly string[] {
  // El romaji, el inglés y el **primer sinónimo**: es donde AniList pone el
  // nombre corto con el que las fuentes titulan la obra —«Danmachi» para
  // «Dungeon ni Deai wo Motomeru no wa Machigatteiru Darou ka»—, que es justo
  // el caso que el prefiltro tiene que dejar pasar para que el emparejamiento
  // ocurra.
  return [entrada.names.romaji, entrada.names.english, entrada.names.synonyms?.[0]]
    .filter((nombre): nombre is string => nombre !== undefined)
    .map((nombre) => nombre.split(' ')[0] ?? '')
    .filter((palabra) => palabra !== '')
}

/** Las obras que se guardan de una página, sin las que no se pueden pintar. */
function entriesOf(media: readonly RawMedia[]): readonly AniListEntry[] {
  return media.flatMap((una) => {
    const entrada = toEntry(una)

    return entrada === undefined ? [] : [entrada]
  })
}

/**
 * Una lectura de lista con caché y una sola petición en vuelo por clave.
 *
 * `imagenes` saca las obras del contenido para que la ruta de la imagen pueda
 * resolver sus portadas: una lista del top que no declare sus imágenes deja las
 * tarjetas sin poder pedirlas.
 */
async function cachedList<T>(
  options: {
    readonly store: CatalogStore
    readonly clave: string
    readonly schema: z.ZodType<T>
    readonly ttlS: number
    readonly now: number
    readonly enVuelo: Map<string, Promise<Result<readonly T[], AppError>>>
    readonly imagenes: (items: readonly T[]) => readonly AniListEntry[]
  },
  buscar: () => Promise<Result<readonly T[], AppError>>,
): Promise<Result<readonly T[], AppError>> {
  const guardado = await leerSinRomper(() =>
    options.store.readAniListList(options.clave, options.schema),
  )
  // La vigencia se mide con el TTL de hoy, no con el que quedó escrito en la fila:
  // subir un TTL en la política se aplica ya a lo cacheado, sin esperar a que
  // venza el plazo viejo ni tocar la caché guardada.
  const vigente =
    guardado !== null && !isStale(guardado.fetchedAt.getTime(), options.ttlS, options.now)

  if (vigente && guardado !== null) return ok(guardado.value)

  const enCurso = options.enVuelo.get(options.clave)
  if (enCurso !== undefined) return enCurso

  const promesa = (async (): Promise<Result<readonly T[], AppError>> => {
    const resultado = await buscar()

    if (!resultado.ok) {
      // Lo viejo antes que nada: un tercero caído no vacía una fila.
      if (guardado !== null) return ok(guardado.value)

      return resultado
    }

    await options.store.writeAniListList(options.clave, resultado.value, {
      ttlS: options.ttlS,
      images: options.imagenes(resultado.value),
    })

    return resultado
  })().finally(() => options.enVuelo.delete(options.clave))

  options.enVuelo.set(options.clave, promesa)

  return promesa
}

/** Una búsqueda por lotes, sin caché: eso lo lleva quien llama. */
async function searchBatch(
  client: AniListClient,
  lote: readonly AniListMatchRequest[],
  signal: AbortSignal | undefined,
): Promise<
  | { readonly ok: true; readonly encontrados: Map<string, AniListEntry | null> }
  | { readonly ok: false; readonly error: AppError }
> {
  const variables: Record<string, string> = {}
  lote.forEach((item, indice) => {
    variables[`q${indice}`] = item.local.names.title
  })

  const outcome: AniListOutcome<z.infer<typeof mediaPagesSchema>> = await client.query({
    key: `match:${lote.map((item) => item.key).join('|')}`,
    query: matchQuery(lote.length),
    variables,
    schema: mediaPagesSchema,
    signal,
  })

  if (!outcome.ok) return { ok: false, error: outcome.error }

  const encontrados = new Map<string, AniListEntry | null>()
  lote.forEach((item, indice) => {
    const pagina = outcome.value[`t${indice}`]
    const candidatas = pagina === undefined ? [] : entriesOf(mediaOfAlias(pagina))
    const elegida = pickAniListMatch(
      item.local.names,
      item.local.year,
      candidatas.flatMap((entrada) => {
        const kind = kindOfFormat(entrada.format ?? '')

        return [
          {
            id: entrada.id,
            names: entrada.names,
            ...(entrada.year === undefined ? {} : { year: entrada.year }),
            ...(kind === undefined ? {} : { kind }),
          },
        ]
      }),
    )

    encontrados.set(
      item.key,
      elegida === undefined
        ? null
        : (candidatas.find((entrada) => entrada.id === elegida.id) ?? null),
    )
  })

  return { ok: true, encontrados }
}

/**
 * El eje del interruptor, para las claves que dependen de él.
 *
 * Sin el eje, la lista pedida con un estado se sirve en el otro hasta que vence el
 * TTL, y el interruptor parece no hacer nada.
 */
function ejeDeAdultos(adultAllowed: boolean): 'all' | 'safe' {
  return adultAllowed ? 'all' : 'safe'
}

/**
 * Si la entrada emparejada se puede guardar.
 *
 * Con el interruptor apagado, de una obra marcada se guarda **sólo la marca de su
 * referencia** —lo hace la ruta, que es quien la conoce— y no la entrada: ni
 * portada, ni sinopsis, ni id de AniList. Así la caché no llega a tener lo que el
 * usuario ha pedido no ver, y la marca evita volver a preguntarlo.
 *
 * Un `null` siempre se guarda: «esta obra no está en AniList» es un dato, y sin él
 * cada carga de la home volvería a preguntar por lo que ya se sabe que no está.
 */
function seGuarda(media: AniListEntry | null, adultAllowed: boolean): boolean {
  return media === null || !media.adult || adultAllowed
}

/**
 * Los estudios que se miran de un término, con el del nombre exacto delante.
 *
 * `studios(search:)` es una búsqueda, no una igualdad: «Toei» devuelve «Toei Animation»
 * y «Toei Company». Si entre los que vuelven hay uno que se llama **exactamente** como
 * el término, se miran sólo sus obras —es el estudio que el usuario ha pedido, no la
 * familia de nombres que se le parecen—; si no hay ninguno exacto, se miran todos los
 * que la búsqueda devolvió, que es lo que AniList enseña al buscar ese nombre.
 *
 * La comparación es la de las categorías —sin diacríticos, minúsculas, espacios
 * colapsados—: un nombre de estudio no lleva marcador de temporada ni sinopsis, así que
 * la identidad de los títulos sería aquí una regla de más, pero «Acción» y «accion» no
 * pueden mirar estudios distintos.
 */
export function estudiosDe(
  pagina: z.infer<typeof studioPageSchema>,
  termino: string,
): readonly z.infer<typeof studioSchema>[] {
  const estudios = studiosOf(pagina)
  const buscado = normalizeTerm(termino)
  const exactos = estudios.filter((estudio) => normalizeTerm(estudio.name) === buscado)

  return exactos.length > 0 ? exactos : estudios
}

/**
 * Las piezas de la cruzada, filtradas y sin repetir.
 *
 * **El filtro va aquí y no sólo en la consulta** porque la conexión de obras de un
 * estudio no acepta `format_in` ni `isAdult`: de la lista del estudio llega lo que
 * AniList tenga, y sin mirarlo uno a uno la pestaña de películas enseñaría las series
 * del estudio y el interruptor de adultos no escondería nada. La lista del género, que
 * sí los lleva en la consulta, pasa por el mismo filtro: es idempotente y así hay una
 * sola regla en un solo sitio.
 *
 * El orden es el de llegada —primero el estudio, después el género— y se recorta al
 * tope: una obra que salga en las dos —un estudio que se llame como un género— es una
 * pieza.
 */
export function crossEntries(
  crudo: z.infer<typeof crossSchema>,
  opciones: {
    readonly termino: string
    readonly formatos: readonly string[]
    readonly adultAllowed: boolean
  },
): readonly AniListEntry[] {
  const delEstudio =
    crudo.porEstudio === undefined
      ? []
      : estudiosDe(crudo.porEstudio, opciones.termino).flatMap(
          (estudio) => estudio.media?.nodes ?? [],
        )
  const delGenero = crudo.porGenero === undefined ? [] : mediaOfAlias(crudo.porGenero)

  const vistas = new Set<number>()
  const entradas: AniListEntry[] = []

  for (const cruda of [...delEstudio, ...delGenero]) {
    const entrada = toEntry(cruda)
    if (entrada === undefined) continue
    if (vistas.has(entrada.id)) continue
    if (!opciones.adultAllowed && entrada.adult) continue
    // La mitad: una obra de un formato que no es el pedido no entra. `MUSIC` tampoco
    // —no es de ninguna mitad— y así no llega una pieza que la rejilla no sabe pintar.
    if (!opciones.formatos.includes(entrada.format ?? '')) continue

    vistas.add(entrada.id)
    entradas.push(entrada)
  }

  return entradas.slice(0, CROSS_LIMIT)
}

export function createAniListCatalog(options: AniListCatalogOptions): AniListCatalog {
  const { store, client } = options
  const ahora = options.now ?? Date.now

  const enVueloEntradas = new Map<string, Promise<Result<readonly AniListEntry[], AppError>>>()
  const enVueloParrilla = new Map<
    string,
    Promise<Result<readonly AniListAiringEntry[], AppError>>
  >()
  const enVueloEmparejamiento = new Map<string, Promise<Result<AniListEntry | null, AppError>>>()
  // Las relaciones van con su propia lista en vuelo: abrir dos fichas de la misma
  // obra a la vez comparte la consulta, como el top y la parrilla.
  const enVueloRelaciones = new Map<string, Promise<Result<readonly RelatedEntry[], AppError>>>()
  const enVueloEpisodios = new Map<string, Promise<Result<readonly StreamingEpisode[], AppError>>>()

  const avisar = (mensaje: string, contexto: Readonly<Record<string, string | number>>): void => {
    options.logger?.warn(mensaje, contexto)
  }

  const listasDeObras = (items: readonly AniListEntry[]): readonly AniListEntry[] => items
  const listasDeCapitulos = (items: readonly AniListAiringEntry[]): readonly AniListEntry[] =>
    items.map((item) => item.media)

  async function top(
    format: MediaFormat | undefined,
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListEntry[], AppError>> {
    const clave = `top:${ejeDeFormato(format)}:${ejeDeAdultos(adultAllowed)}`

    return cachedList(
      {
        store,
        clave,
        schema: anilistEntrySchema,
        ttlS: TTL_SECONDS.anilistTop,
        now: ahora(),
        enVuelo: enVueloEntradas,
        imagenes: listasDeObras,
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: topQuery(adultAllowed),
          variables: { perPage: PER_PAGE, formatos: formatosDe(format) },
          schema: mediaPageSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        return ok(entriesOf(outcome.value.Page.media).slice(0, TOP_LIMIT))
      },
    )
  }

  /**
   * El top 100 por puntuación, con las dos páginas de AniList en una petición.
   *
   * Se piden dos alias -`p1`, `p2`- y se juntan en orden; la API los devuelve
   * aplanados (`{ p1: { media: [...] } }`), y por eso se leen con `mediaOfAlias`.
   * Se deduplica por id por si AniList repite una obra entre páginas mientras el
   * ranking se mueve, y se corta en cien.
   */
  async function top100(
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListEntry[], AppError>> {
    const clave = `top100:${ejeDeAdultos(adultAllowed)}`

    return cachedList(
      {
        store,
        clave,
        schema: anilistEntrySchema,
        ttlS: TTL_SECONDS.anilistTop100,
        now: ahora(),
        enVuelo: enVueloEntradas,
        imagenes: listasDeObras,
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: top100Query(adultAllowed),
          variables: {},
          schema: mediaPagesSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        const vistas = new Set<number>()
        const entradas: AniListEntry[] = []

        for (const cruda of [
          ...mediaOfAlias(outcome.value.p1 ?? {}),
          ...mediaOfAlias(outcome.value.p2 ?? {}),
        ]) {
          const entrada = toEntry(cruda)
          if (entrada === undefined || vistas.has(entrada.id)) continue

          vistas.add(entrada.id)
          entradas.push(entrada)
        }

        return ok(entradas.slice(0, TOP100_LIMIT))
      },
    )
  }

  /** Lo que es tendencia en AniList ahora mismo. */
  async function trending(
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListEntry[], AppError>> {
    const clave = `trending:${ejeDeAdultos(adultAllowed)}`

    return cachedList(
      {
        store,
        clave,
        schema: anilistEntrySchema,
        ttlS: TTL_SECONDS.anilistTrending,
        now: ahora(),
        enVuelo: enVueloEntradas,
        imagenes: listasDeObras,
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: trendingQuery(adultAllowed),
          variables: { perPage: PER_PAGE },
          schema: mediaPageSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        return ok(entriesOf(outcome.value.Page.media).slice(0, TOP_LIMIT))
      },
    )
  }

  /**
   * Las películas más populares del año en curso.
   *
   * El año entra en la clave de caché: el 1 de enero la fila cambia de año y la
   * lista del anterior no puede seguir sirviéndose un día más. Se calcula con el
   * reloj del catálogo -el mismo que usa la caché- para que las pruebas puedan
   * fijarlo.
   */
  async function movies(
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListEntry[], AppError>> {
    const anio = new Date(ahora()).getUTCFullYear()
    const clave = `movies:${anio}:${ejeDeAdultos(adultAllowed)}`

    return cachedList(
      {
        store,
        clave,
        schema: anilistEntrySchema,
        ttlS: TTL_SECONDS.anilistMovies,
        now: ahora(),
        enVuelo: enVueloEntradas,
        imagenes: listasDeObras,
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: moviesByYearQuery(adultAllowed),
          variables: { anio, perPage: PER_PAGE },
          schema: mediaPageSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        return ok(entriesOf(outcome.value.Page.media).slice(0, TOP_LIMIT))
      },
    )
  }

  /**
   * La búsqueda cruzada: las dos listas —estudio y género— en una sola lectura.
   *
   * La clave lleva el término **normalizado**, la mitad y el eje del interruptor:
   * dos personas buscando «Acción» y «acción» comparten consulta, y encender el
   * interruptor no sirve la lista del estado anterior.
   *
   * Un fallo se **avisa por el registro** y no sólo se devuelve: una consulta mal
   * formada la contesta AniList con un error, y sin la línea del registro la
   * búsqueda se queda sin su lista sin que nada lo diga. Pasó: la consulta pedía un
   * argumento que `Media` no tiene y el fallo era invisible desde la pantalla.
   */
  async function cross(
    term: string,
    format: MediaFormat | undefined,
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListEntry[], AppError>> {
    /*
      El término viaja plegado y sin la almohadilla del género: «#Acción»,
      «#accion» y «acción» son la misma categoría, tienen que compartir la clave
      de caché y no pueden encender dos entradas para lo mismo. A AniList se le
      pide además **sin tildes** en la parte del estudio, que es el otro eje de la
      misma consulta.
    */
    const buscado = normalizeTerm(genreTerm(term) ?? term)
    const genero = anilistGenre(buscado)
    const clave = `cross:${ejeDeAdultos(adultAllowed)}:${ejeDeFormato(format)}:${buscado}`
    const formatos = formatosDe(format)

    return cachedList(
      {
        store,
        clave,
        schema: anilistEntrySchema,
        ttlS: TTL_SECONDS.anilistSearch,
        now: ahora(),
        enVuelo: enVueloEntradas,
        imagenes: listasDeObras,
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: crossQuery(adultAllowed, genero),
          variables: {
            q: buscado,
            estudios: ESTUDIOS_A_MIRAR,
            porEstudio: OBRAS_POR_ESTUDIO,
            ...(genero === undefined ? {} : { genero }),
            perPage: PER_PAGE,
            formatos: [...formatos],
          },
          schema: crossSchema,
          signal,
        })

        if (!outcome.ok) {
          avisar('no se pudo preguntar a AniList por el término', {
            termino: term,
            motivo: outcome.error.message,
          })

          return err(outcome.error)
        }

        return ok(crossEntries(outcome.value, { termino: buscado, formatos, adultAllowed }))
      },
    )
  }

  async function airing(
    format: MediaFormat | undefined,
    days: number,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListAiringEntry[], AppError>> {
    // Una película no tiene parrilla: la respuesta es vacía y no se gasta la
    // consulta.
    if (format === 'movie') return ok([])

    const ventana = days
    const clave = `airing:${ejeDeFormato(format)}:${ventana}`
    const desde = ahora()
    const hasta = desde + ventana * 86_400_000

    return cachedList(
      {
        store,
        clave,
        schema: anilistAiringEntrySchema,
        ttlS: TTL_SECONDS.anilistSchedule,
        now: ahora(),
        enVuelo: enVueloParrilla,
        imagenes: listasDeCapitulos,
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: AIRING_QUERY,
          variables: {
            desde: Math.floor(desde / 1000),
            hasta: Math.floor(hasta / 1000),
            perPage: PER_PAGE,
          },
          schema: airingPageSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        return ok(
          outcome.value.Page.airingSchedules.flatMap((capitulo) => {
            const entrada = toAiringEntry(capitulo)

            return entrada === undefined ? [] : [entrada]
          }),
        )
      },
    )
  }

  /**
   * Lo recién emitido, o los estrenos de películas, o las dos cosas.
   *
   * Con formato manda él: `movie` pide los estrenos —que se anuncian con el día
   * cuando lo traen y con el año cuando no— y `series` la emisión reciente. Sin
   * formato se piden las dos y se deduplican por obra: «Todo» en la pestaña Anime
   * significa series y películas, y una película que además se emitió no puede
   * salir dos veces.
   *
   * El eje de adultos sólo se lleva en la consulta de películas —`airingSchedules`
   * no acepta `isAdult`—, así que la de series comparte caché entre los dos
   * estados y el descarte lo hace la ruta que sirve.
   */
  async function recent(
    format: MediaFormat | undefined,
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<readonly AniListAiringEntry[], AppError>> {
    const conPeliculas = format !== 'series'
    const conSeries = format !== 'movie'
    const eje = conPeliculas ? `:${ejeDeAdultos(adultAllowed)}` : ''
    const clave = `recent:${ejeDeFormato(format)}${eje}`
    const hasta = ahora()
    const desde = hasta - RECENT_DAYS * 86_400_000

    return cachedList(
      {
        store,
        clave,
        schema: anilistAiringEntrySchema,
        ttlS: TTL_SECONDS.anilistSchedule,
        now: ahora(),
        enVuelo: enVueloParrilla,
        imagenes: listasDeCapitulos,
      },
      async () => {
        const [series, peliculas] = await Promise.all([
          conSeries ? leerEmisiones(hasta, desde, clave, signal) : Promise.resolve(ok([])),
          conPeliculas ? leerEstrenos(hasta, adultAllowed, clave, signal) : Promise.resolve(ok([])),
        ])

        if (!series.ok) return series
        if (!peliculas.ok) return peliculas
        if (format === 'series') return series
        if (format === 'movie') return peliculas

        // Sin formato, la película va delante —su fecha es la del estreno— y la
        // emisión que además sea la misma obra no se repite.
        const vistas = new Set<number>()
        const unidas: AniListAiringEntry[] = []

        for (const entrada of [...peliculas.value, ...series.value]) {
          if (vistas.has(entrada.media.id)) continue

          vistas.add(entrada.media.id)
          unidas.push(entrada)
        }

        return ok(unidas.slice(0, TOP_LIMIT))
      },
    )
  }

  /** La emisión reciente, de la parrilla que AniList publica por horas. */
  async function leerEmisiones(
    hasta: number,
    desde: number,
    clave: string,
    signal: AbortSignal | undefined,
  ): Promise<Result<readonly AniListAiringEntry[], AppError>> {
    const outcome = await client.query({
      key: `${clave}:series`,
      query: AIRED_QUERY,
      variables: {
        desde: Math.floor(desde / 1000),
        hasta: Math.floor(hasta / 1000),
        perPage: PER_PAGE,
      },
      schema: airingPageSchema,
      signal,
    })

    if (!outcome.ok) return err(outcome.error)

    return ok(
      outcome.value.Page.airingSchedules.flatMap((capitulo) => {
        const entrada = toAiringEntry(capitulo)

        return entrada === undefined ? [] : [entrada]
      }),
    )
  }

  /** Los estrenos de películas, con el día cuando lo traen y el año cuando no. */
  async function leerEstrenos(
    hasta: number,
    adultAllowed: boolean,
    clave: string,
    signal: AbortSignal | undefined,
  ): Promise<Result<readonly AniListAiringEntry[], AppError>> {
    const outcome = await client.query({
      key: `${clave}:movie`,
      query: moviesReleasedQuery(adultAllowed),
      variables: {
        desde: fuzzyDate(hasta - MOVIE_RELEASED_DAYS * 86_400_000),
        hasta: fuzzyDate(hasta),
        perPage: PER_PAGE,
      },
      schema: mediaPageSchema,
      signal,
    })

    if (!outcome.ok) return err(outcome.error)

    const estrenos = outcome.value.Page.media.flatMap((una) => {
      const entrada = toEntry(una)
      if (entrada === undefined) return []

      const fecha = releaseDate(una.startDate ?? {})
      const anio = una.startDate?.year

      return [
        {
          media: entrada,
          ...(fecha === undefined ? {} : { airingAt: fecha }),
          ...(anio === null || anio === undefined ? {} : { year: anio }),
        },
      ]
    })

    return ok(
      estrenos
        .sort((a, b) => Date.parse(b.airingAt ?? '') - Date.parse(a.airingAt ?? ''))
        .slice(0, TOP_LIMIT),
    )
  }

  /**
   * Lo que la base ya conoce de estas obras, por su id de AniList.
   *
   * Una consulta por lectura —la misma de los relacionados— y la identidad de
   * siempre en memoria. La pieza que se enseña enlaza a una ficha de verdad
   * cuando la hay; si no, a la búsqueda, que es la salida honesta.
   *
   * Se piden las palabras de todas las obras en una sola consulta: una fila de la
   * vitrina puede llevar treinta títulos, y treinta consultas para pintar una fila
   * es justo lo que el spec del almacén prohíbe.
   */
  async function localRefs(
    entradas: readonly AniListEntry[],
  ): Promise<ReadonlyMap<number, ProviderRef>> {
    const palabras = entradas.flatMap((entrada) => palabrasDe(entrada))
    if (palabras.length === 0) return new Map()

    const candidatos = await store.listLocalCandidates(palabras, LOCAL_SCAN_LIMIT)
    const encontrados = new Map<number, ProviderRef>()

    for (const entrada of entradas) {
      let elegido: (typeof candidatos)[number] | undefined

      for (const fila of candidatos) {
        const nombres = namesOf({ title: fila.title, ref: fila.ref.value })
        if (!sameAniListWork(nombres, entrada.names)) continue

        // Entre las candidatas, la del año: dos obras homónimas de años distintos
        // son dos obras, y la tarjeta no puede abrir la del año que no es.
        if (elegido === undefined || fila.year === entrada.year) elegido = fila
        if (fila.year === entrada.year) break
      }

      if (elegido !== undefined) encontrados.set(entrada.id, elegido.ref)
    }

    return encontrados
  }

  /**
   * ¿La entrada guardada sirve para pedir saltos?
   *
   * Una fila escrita antes de que existiera `malId` no trae el campo: no se puede
   * distinguir «AniList no tiene ficha de MAL» de «nadie preguntó». Se vuelve a
   * pedir **una vez** —y la caché vieja queda de respaldo si la petición falla— en
   * vez de dar por vacíos los saltos de una obra que sí los tiene.
   */
  function conMalId(media: AniListEntry | null): boolean {
    return media === null || media.malId !== undefined
  }

  async function match(
    request: AniListMatchRequest,
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<Result<AniListEntry | null, AppError>> {
    const guardado = await leerSinRomper(() => store.readAniListMedia(request.key))
    if (guardado !== null && !guardado.stale && conMalId(guardado.value)) {
      return ok(guardado.value)
    }

    const enCurso = enVueloEmparejamiento.get(request.key)
    if (enCurso !== undefined) return enCurso

    const promesa = (async (): Promise<Result<AniListEntry | null, AppError>> => {
      const lote = await searchBatch(client, [request], signal)

      if (!lote.ok) {
        // El emparejamiento viejo, si lo hay: la ficha sigue enriqueciéndose.
        return guardado === null ? err(lote.error) : ok(guardado.value)
      }

      const media = lote.encontrados.get(request.key) ?? null
      if (seGuarda(media, adultAllowed)) await store.writeAniListMedia(request.key, media)

      return ok(media)
    })().finally(() => enVueloEmparejamiento.delete(request.key))

    enVueloEmparejamiento.set(request.key, promesa)

    return promesa
  }

  async function matchMany(
    requests: readonly AniListMatchRequest[],
    adultAllowed: boolean,
    signal?: AbortSignal,
  ): Promise<ReadonlyMap<string, AniListEntry | null>> {
    const encontrados = new Map<string, AniListEntry | null>()
    const viejos = new Map<string, AniListEntry | null>()
    const porBuscar: AniListMatchRequest[] = []

    const vistos = new Set<string>()
    for (const request of requests) {
      if (vistos.has(request.key)) continue

      vistos.add(request.key)
      const guardado = await leerSinRomper(() => store.readAniListMedia(request.key))
      if (guardado !== null && !guardado.stale && conMalId(guardado.value)) {
        encontrados.set(request.key, guardado.value)
        continue
      }
      if (guardado !== null) viejos.set(request.key, guardado.value)

      porBuscar.push(request)
    }

    for (let inicio = 0; inicio < porBuscar.length; inicio += MATCH_BATCH) {
      const lote = porBuscar.slice(inicio, inicio + MATCH_BATCH)
      const resultado = await searchBatch(client, lote, signal)

      if (!resultado.ok) {
        avisar('no se pudo emparejar un lote con AniList', {
          obras: lote.length,
          motivo: resultado.error.message,
        })
        for (const item of lote) encontrados.set(item.key, viejos.get(item.key) ?? null)
        continue
      }

      for (const item of lote) {
        const media = resultado.encontrados.get(item.key) ?? null
        encontrados.set(item.key, media)
        if (seGuarda(media, adultAllowed)) await store.writeAniListMedia(item.key, media)
      }
    }

    return encontrados
  }

  /**
   * Las relaciones de una obra.
   *
   * La clave es el id de AniList y no el título local: la misma obra en dos
   * fuentes es la misma consulta, y el emparejamiento ya la resolvió antes.
   */
  async function related(
    mediaId: number,
    signal?: AbortSignal,
  ): Promise<Result<readonly RelatedEntry[], AppError>> {
    const clave = `related:${mediaId}`

    return cachedList(
      {
        store,
        clave,
        schema: relatedEntrySchema,
        ttlS: TTL_SECONDS.anilistRelated,
        now: ahora(),
        enVuelo: enVueloRelaciones,
        // La media entera entra en la caché de imágenes: sin ella, la ruta de la
        // portada no tendría con qué resolver la de una secuela.
        imagenes: (items) => items.map((item) => item.media),
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: RELATED_QUERY,
          variables: { id: mediaId },
          schema: relationsSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        return ok(toRelatedEntries(outcome.value))
      },
    )
  }

  /** La clave de caché de las miniaturas de episodio de una obra. */
  const claveEpisodios = (mediaId: number): string => `streaming:${mediaId}`

  /**
   * Las miniaturas de episodio de una obra, con la misma caché que las relaciones.
   *
   * Se guardan como lista de `{ number, thumbnailUrl }`; la ruta de la imagen lee
   * de esa lista y nunca sale a AniList a resolver una dirección.
   */
  async function streamingEpisodes(
    mediaId: number,
    signal?: AbortSignal,
  ): Promise<Result<readonly StreamingEpisode[], AppError>> {
    const clave = claveEpisodios(mediaId)

    return cachedList(
      {
        store,
        clave,
        schema: streamingEpisodeSchema,
        ttlS: TTL_SECONDS.anilistRelated,
        now: ahora(),
        enVuelo: enVueloEpisodios,
        imagenes: () => [],
      },
      async () => {
        const outcome = await client.query({
          key: clave,
          query: STREAMING_EPISODES_QUERY,
          variables: { id: mediaId },
          schema: streamingEpisodesSchema,
          signal,
        })

        if (!outcome.ok) return err(outcome.error)

        return ok(toStreamingEpisodes(outcome.value))
      },
    )
  }

  return {
    top,
    top100,
    trending,
    movies,
    cross,
    airing,
    recent,
    match,
    matchMany,
    related,
    localRefs,
    async image(mediaId, kind) {
      return store.readAniListImage(mediaId, kind)
    },
    streamingEpisodes,
    async episodeImage(mediaId, number) {
      const guardado = await leerSinRomper(() =>
        store.readAniListList(claveEpisodios(mediaId), streamingEpisodeSchema),
      )

      return guardado?.value.find((episodio) => episodio.number === number)?.thumbnailUrl
    },
  }
}
