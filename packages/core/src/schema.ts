/**
 * Schemas Zod del modelo de dominio.
 *
 * Este archivo es la fuente de verdad de las formas: los tipos de `models.ts`
 * se derivan de aquí, así que no pueden desincronizarse.
 *
 * Todos los objetos son estrictos: una clave desconocida es un rechazo, no algo
 * que se ignora en silencio. En una respuesta de proveedor, una clave de más es
 * o un error del plugin o un cambio de contrato, y en ambos casos conviene
 * enterarse.
 */

import { z } from 'zod'
import './zod-locale'

const HEADER_NAME = /^[A-Za-z0-9-]+$/
const CONTROL_CHARACTERS = /[\r\n\0]/

/** Esquemas de URL admitidos en cualquier dato que venga de un proveedor. */
const ALLOWED_URL_SCHEMES: readonly string[] = ['http:', 'https:']

const SPACE_CODE = 0x20
const DELETE_CODE = 0x7f

/**
 * Si la dirección lleva un espacio o un carácter de control.
 *
 * Un espacio o un carácter de control no se escribe en una URL: se codifica.
 * `new URL` los descarta o los normaliza, así que una cadena que los lleve **no
 * es la dirección que se va a pedir**. Validar una cosa y pedir otra es el
 * hueco que este esquema cierra. Se recorre la cadena en vez de usar una
 * expresión regular porque el linter del proyecto prohíbe los caracteres de
 * control literales dentro de un patrón.
 */
function hasBlankOrControl(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code <= SPACE_CODE || code === DELETE_CODE) return true
  }

  return false
}

/**
 * Autoridad explícita: al esquema le sigue `//`.
 *
 * Sin esto, `http:/x` pasa la validación y `new URL` lo convierte en
 * `http://x/`: la cadena guardada y la pedida nombran sitios distintos.
 */
const EXPLICIT_AUTHORITY = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//

/**
 * Dirección web, validada en el esquema.
 *
 * `z.string().min(1)` dejaba pasar `javascript:` o `data:`. La regla del
 * proyecto es que el esquema se valida **en la frontera**, y la frontera es
 * este archivo: si la comprobación viviera sólo en la interfaz, cualquier
 * consumidor nuevo de estos tipos —el reproductor, un exportador, un test—
 * volvería a abrir el agujero. Aquí se cierra para todos.
 *
 * Las credenciales se rechazan: `stream_cache` persiste la dirección, y unas
 * credenciales del upstream acabarían en disco en claro, que es lo que el
 * `Never` del catálogo prohíbe para los headers.
 */
export const httpUrlSchema = z
  .string()
  .min(1)
  .refine((value) => !hasBlankOrControl(value), {
    message: 'la dirección no admite espacios ni caracteres de control',
  })
  .refine((value) => EXPLICIT_AUTHORITY.test(value) && isWebUrl(value), {
    message: 'la dirección tiene que ser http o https, con host',
  })
  .refine((value) => !hasCredentials(value), {
    message: 'la dirección no admite usuario ni contraseña',
  })

function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return ALLOWED_URL_SCHEMES.includes(url.protocol) && url.host !== ''
  } catch {
    return false
  }
}

function hasCredentials(value: string): boolean {
  try {
    const url = new URL(value)
    return url.username !== '' || url.password !== ''
  } catch {
    return false
  }
}

/**
 * El vocabulario heredado de `capabilities.media`.
 *
 * **Se acepta y no se lee.** Era el eje anterior a las familias y T372 retiró los
 * dos: la aplicación sirve anime y películas de anime, y el formato (`series` /
 * `movie`) es la única partición. Se conserva en el schema porque un manifiesto
 * ya instalado que lo declare tiene que cargar —romper el arranque de un plugin
 * está prohibido por las restricciones del producto—, y el loader avisa de que
 * se ignora. Un plugin nuevo no lo necesita.
 */
export const providerMediaSchema = z.enum(['anime', 'movies', 'both'])

/** Cómo está contada una obra: una serie o una película. */
export const mediaFormatSchema = z.enum(['series', 'movie'])

/**
 * Lo que un proveedor dice saber hacer.
 *
 * Vive aquí y no en `provider-sdk` porque también cruza el HTTP: la interfaz
 * recibe las capacidades en `/api/providers`. Dos definiciones de la misma forma,
 * una para el plugin y otra para la respuesta, es exactamente el tipo de deriva
 * que no da error de compilación.
 */
export const providerCapabilitiesSchema = z.strictObject({
  search: z.boolean(),
  sub: z.boolean(),
  dub: z.boolean(),
  trending: z.boolean(),
  /**
   * El proveedor publica novedades que no dependen de una búsqueda.
   *
   * Con valor por defecto y no obligatorio: este schema es estricto y lo leen los
   * manifiestos de plugins **ya instalados**. Un campo requerido nuevo los
   * rechazaría a todos al cargar, por una función que su autor no pidió.
   */
  feed: z.boolean().default(false),
  /**
   * El proveedor sabe servir los episodios por páginas y de uno en uno.
   *
   * **Opcional y sin valor por defecto**, al revés que `feed`: con un valor por
   * defecto el campo pasaría a ser obligatorio en el tipo inferido y obligaría a
   * tocar cada literal de capacidades del repositorio —incluidos los de paquetes
   * que no tienen nada que ver— por una capacidad que sólo lee el selector de
   * episodios. Quien la necesita la comprueba con `=== true`. Añadido en T86.
   */
  episodePages: z.boolean().optional(),
  /**
   * El eje de familias retirado en T372.
   *
   * **Se acepta y no se lee**, como `media`: un manifiesto que todavía declare
   * `families` tiene que cargar. El loader emite un aviso de compatibilidad y el
   * filtro del producto ya no lo consulta. Un plugin nuevo no debe declararlo.
   */
  families: z.array(z.unknown()).readonly().optional(),
  /** Qué sirve. **Retirado en T372**: se acepta y no se lee. */
  media: providerMediaSchema.optional(),
  /**
   * El proveedor numera por temporada y devuelve `season` en cada episodio.
   *
   * Opcional y sin defecto, por el mismo motivo que `episodePages`: con un valor
   * por defecto el campo sería obligatorio en el tipo inferido y rompería a todos
   * los plugins publicados. Ausente significa «numera como siempre»: el número es
   * la etiqueta de la fuente y la temporada, si la hay, se lee del título.
   */
  seasons: z.boolean().optional(),
  /**
   * El idioma de las pistas, cuando no es el del sitio (ISO 639-1).
   *
   * AnimeX publica subtítulos y doblaje **en inglés**, no en español, y la
   * ficha los mostraba igual que los de un proveedor en español: dos botones
   * idénticos que llevaban a audios distintos. Opcionales y sin defecto, por el
   * mismo motivo que `seasons`: un manifiesto ya instalado que no los declare
   * sigue cargando, y ausente significa «el mismo idioma que el resto».
   */
  subLanguage: z.string().min(2).max(5).optional(),
  dubLanguage: z.string().min(2).max(5).optional(),
  /**
   * El proveedor dice qué es cada título (`mediaType`), no sólo qué sirve.
   *
   * Hace falta para una fuente `both` que mezcla anime y series de acción real:
   * sin este dato un `tv` suyo cae del lado del anime. Un plugin que lo manda
   * declara esta capacidad; una app vieja lo rechaza al cargar, en vez de aceptarlo
   * y fallar en cada respuesta.
   */
  mediaPerTitle: z.boolean().optional(),
  /**
   * **Se acepta y no hace nada.** Descargar no es un permiso de la fuente: la
   * aplicación resuelve `resolveStream` y baja el stream ella misma, así que
   * ningún botón pregunta por esta capacidad. Se conserva porque el schema es
   * estricto y quitarla rechazaría al cargar los manifiestos que ya la declaran;
   * un plugin nuevo no la necesita.
   */
  download: z.boolean().optional(),
})

export const modeSchema = z.enum(['sub', 'dub', 'raw'])
export const streamModeSchema = z.enum(['sub', 'dub'])
export const titleKindSchema = z.enum(['tv', 'movie', 'ova', 'ona', 'special'])
/**
 * Qué es un título para esta aplicación.
 *
 * No es lo mismo que `kind`, que es el formato que publica la fuente: `series` es
 * una serie de acción real y `movie` una película, mientras que `kind: 'tv'` puede
 * ser una serie de anime o una de acción real. `manga` queda reservado para la fase
 * 2A; hoy ningún proveedor puede producirlo.
 */
export const mediaTypeSchema = z.enum(['anime', 'movie', 'series', 'manga'])
export const airingStatusSchema = z.enum(['airing', 'finished', 'upcoming', 'unknown'])
export const subtitleFormatSchema = z.enum(['vtt', 'srt', 'ass'])
export const streamKindSchema = z.enum(['hls', 'file'])

/** Referencia opaca a un título dentro de un proveedor. */
export const providerRefSchema = z.strictObject({
  providerId: z.string().min(1),
  value: z.string().min(1),
})

export const subtitleTrackSchema = z.strictObject({
  lang: z.string().min(1),
  label: z.string().min(1),
  url: httpUrlSchema,
  format: subtitleFormatSchema,
  default: z.boolean().optional(),
})

/**
 * Headers que el upstream exige. Se validan aquí, en la frontera, para que
 * ningún valor sin validar pueda llegar al proxy ni a la línea de comandos de
 * mpv: un salto de línea inyectaría una cabecera adicional.
 */
export const streamHeadersSchema = z.record(
  z.string().regex(HEADER_NAME, 'el nombre del header sólo admite letras, dígitos y guiones'),
  z.string().refine((value) => !CONTROL_CHARACTERS.test(value), {
    message: 'el valor del header no admite caracteres de control',
  }),
)

export const streamSourceSchema = z.strictObject({
  url: httpUrlSchema,
  kind: streamKindSchema,
  quality: z.string().min(1).optional(),
  headers: streamHeadersSchema.optional(),
  subtitles: z.array(subtitleTrackSchema).optional(),
})

export const searchResultSchema = z.strictObject({
  ref: providerRefSchema,
  title: z.string().min(1),
  titleAlt: z.string().min(1).optional(),
  coverUrl: httpUrlSchema.optional(),
  year: z.number().int().optional(),
  kind: titleKindSchema.optional(),
  /**
   * El eje de familias retirado en T372.
   *
   * **Se acepta y no se lee**, y no es un descuido: la caché guarda el detalle
   * entero en `raw_json`, y una fila escrita antes de T372 lleva `family`. El
   * schema es estricto, así que quitarlo del todo invalidaría esas filas y la
   * lectura las trataría como ausentes. El tipo es `unknown` a propósito: ningún
   * consumidor puede volver a clasificar por él sin que el compilador lo impida.
   */
  family: z.unknown().optional(),
  /** Cómo está contada, cuando la fuente lo sabe. Ausente se deduce con `formatOf`. */
  format: mediaFormatSchema.optional(),
  /**
   * Qué es el título, cuando la fuente lo sabe y no basta con `kind`.
   *
   * Opcional y sin defecto. **Se conserva por compatibilidad**: hay manifiestos y
   * filas guardadas que lo usan, así que se sigue leyendo siempre y se deja de
   * escribir en lo nuevo. Para clasificar, la regla es `formatOf`.
   */
  mediaType: mediaTypeSchema.optional(),
})

/**
 * Una entrada de la lista de novedades de una fuente.
 *
 * Es un `SearchResult` con fecha, y la fecha es la razón de que exista: un feed
 * sabe **cuándo** publicó algo y una búsqueda no. Va en ISO-8601 y como cadena, no
 * como `Date`, porque el dato cruza JSON tres veces —el manifiesto del plugin, la
 * caché en disco y la respuesta HTTP— y un `Date` se convierte en cadena por el
 * camino y volvería como cadena igual: el tipo estaría mintiendo.
 */
export const feedEntrySchema = searchResultSchema.extend({
  publishedAt: z.iso.datetime().optional(),
})

export const animeDetailSchema = searchResultSchema.extend({
  synopsis: z.string().optional(),
  status: airingStatusSchema.optional(),
  episodeCount: z.number().int().nonnegative().optional(),
  genres: z.array(z.string().min(1)),
  studios: z.array(z.string().min(1)),
})

/**
 * Una obra de AniList, reducida a lo que este proyecto usa.
 *
 * Es el dominio del enriquecimiento: lo que se guarda en la caché de
 * emparejamientos y lo que valida cada lectura. No es la forma en que responde la
 * API —esa se valida en el servidor y se convierte aquí— ni la forma en que la
 * recibe la interfaz: `enrichmentSchema` es la de la frontera HTTP.
 *
 * `airingAt` va en ISO-8601, como `publishedAt` del feed: el dato cruza JSON y un
 * `Date` volvería como cadena igual, así que el tipo mentiría. La conversión desde
 * las fechas Unix de AniList se hace una sola vez, al construir la entrada.
 */
export const anilistEntrySchema = z.strictObject({
  id: z.number().int().positive(),
  names: z.strictObject({
    romaji: z.string().min(1),
    english: z.string().min(1).optional(),
    native: z.string().min(1).optional(),
    synonyms: z.array(z.string().min(1)).optional(),
  }),
  /** El formato tal y como lo escribe AniList: `TV`, `MOVIE`, `OVA`… */
  format: z.string().min(1).optional(),
  status: airingStatusSchema.optional(),
  year: z.number().int().optional(),
  /**
   * Si AniList marca la obra para adultos.
   *
   * Obligatorio y no opcional a propósito: la caché guarda la entrada entera, así
   * que una fila escrita antes de que este campo existiera **no se puede leer**
   * —`catalog-store` lanza y quien lee la trata como ausente, así que se vuelve a
   * pedir—. Un `false` por defecto sería peor que no leerla: daría por apta una
   * obra que nadie ha mirado, que es justo lo que el filtro existe para no hacer.
   */
  adult: z.boolean(),
  episodes: z.number().int().positive().optional(),
  durationMin: z.number().int().positive().optional(),
  score: z.number().min(0).max(100).optional(),
  /** Texto plano: `plainText` corrió antes de guardarla. */
  synopsis: z.string().min(1).optional(),
  genres: z.array(z.string().min(1)),
  studios: z.array(z.string().min(1)),
  coverUrl: httpUrlSchema,
  bannerUrl: httpUrlSchema.optional(),
  siteUrl: httpUrlSchema,
  nextEpisode: z
    .strictObject({
      number: z.number().int().positive(),
      airingAt: z.iso.datetime(),
    })
    .optional(),
  /**
   * El id de la obra en MyAnimeList, si AniList lo conoce.
   *
   * Tres estados y no dos, a propósito:
   *
   * - **Ausente**: la entrada es de una caché escrita antes de que este campo
   *   existiera. No se sabe si hay MAL o no, así que el emparejamiento se vuelve
   *   a pedir una vez en lugar de dar los saltos por perdidos.
   * - `null`: se preguntó y AniList dijo que esa obra no tiene ficha de MAL. No
   *   hay saltos y no se vuelve a preguntar.
   * - Un número: la clave con la que se le piden los saltos a AniSkip.
   */
  malId: z.number().int().positive().nullable().optional(),
})

/**
 * Un intervalo saltable de un episodio, ya normalizado.
 *
 * Es la forma que sale del servidor y la que consume el reproductor: la API de
 * AniSkip habla de `skipType` y de `interval.startTime`, y esa traducción —con
 * `mixed-op`/`mixed-ed` incluidos— se hace una sola vez, en el servidor, para que
 * la interfaz no tenga que conocer el vocabulario de un tercero.
 */
export const skipIntervalSchema = z.strictObject({
  type: z.enum(['op', 'ed', 'recap']),
  /** Segundo en el que empieza el intervalo, dentro del episodio. */
  start: z.number().nonnegative(),
  /** Segundo en el que termina. Siempre mayor que `start`. */
  end: z.number().nonnegative(),
})

export type SkipInterval = z.infer<typeof skipIntervalSchema>

/**
 * Un capítulo de la parrilla, o un estreno, si la fecha se sabe con día.
 *
 * Los dos campos de la cita son opcionales y significan lo que dicen, medido
 * contra la API: una película no tiene capítulo, y AniList publica el estreno de
 * muchas futuras con precisión de año —`{"year": 2026}`— así que **no hay día que
 * poner**. Inventarle uno sería mentir en un calendario.
 */
export const anilistAiringEntrySchema = z.strictObject({
  media: anilistEntrySchema,
  /** El capítulo. Una película no tiene: su cita es el estreno. */
  episode: z.number().int().positive().optional(),
  airingAt: z.iso.datetime().optional(),
  /** El año, cuando la fecha no tiene día pero el año se conoce. */
  year: z.number().int().optional(),
})

/**
 * Resumen de un título para listas.
 *
 * Tiene schema propio, y no es un `SearchResult` recortado, porque es lo que
 * viaja en las listas de favoritos y de «continuar viendo»: la interfaz lo
 * valida al recibirlo, así que tiene que existir en la frontera y no sólo como
 * tipo escrito a mano.
 */
export const animeSummarySchema = z.strictObject({
  ref: providerRefSchema,
  title: z.string().min(1),
  coverUrl: httpUrlSchema.optional(),
  year: z.number().int().optional(),
  kind: titleKindSchema.optional(),
  /**
   * El formato del título guardado.
   *
   * Lo lleva porque una lista —favoritos, continuar viendo, lo último añadido— se
   * reparte por formato sin abrir la ficha. Opcional: las filas escritas antes se
   * clasifican por su `kind` con `formatOf`. La familia que acompañaba a este
   * campo se retiró en T372; `family` se acepta como dato viejo y se ignora.
   */
  family: z.unknown().optional(),
  format: mediaFormatSchema.optional(),
})

export const episodeSchema = z.strictObject({
  ref: providerRefSchema,
  animeRef: providerRefSchema,
  /**
   * Número dentro del título, **sin exigir entero**.
   *
   * Las fuentes numeran recopilatorios y especiales con decimales —«12.5»—, y
   * exigir entero los descartaba en el plugin, que es donde el episodio se
   * perdía sin que nadie lo notara. No es un índice: es la etiqueta de la
   * fuente, y un hueco en la numeración no se rellena.
   */
  number: z.number().nonnegative(),
  /**
   * La temporada de la fuente, base 1, cuando numera por temporada.
   *
   * Presente, `number` es el ordinal **dentro de la temporada**. Ausente, `number`
   * es la etiqueta de siempre y la temporada se lee del título (`T2 E1`). No se
   * asume 1: una lista sin temporadas no las tiene. Añadido en T176.
   */
  season: z.number().int().positive().optional(),
  title: z.string().min(1).optional(),
  durationS: z.number().nonnegative().optional(),
  mode: modeSchema,
})

export const streamRequestSchema = z.strictObject({
  episodeRef: providerRefSchema,
  mode: streamModeSchema,
  preferredQuality: z.string().min(1).optional(),
  /**
   * Pide una fuente nueva aunque haya una fila en `stream_cache`.
   *
   * Lo manda el cliente cuando el enlace firmado que tenía ya no vale —los
   * tickets del proxy viven 600 s, como la fila— y volver a resolver sin esto
   * devolvería durante ese rato exactamente la dirección que caducó. Es
   * opcional para no romper a quien resuelve de siempre.
   */
  refresh: z.boolean().optional(),
})

export const watchEventInputSchema = z.strictObject({
  animeRef: providerRefSchema,
  episodeRef: providerRefSchema,
  mode: modeSchema,
  positionS: z.number().nonnegative(),
  durationS: z.number().nonnegative(),
  startedAt: z.date(),
})

export const candidateSchema = z.strictObject({
  ref: providerRefSchema,
  title: z.string().min(1),
  tags: z.array(z.string().min(1)),
  year: z.number().int().optional(),
  /**
   * El tipo del título, para poder repartirlo por mitades.
   *
   * Un candidato lo lleva porque el motor tiene que poder filtrar por él —una
   * fuente que sirve anime y películas mezcla las dos cosas en el mismo ranking— y
   * porque quien lee la recomendación lo enseña. Opcional: un candidato de una
   * fuente que no lo declara no deja de valer, y sin él cuenta como anime.
   */
  kind: titleKindSchema.optional(),
  /**
   * El formato del candidato.
   *
   * El motor filtra por formato antes de puntuar, y un candidato sin él cae a la
   * regla por `kind`. La familia que lo acompañaba se retiró en T372; se acepta
   * como dato viejo y se ignora.
   */
  family: z.unknown().optional(),
  format: mediaFormatSchema.optional(),
  /**
   * Cuántos episodios tiene y en qué estado está, cuando la ficha lo sabe.
   *
   * El formato dice «serie o película»; estos dos dicen si es una serie larga o
   * una temporada corta y si pertenece a la emisión actual o al catálogo
   * cerrado. Son opcionales: un candidato de una fuente que sólo da el título
   * sigue valiendo, y el motor lo trata como «no consta» en vez de inventarlo.
   */
  episodeCount: z.number().int().nonnegative().optional(),
  status: airingStatusSchema.optional(),
  studios: z.array(z.string().min(1)),
  /** Popularidad normalizada dentro del proveedor, de 0 a 1. */
  popularity: z.number().min(0).max(1).optional(),
  coverUrl: httpUrlSchema.optional(),
})

/** Schema de un acierto de caché, parametrizado por el schema del valor. */
export function cacheHitSchema<T extends z.ZodType>(value: T) {
  return z.strictObject({
    value,
    fetchedAt: z.date(),
    stale: z.boolean(),
    ttlS: z.number().int().nonnegative(),
  })
}
