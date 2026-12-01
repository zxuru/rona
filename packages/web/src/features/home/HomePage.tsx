/**
 * Pantalla de inicio.
 *
 * Sigue el orden del diseño de referencia: cinta de lo que hay ahora, cartel de
 * destacado, **el top de la fuente**, continuar viendo, favoritos, novedades,
 * último añadido y géneros.
 *
 * La pantalla se filtra por **formato** (`?formato=`): series, películas o todo.
 * T372 retiró la familia de contenido, así que ya no hay pestañas que cambien la
 * pantalla. Las filas que salen de las fuentes se piden **ya filtradas** al
 * servidor, que es el único que sabe qué es cada título; las dos que son listas
 * del usuario se filtran aquí.
 *
 * La **parrilla semanal** y la fila de **episodios nuevos** llegaron con AniList
 * (T121): las dos necesitan una fecha de emisión por episodio, y el feed de un
 * proveedor no la da. Sin AniList, esas filas vuelven a lo que había —el feed— en
 * vez de quedarse sin contenido que enseñar.
 *
 * Cada fila se explica cuando está vacía en vez de esconderse: una fila que
 * desaparece sin más deja al usuario sin saber si la función existe. El vacío va en
 * un renglón y no en una pieza fantasma: con la forma de un cartel pesaba lo mismo
 * que un título y una home sin datos se leía como una pantalla rota.
 *
 * **La excepción es el primer arranque.** Sin ningún proveedor no hay vacíos que
 * explicar, sólo un camino que recorrer: la pantalla entera es la bienvenida de
 * tres pasos y las filas no se pintan hasta que hay algo que enseñar.
 */

import type { AiringItem, FeedItem, RecommendationResponse } from '@rona/core/api'
import { DEFAULT_LOCALE } from '@rona/core/i18n'
import type { AnimeSummary } from '@rona/core/models'
import { type ReactNode, useState } from 'react'
import { ErrorNotice } from '../../components/ErrorNotice'
import { claveDeEpisodio, useQuitadosDelHistorial } from '../../components/QuitarDelHistorial'
import { t } from '../../i18n'
import { usePath } from '../../router'
import { ANCLAS } from '../guia/guia'
import { almacenLocal, leerAvisosQuieroVer } from '../player/storage'
import { useRecommendations } from '../recommendations/useRecommendations'
import { useProviders } from '../search/useSearchStream'
import { TasteInvite } from '../taste/TasteInvite'
import { TasteRows } from '../taste/TasteRow'
import { useTasteRows } from '../taste/useTaste'
import { FiltroFormato } from '../tipo/FiltroFormato'
import { enElFormato, formatoFromPath, fuenteDeResumen, fuenteDeVisionado } from '../tipo/tipo'
import { AvisoActualizacion } from './AvisoActualizacion'
import { ContinueRow } from './ContinueRow'
import {
  agruparPorDia,
  anioDe,
  desdeDescubrir,
  desdeEmision,
  desdeResumen,
  episodioDe,
  horaDe,
  type PiezaVista,
} from './descubrir'
import { FavoritesRow } from './FavoritesRow'
import { FeaturedHero, type FeaturedItem } from './FeaturedHero'
import { FeedRow } from './FeedRow'
import { GenreRow, generosConCuenta } from './GenreRow'
import { ParrillaRow } from './ParrillaRow'
import { esPrimerArranque, PrimerArranque } from './PrimerArranque'
import { RecommendedRow } from './RecommendedRow'
import { Ticker } from './Ticker'
import { TopRow } from './TopRow'
import { usePortadasDeAniList } from './useEnriquecidos'
import { type HomeRows, useHomeRows } from './useHomeRows'

export interface HomePageProps {
  readonly query?: string | undefined
}

/** Cuántos géneros se enseñan en la lista grande. */
export const GENRE_LIMIT = 10

/**
 * Un resumen como destacado de reserva.
 *
 * Ni el feed ni la caché traen tags —el vector lo tiene la ficha, no el listado—,
 * así que el cartel se queda con lo que sí sabe: referencia, título y año. El
 * resto lo pone el detalle cuando llega.
 */
export function comoDestacado(item: AnimeSummary | undefined): FeaturedItem | undefined {
  if (item === undefined) return undefined

  return {
    ref: item.ref,
    title: item.title,
    tags: [],
    ...(item.year === undefined ? {} : { year: item.year }),
  }
}

/**
 * El destacado, con sus reservas en orden: el motor, lo que publica la fuente y
 * lo último que la aplicación conoce.
 *
 * Es una función y no dos `??` dentro del componente para poder probar las tres
 * ramas: un `renderToString` de la home no ejecuta efectos, así que ahí no se ve.
 */
export function featuredOf(
  recomendaciones: readonly RecommendationResponse[],
  feed: readonly FeedItem[],
  recientes: readonly AnimeSummary[],
): FeaturedItem | undefined {
  return recomendaciones[0] ?? comoDestacado(feed[0]) ?? comoDestacado(recientes[0])
}

/**
 * La meta de una novedad de AniList: el capítulo y el día en que salió.
 *
 * El feed del proveedor enseñaba el año del título; aquí lo que importa es qué
 * capítulo y cuándo, porque eso es lo que acaba de pasar.
 */
export function metaDeNovedad(item: AiringItem, avisosQuieroVer = true): string {
  const partes: string[] = []

  // La insignia de «Quiero ver» va primero, como en el feed: es lo que hace que
  // la fila hable de una marca del usuario y no sólo de la fecha.
  if (avisosQuieroVer && item.inPlanToWatch === true) {
    partes.push(t(DEFAULT_LOCALE, 'home.feed.newInWatchlist'))
  }

  const episodio = episodioDe(item)
  if (episodio !== undefined) partes.push(episodio)

  const hora = horaDe(item.airingAt)
  if (hora !== '') partes.push(hora)

  // Sin día —un estreno con precisión de año— la línea es el año, que es lo
  // único que la API sabe de esa fecha.
  if (partes.length === 0) {
    const anio = anioDe(item)
    if (anio !== undefined) partes.push(anio)
  }

  // La marca, en la misma línea de datos y no en un adorno: es texto, así que la lee
  // cualquiera —también un lector de pantalla— y no depende de un color.
  if (item.adult) partes.push(t(DEFAULT_LOCALE, 'adult.mark'))

  return partes.join(' · ')
}

/**
 * Quita de una fila las obras que ya se ven arriba.
 *
 * La home repite el mismo título en recomendaciones, top y novedades porque cada
 * fila viene de una lectura distinta; con un catálogo pequeño, eso hace que la
 * página parezca tener menos contenido del que tiene. Se conserva el orden de la
 * fila y, si **todas** las piezas ya estaban arriba, se devuelve la fila entera:
 * una fila vacía por deduplicación es una promesa rota, peor que la repetición.
 */
export function sinRepetirSiQueda<T extends { readonly title: string }>(
  items: readonly T[],
  vistos: ReadonlySet<string>,
): readonly T[] {
  const filtrados = items.filter((item) => !vistos.has(tituloNormalizado(item.title)))

  return filtrados.length === 0 ? items : filtrados
}

/** La clave de una obra para comparar filas: el título normalizado. */
export function tituloNormalizado(title: string): string {
  return title.trim().toLowerCase().normalize('NFC').replace(/\s+/g, ' ')
}

/**
 * Las piezas del top: el de AniList cuando llega, el de la fuente cuando no.
 *
 * Es la vuelta atrás declarada: un tercero caído no deja la fila vacía, la deja
 * como estaba antes de esta entrega.
 */
export function piezasDelTop(
  filas: Pick<HomeRows, 'descubrir' | 'trending'>,
): readonly PiezaVista[] {
  return filas.descubrir.length > 0
    ? filas.descubrir.map(desdeDescubrir)
    : filas.trending.map(desdeResumen)
}

/**
 * Las piezas de novedades: los capítulos recién emitidos o el feed de la fuente.
 *
 * Con AniList se enseña qué capítulo y a qué hora; con el feed, lo de siempre. Las
 * dos formas son `PiezaVista` y la fila no sabe cuál está pintando.
 *
 * `avisosQuieroVer` es la preferencia del navegador: apagada, la entrada sigue en
 * la fila y deja de llevar la insignia. Se recibe como argumento —como el resto de
 * lo que decide esta función— para poder medir las dos ramas sin un navegador.
 */
export function piezasDeNovedades(
  filas: Pick<HomeRows, 'emisiones' | 'feed'>,
  avisosQuieroVer = true,
): readonly PiezaVista[] {
  if (filas.emisiones.length > 0) {
    return filas.emisiones.map((item) => ({
      ...desdeEmision(item),
      meta: metaDeNovedad(item, avisosQuieroVer),
    }))
  }

  return filas.feed.map((item) => {
    const partes: string[] = []

    // La insignia va primero en la línea de datos y es texto, como la marca de
    // adultos: se lee sin abrir la ficha y no depende de un color. El servidor
    // sólo la pone cuando la obra está en «Quiero ver» y su fecha es reciente.
    if (avisosQuieroVer && item.inPlanToWatch === true) {
      partes.push(t(DEFAULT_LOCALE, 'home.feed.newInWatchlist'))
    }

    if (item.year !== undefined) {
      partes.push(t(DEFAULT_LOCALE, 'home.year', { year: item.year }))
    }

    // El servidor marca la novedad del feed cuando la verificó, y **sólo** cuando la
    // sabe: su ausencia significa «no consta», que no es lo mismo que «no lo es».
    if (item.adult === true) partes.push(t(DEFAULT_LOCALE, 'adult.mark'))

    return {
      ...desdeResumen(item),
      ...(partes.length === 0 ? {} : { meta: partes.join(' · ') }),
    }
  })
}

/**
 * Cuántos minutos hace de una fecha.
 *
 * Hacia abajo y sin negativos: un reloj que va un poco por detrás —o una fecha que
 * llegó del futuro— no puede pintar «hace -1 min».
 */
export function minutosDesde(desde: Date | undefined, ahora: Date): number {
  if (desde === undefined) return 0

  return Math.max(0, Math.floor((ahora.getTime() - desde.getTime()) / 60_000))
}

/**
 * Qué clave de i18n toca.
 *
 * Los primeros segundos son «ahora mismo» y no «hace 0 min»: el cero no se dice.
 */
export function marcaDeRefresco(minutos: number): 'home.refreshedNow' | 'home.refreshed' {
  return minutos === 0 ? 'home.refreshedNow' : 'home.refreshed'
}

/**
 * El texto de la marca de refresco, o nada.
 *
 * Es una función y no un ternario dentro del JSX porque la decisión tiene tres
 * ramas —no hay relectura todavía, hay una en curso, hay minutos— y un
 * `renderToString` de la home no ejecuta efectos: dentro del componente no se
 * podría medir ninguna.
 */
export function textoDeRefresco(
  filas: Pick<HomeRows, 'refrescando' | 'refreshedAt' | 'relecturas'>,
  ahora: Date,
): string | undefined {
  if (filas.relecturas === 0) return undefined
  if (filas.refrescando) return t(DEFAULT_LOCALE, 'home.refreshing')

  const minutos = minutosDesde(filas.refreshedAt, ahora)

  return t(DEFAULT_LOCALE, marcaDeRefresco(minutos), { minutes: minutos })
}

export function HomePage(props: HomePageProps): ReactNode {
  const path = usePath()
  const formato = formatoFromPath(path)
  const fuentes = useProviders()
  const filas = useHomeRows(formato)
  /*
    La insignia de «Quiero ver» es una preferencia del navegador, como las de los
    saltos: se lee una vez al montar y no viaja al servidor. Apagarla no quita la
    fila ni la entrada, sólo deja de pintar la marca que el servidor ya calculó.
  */
  const [avisosQuieroVer] = useState(() => leerAvisosQuieroVer(almacenLocal()))
  /*
    Lo que se acaba de quitar del historial. La home se relee cada dos minutos,
    así que sin este filtro la tarjeta seguiría en pantalla después de borrarla;
    con él desaparece al confirmar y la relectura ya no la trae. El gancho va
    antes de los retornos tempranos, porque tiene que llamarse siempre.
  */
  const { quitados, quitar } = useQuitadosDelHistorial()
  const cargandoFilas = filas.loading
  // La lista vacía sólo es «no hay proveedores» si la lectura terminó bien: el
  // aviso del primer arranque no puede apoyarse en una lectura que falló.
  const primerArranque = esPrimerArranque({
    loaded: fuentes.loaded,
    failed: fuentes.failed,
    total: fuentes.summaries.length,
  })
  const recomendaciones = useRecommendations({
    format: formato,
    ...(props.query === undefined ? {} : { query: props.query }),
  })
  // Las filas del gusto declarado. Se leen aparte del motor porque no ordenan la
  // misma lista: agrupan el catálogo por un género que el usuario eligió.
  const filasGusto = useTasteRows(formato)

  const items = recomendaciones.data?.items ?? []
  // El destacado tiene tres reservas, en este orden: el motor, lo que publica la
  // fuente y lo último que la aplicación conoce. Sin ellas, una instalación nueva
  // con un proveedor sin tendencias se quedaba con un titular y nada más. **Es lo
  // único que queda de la lectura de `recent`**: la fila «Último añadido» se retiró
  // de la home —repetía lo que ya enseñan Novedades y el top, y en una instalación
  // sin feed era la misma lista— y el destacado sigue teniendo con qué llenarse
  // cuando no hay nada más.
  /*
    El motor manda sobre el destacado, y **mientras no ha contestado la primera
    vez no se pinta un destacado de reserva**: el del feed se sustituía en cuanto
    llegaba la recomendación, y eso costaba la cadena de detalle del título que se
    iba a descartar (ficha, episodios y enriquecimiento) y una marquesina que
    cambiaba de titular bajo el puntero. Medido en T195: 0,039 de CLS y el LCP
    esperando a la cadena del titular definitivo.

    La reserva sigue en pie donde de verdad hace falta: cuando el motor falla o
    contesta sin nada, que es el caso para el que existe `featuredOf`. Y el motor
    contesta **sin retardo** en la vitrina —no hay teclas que colapsar—, así que
    esa espera es la de una petición y no la del debounce de la búsqueda.
  */
  const motorPendiente = recomendaciones.state === 'loading' && recomendaciones.data === undefined
  const destacado = motorPendiente ? undefined : featuredOf(items, filas.feed, filas.recent)
  const top = piezasDelTop(filas)
  const novedades = piezasDeNovedades(filas, avisosQuieroVer)

  /*
    Un título, una vez en la pantalla. El destacado y las recomendaciones son lo
    que el usuario ve primero, así que el top y las novedades ceden ante ellos; si
    una fila se quedara vacía, `sinRepetirSiQueda` la deja como estaba.
  */
  const dias = agruparPorDia(filas.parrilla, new Date())
  // Las portadas del motor llegan en lote y son opcionales: sin ellas la pieza
  // enseña la del proveedor.
  const portadas = usePortadasDeAniList(items.map((item) => item.ref))
  const generos = generosConCuenta(
    items.map((item) => item.tags),
    GENRE_LIMIT,
  )
  const refresco = textoDeRefresco(filas, new Date())

  /*
    El primer arranque es una bienvenida y nada más.

    Antes el aviso se pintaba **encima** de todas las filas, y una instalación
    limpia enseñaba seis tramos vacíos debajo: la pantalla se leía como una
    aplicación rota. El flujo de seguridad de dos pasos no se toca —lo cuenta el
    propio aviso— y el enlace lleva a la sección de fuentes, no a la página
    entera. Va después de los ganchos porque ninguno es condicional.
  */
  if (primerArranque) {
    return (
      <section className="home home--primer-arranque">
        <h1>{t(DEFAULT_LOCALE, 'home.title')}</h1>
        <PrimerArranque />
      </section>
    )
  }

  /*
    Las dos listas que no llevan la vista en la petición se filtran aquí: son lo
    que el usuario hizo, y no una fila que mezcle fuentes. Desde T257b lo que se
    retoma y los favoritos traen su formato, así que el reparto es el mismo que el
    del servidor.
  */
  const favoritos = enElFormato(filas.favorites, formato, fuenteDeResumen)
  const continuar = enElFormato(
    filas.continueWatching.filter((item) => !quitados.has(claveDeEpisodio(item.episodeRef))),
    formato,
    fuenteDeVisionado,
  )

  /*
    Un título, una vez en la pantalla. El destacado y las recomendaciones son lo
    que el usuario ve primero, así que el top y las novedades ceden ante ellos; si
    una fila se quedara vacía, `sinRepetirSiQueda` la deja como estaba.
  */
  const vistos = new Set<string>()
  for (const item of continuar) vistos.add(tituloNormalizado(item.title))
  if (destacado !== undefined) vistos.add(tituloNormalizado(destacado.title))
  for (const item of items) vistos.add(tituloNormalizado(item.title))
  const topVisible = sinRepetirSiQueda(top, vistos)
  for (const item of topVisible) vistos.add(tituloNormalizado(item.title))
  const novedadesVisibles = sinRepetirSiQueda(novedades, vistos)

  return (
    <section className="home">
      {/*
        El formato: el único eje que queda. Se pinta siempre para que no aparezca
        y desaparezca según lo que haya.
      */}
      <FiltroFormato />

      {/*
        El fallo va con el aviso entero y sin botón de reintentar: la home se
        relee sola al volver a la pestaña y cada dos minutos, así que un botón
        sería una segunda forma de pedir lo que ya está pedido.
      */}
      {filas.error === undefined ? null : <ErrorNotice fallo={filas.error} />}

      {/*
        La invitación a la encuesta. Va la primera porque es lo único de la
        pantalla que pregunta algo al usuario; no bloquea nada y se puede
        rechazar con «Ahora no». La encuesta en sí vive en su propia pantalla.
      */}
      {/*
        La versión nueva, sólo en el teléfono: allí no hay actualizador y el
        archivo se instala a mano. Va antes de la invitación a la encuesta
        porque es lo único de la pantalla que cambia el binario que se ejecuta.
      */}
      <AvisoActualizacion />

      <TasteInvite />

      {/*
        La frase que explica la espera, una sola vez y para quien no ve los
        esqueletos: cada fila es `aria-busy` y sus celdas son decoración, así que
        sin esto el lector de pantalla no sabe que falta contenido.
      */}
      {cargandoFilas ? (
        <p className="solo-lectores" role="status">
          {t(DEFAULT_LOCALE, 'home.loading')}
        </p>
      ) : null}

      {/*
        «Continuar viendo», cuando hay algo que retomar, **antes de la marquesina**.

        Es la única fila que pide una acción concreta —retomar lo que se dejó a
        medias— y lo demás es descubrir. Con el destacado delante empezaba en 910 px
        sobre una ventana de 900: existía, pero no en la primera pantalla. Quien
        entra a seguir un episodio no debería bajar a buscarlo entre las
        recomendaciones.

        Sin nada que retomar no sube: su vacío ocuparía el primer renglón de la
        página, que es justo lo que no debe hacer una instalación nueva. Se queda
        después del destacado, donde el hueco no cuesta.
      */}
      {continuar.length === 0 ? null : (
        <ContinueRow items={continuar} cargando={cargandoFilas} onQuitar={quitar} />
      )}

      {/*
        La marquesina lleva dentro la marca de refresco y la cinta: las tres cosas
        son la misma pieza del diseño —el campo a sangre con el cartel, la línea
        pegada al borde inferior y la fecha de la última relectura en la esquina—.
        La marca sólo sale después de la primera relectura: al abrir, «actualizado
        ahora mismo» es el estado normal de la página y decirlo no informa de nada.
        Es `role="status"` para que se anuncie sin robar el foco.
      */}
      {destacado === undefined ? (
        <section className="marquesina marquesina--suelta" data-tour={ANCLAS.destacado}>
          {refresco === undefined ? null : (
            <p className="marca-refresco" role="status">
              {refresco}
            </p>
          )}
          {/* Sin destacado —todavía no hay nada que recomendar— el titular de la
              página es el suyo: una pantalla sin `h1` deja al lector de pantalla
              sin saber dónde está. */}
          <h1 className="marquesina__titulo">{t(DEFAULT_LOCALE, 'home.title')}</h1>
          <Ticker items={filas.trending} />
        </section>
      ) : (
        <FeaturedHero
          item={destacado}
          {...(refresco === undefined ? {} : { refresco })}
          tendencias={filas.trending}
        />
      )}

      {/* Sin nada que retomar, la fila se explica aquí: debajo del destacado y no
          en el primer renglón de la página. */}
      {continuar.length === 0 ? (
        <ContinueRow items={continuar} cargando={cargandoFilas} onQuitar={quitar} />
      ) : null}

      {/*
        El motor va segundo y con su tramo entero: el motivo viaja en cada pieza,
        así que la razón de una recomendación se lee sin abrir el detalle. La
        puntuación no se enseña y la franja que explicaba el motor se retiró:
        ocupaba el ancho del tramo para decir lo que ya dice la nota y la pieza.
      */}
      <RecommendedRow
        items={items}
        portadas={portadas}
        cargando={recomendaciones.state === 'loading'}
        fallo={recomendaciones.error}
        onRetry={recomendaciones.reload}
      />

      {/*
        Las filas del perfil van justo detrás del motor: son la misma promesa
        —«esto es para ti»— dicha con el género que el usuario eligió. Sin
        encuesta no existen y no dejan hueco.
      */}
      <TasteRows rows={filasGusto.rows} loading={filasGusto.loading} />

      {/* El top es un ranking —el de AniList cuando está, el de la fuente
          cuando no— **en su orden y con su puesto**: el motor ya tiene su sitio,
          el destacado y su propio tramo. */}
      <TopRow
        items={topVisible}
        cargando={cargandoFilas}
        {...(filas.descubrir.length === 0
          ? {}
          : { meta: t(DEFAULT_LOCALE, 'home.top.meta.anilist') })}
      />

      {/* La parrilla va pegada al top: lo que se emite esta semana es la mitad
          que le faltaba al descubrimiento, y la otra mitad son las novedades,
          que van justo detrás. */}
      <ParrillaRow dias={dias} cargando={cargandoFilas} caido={filas.parrillaCaida === true} />

      <FeedRow
        items={novedadesVisibles}
        cargando={cargandoFilas}
        caido={filas.emisionesCaida === true}
        {...(filas.emisiones.length === 0
          ? { vacio: t(DEFAULT_LOCALE, 'home.feed.empty') }
          : {
              meta: t(DEFAULT_LOCALE, 'home.feed.meta.anilist'),
              vacio: t(DEFAULT_LOCALE, 'home.feed.empty.anilist'),
            })}
      />

      <FavoritesRow items={favoritos} cargando={cargandoFilas} />

      <GenreRow genres={generos} cargando={recomendaciones.state === 'loading'} />
    </section>
  )
}
