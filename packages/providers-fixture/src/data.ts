/**
 * Catálogo del proveedor de prueba.
 *
 * Es el único contenido que trae el repositorio y es **inventado**: ningún
 * título corresponde a una obra real y todas las direcciones apuntan a
 * `fixture.invalid`, un dominio reservado que no resuelve. Un test que se equivoque
 * y salga a la red falla por conexión, no por accidente afortunado.
 *
 * El archivo JSON se valida con Zod al cargarlo. Es datos escritos a mano, uno por
 * título y con doce títulos: exactamente el sitio donde un campo que falta se
 * descubre tres tareas más tarde, en un test que habla de otra cosa.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  AnimeDetail,
  Episode,
  FeedEntry,
  SearchResult,
  StreamMode,
  StreamSource,
  SubtitleTrack,
} from '@rona/core'
import { z } from 'zod'
import catalogoJson from '../fixtures/catalogo.json'

const tituloSchema = z.strictObject({
  ref: z.string().min(1),
  title: z.string().min(1),
  titleAlt: z.string().min(1).optional(),
  year: z.number().int(),
  kind: z.enum(['tv', 'movie', 'ova', 'ona', 'special']),
  /**
   * El formato, declarado por la fuente.
   *
   * T372 retiró la familia de contenido: el catálogo entero es de anime y la
   * única partición que queda es serie o película.
   */
  format: z.enum(['series', 'movie']),
  status: z.enum(['airing', 'finished', 'upcoming', 'unknown']),
  episodeCount: z.number().int().nonnegative(),
  /**
   * Los episodios de cada temporada, si el título las tiene.
   *
   * `episodeCount` sigue siendo el total; esta lista es la que hace que el
   * fixture numere **por temporada** —1..N en cada una— y no de forma absoluta,
   * que es el caso que el modelo tiene que soportar. Sin ella, el título se
   * numera como siempre.
   */
  seasons: z.array(z.number().int().positive()).min(2).optional(),
  genres: z.array(z.string().min(1)),
  studios: z.array(z.string().min(1)),
  popularity: z.number().min(0).max(1),
  streams: z.array(z.enum(['file', 'hls'])).min(1),
  subs: z.array(z.enum(['vtt', 'srt', 'ass'])).min(1),
  synopsis: z.string().min(1),
})

export const catalogoSchema = z.strictObject({
  titulos: z.array(tituloSchema).min(1),
})

export type TituloFixture = Readonly<z.infer<typeof tituloSchema>>

/** Origen de todo lo que devuelve el proveedor. Dominio reservado: no resuelve. */
export const FIXTURE_ORIGIN = 'https://fixture.invalid'

/**
 * El título cuyo stream exige `Referer`.
 *
 * Existe porque un proveedor real casi siempre lo pide, y el proxy tiene que
 * reenviarlo sin que ese header llegue nunca al navegador. Sin un caso así, esa
 * parte del sistema sólo se probaría con datos inventados en cada test.
 */
export const TITULO_CON_REFERER = 'selva-de-hormigon'

/**
 * El catálogo viaja en el bundle, no se lee del disco al arrancar.
 *
 * Un cliente sin sistema de archivos que ofrecer no puede leerlo del disco al
 * arrancar; sin esto, importar el proveedor de prueba dentro de la app reventaba
 * antes de pintar la primera pantalla. La lectura con `readFileSync` se queda
 * sólo en `cargarCatalogo`, que usan las pruebas para medir un archivo roto.
 */
export const CATALOGO: readonly TituloFixture[] = catalogoSchema.parse(catalogoJson).titulos

/** La ruta del catálogo del repositorio. Se calcula al llamarla, no al importar. */
function rutaCatalogo(): string {
  return join(import.meta.dir, '..', 'fixtures', 'catalogo.json')
}

/**
 * Carga y valida el catálogo desde un archivo. La ruta se puede cambiar para
 * probar un archivo roto sin tocar el del repositorio.
 */
export function cargarCatalogo(ruta: string = rutaCatalogo()): readonly TituloFixture[] {
  const texto = readFileSync(ruta, 'utf8')

  return catalogoSchema.parse(JSON.parse(texto)).titulos
}

/** Normaliza para buscar: sin espacios de sobra, en minúsculas y en NFC. */
export function normalizar(texto: string): string {
  return texto.trim().toLowerCase().normalize('NFC')
}

export function porRef(ref: string): TituloFixture | undefined {
  return CATALOGO.find((titulo) => titulo.ref === ref)
}

function portada(titulo: TituloFixture): string {
  return `${FIXTURE_ORIGIN}/portada/${titulo.ref}.webp`
}

function aResultado(titulo: TituloFixture): SearchResult {
  return {
    ref: { providerId: 'fixture', value: titulo.ref },
    title: titulo.title,
    ...(titulo.titleAlt === undefined ? {} : { titleAlt: titulo.titleAlt }),
    coverUrl: portada(titulo),
    year: titulo.year,
    kind: titulo.kind,
    format: titulo.format,
  }
}

/**
 * Búsqueda por título. Sin consulta devuelve el catálogo entero, ordenado por
 * popularidad: es lo que la interfaz usa como arranque en frío.
 */
export function buscar(consulta: string): readonly SearchResult[] {
  const buscado = normalizar(consulta)

  const coincidencias =
    buscado === ''
      ? [...CATALOGO]
      : CATALOGO.filter((titulo) => {
          const campos = [titulo.title, titulo.titleAlt ?? ''].map(normalizar)
          return campos.some((campo) => campo.includes(buscado))
        })

  return coincidencias
    .sort((a, b) => b.popularity - a.popularity)
    .map((titulo) => aResultado(titulo))
}

export function detalle(titulo: TituloFixture): AnimeDetail {
  return {
    ...aResultado(titulo),
    synopsis: titulo.synopsis,
    status: titulo.status,
    episodeCount: titulo.episodeCount,
    genres: titulo.genres,
    studios: titulo.studios,
  }
}

function refEpisodio(titulo: TituloFixture, numero: number, season?: number) {
  const sufijo = season === undefined ? String(numero) : `t${season}e${numero}`

  return { providerId: 'fixture', value: `${titulo.ref}#${sufijo}` }
}

export function episodios(titulo: TituloFixture): readonly Episode[] {
  const lista: Episode[] = []

  if (titulo.seasons !== undefined) {
    for (const [indice, cuantos] of titulo.seasons.entries()) {
      const temporada = indice + 1
      for (let numero = 1; numero <= cuantos; numero++) {
        lista.push({
          ref: refEpisodio(titulo, numero, temporada),
          animeRef: { providerId: 'fixture', value: titulo.ref },
          number: numero,
          season: temporada,
          // Sin el marcador `T2 E1` a propósito: la temporada es un dato del
          // episodio y el modelo no debe depender de leerla del título.
          title: `Episodio ${numero} · Temporada ${temporada}`,
          durationS: 1440,
          mode: 'sub',
        })
      }
    }

    return lista
  }

  for (let numero = 1; numero <= titulo.episodeCount; numero++) {
    lista.push({
      ref: refEpisodio(titulo, numero),
      animeRef: { providerId: 'fixture', value: titulo.ref },
      number: numero,
      title: `Episodio ${numero}`,
      durationS: 1440,
      mode: 'sub',
    })
  }

  return lista
}

/** Un episodio desglosado de su referencia, que puede llevar temporada. */
export interface EpisodioDeReferencia {
  readonly tituloRef: string
  readonly numero: number
  readonly season?: number
}

/**
 * El título, el número y la temporada que lleva una referencia de episodio.
 *
 * Dos formas: `titulo#3` para una lista sin temporadas y `titulo#t2e1` para una
 * que numera por temporada. Es opaca para el contrato; el fixture la lee porque
 * es quien la escribe.
 */
export function episodioDeReferencia(valor: string): EpisodioDeReferencia | undefined {
  const [tituloRef, resto] = valor.split('#')
  if (tituloRef === undefined || resto === undefined || tituloRef === '') return undefined

  const conTemporada = /^t(\d+)e(\d+)$/.exec(resto)
  if (conTemporada !== null) {
    const season = Number(conTemporada[1])
    const numero = Number(conTemporada[2])
    if (season < 1 || numero < 1) return undefined

    return { tituloRef, numero, season }
  }

  const numero = Number(resto)
  if (!Number.isInteger(numero) || numero < 1) return undefined

  return { tituloRef, numero }
}

function pistas(titulo: TituloFixture, numero: number): readonly SubtitleTrack[] {
  return titulo.subs.map((formato) => ({
    lang: 'es',
    label: formato === 'vtt' ? 'Español' : 'Español (conversión)',
    url: `${FIXTURE_ORIGIN}/${titulo.ref}/${numero}.es.${formato}`,
    format: formato,
    default: formato === titulo.subs[0],
  }))
}

/**
 * Los streams de un episodio.
 *
 * `hls` y `file` cuando el título declara las dos, porque son caminos distintos
 * del proxy: uno se reescribe y el otro se reenvía por rangos.
 */
export function streams(
  titulo: TituloFixture,
  numero: number,
  modo: StreamMode,
  season?: number,
): readonly StreamSource[] {
  const fuentes: StreamSource[] = []
  // La ruta de una serie con temporadas lleva la temporada delante: dos episodios
  // con el mismo número en temporadas distintas no pueden compartir URL.
  const tramo =
    season === undefined ? `${titulo.ref}/${numero}` : `${titulo.ref}/temporada/${season}/${numero}`

  for (const tipo of titulo.streams) {
    const url =
      tipo === 'hls'
        ? `${FIXTURE_ORIGIN}/${tramo}/${modo}/master.m3u8`
        : `${FIXTURE_ORIGIN}/${tramo}/${modo}.mp4`

    fuentes.push({
      url,
      kind: tipo,
      quality: modo === 'dub' ? '720p' : '1080p',
      ...(titulo.ref === TITULO_CON_REFERER && tipo === 'hls'
        ? { headers: { Referer: `${FIXTURE_ORIGIN}/${titulo.ref}` } }
        : {}),
      subtitles: pistas(titulo, numero),
    })
  }

  return fuentes
}

/** Los más populares, para el arranque en frío de `recsys`. */
export function destacados(cantidad: number): readonly SearchResult[] {
  return buscar('').slice(0, cantidad)
}

/**
 * Las novedades de la fuente, con su fecha de publicación.
 *
 * Las fechas son **inventadas y fijas**: una que dependiera de `Date.now()` haría
 * que el mismo feed diera resultados distintos en cada ejecución, y la prueba que
 * comprueba el orden pasaría o fallaría según el día. Van de más nueva a más
 * vieja, un día entre una y la siguiente, que es lo que hace verificable el orden
 * de la fila.
 */
const FECHA_MAS_NUEVA = Date.parse('2026-10-01T12:00:00.000Z')
const UN_DIA_MS = 86_400_000

export function novedades(cantidad = 8): readonly FeedEntry[] {
  return CATALOGO.slice(0, cantidad).map((titulo, indice) => ({
    ...aResultado(titulo),
    publishedAt: new Date(FECHA_MAS_NUEVA - indice * UN_DIA_MS).toISOString(),
  }))
}
