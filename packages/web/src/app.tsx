/**
 * Composición de la interfaz.
 *
 * En este punto del plan las pantallas son marcadores: cada una dice qué irá
 * ahí. Lo que ya es real es el enrutado sin recarga, los enlaces y los textos
 * desde el catálogo.
 */

import { DEFAULT_LOCALE, type Locale } from '@rona/core/i18n'
import type { MediaFormat } from '@rona/core/models'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useCapabilities } from './capabilities'
import { BarraInferior } from './components/BarraInferior'
import { IconLabel } from './components/IconLabel'
import { DetailPage } from './features/detail/DetailPage'
import { LibraryPage } from './features/downloads/LibraryPage'
import { LibraryPlayerPage } from './features/downloads/LibraryPlayerPage'
import { BotonGuia } from './features/guia/BotonGuia'
import { ANCLAS } from './features/guia/guia'
import { useGuia } from './features/guia/useGuia'
import { HomePage } from './features/home/HomePage'
import { WatchPage } from './features/player/WatchPage'
import { HistoryPage } from './features/profile/HistoryPage'
import { ProfilePage } from './features/profile/ProfilePage'
import { SearchPage } from './features/search/SearchPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { useAppTheme } from './features/settings/useSettings'
import { AccionesDelPie } from './features/soporte/AccionesDelPie'
import { TastePage } from './features/taste/TastePage'
import { FiltroFormato } from './features/tipo/FiltroFormato'
import { formatoFromPath, sinTipo, tieneTipoRetirado } from './features/tipo/tipo'
import { t, useLocale } from './i18n'
import { routeTitleParts, useDocumentTitle } from './lib/document-title'
import { destinoDeNav, esNavActual, type NavItem, visibleNavItems } from './nav'
import {
  Link,
  type RouteMatch,
  type RouteName,
  tocaVolverArriba,
  useNavigate,
  usePath,
  useRoute,
} from './router'

const LOCALE: Locale = DEFAULT_LOCALE

/**
 * Un destino de la navegación, con su dibujo y su nombre.
 *
 * La cabecera lo pinta dos veces —el grupo de destinos y el Perfil, que va
 * aparte—, y las dos formas tienen que ser la misma: un solo sitio decide el
 * enlace, el `aria-current` y el ancla de la guía.
 */
function DestinoNav(props: {
  readonly item: NavItem
  readonly route: RouteName
  readonly formato: MediaFormat | undefined
}): ReactNode {
  const actual = esNavActual(props.item, props.route)

  return (
    <Link
      to={destinoDeNav(props.item, props.formato)}
      ariaCurrent={actual ? 'page' : undefined}
      {...(props.item.tour === undefined ? {} : { dataTour: props.item.tour })}
    >
      <IconLabel icon={props.item.icon} label={t(LOCALE, props.item.label)} />
    </Link>
  )
}

/** La caja de la pantalla, con lo que cada una pide de ella. */
function Shell(props: {
  readonly children: ReactNode
  /**
   * La vitrina va **a sangre**: su marquesina ocupa el ancho entero y el mosaico
   * reparte seis columnas, así que la caja del contenido —con su tope de ancho y
   * su relleno— la dejaría en una columna central.
   */
  readonly ancha?: boolean
  /**
   * La pantalla de reproducción, sin tope de ancho.
   *
   * El reproductor se mide contra la ventana —el video crece hasta el alto
   * disponible— y un tope de 1200 px le dejaría a los lados un margen que crece
   * con la pantalla. Conserva el relleno, que es su margen.
   */
  readonly sinTope?: boolean
  /**
   * La ficha, a sangre y sin relleno.
   *
   * Su banda cruza la ventana y va pegada al borde inferior de la cabecera, así
   * que la caja no puede tener ni tope ni aire: la medida del sitio la recuperan
   * las dos cajas de dentro —la de la banda y la del cuerpo—, que es lo que deja
   * el titular alineado con las columnas.
   */
  readonly ficha?: boolean
  /**
   * Las pantallas que no llevan el pie.
   *
   * Son las dos de reproducción, y por la misma razón por la que van sin tope:
   * se miden contra la ventana. El pie va después de la caja de la pantalla y
   * ocupa su alto —65 px de nota, filete y relleno—, así que pintarlo aquí
   * metía la sala entera en un desplazamiento de esa altura aunque el video
   * cupiera. En las demás pantallas el contenido es una columna que ya se
   * desplaza sola y el pie es la última línea, no un presupuesto.
   */
  readonly sinPie?: boolean
}): ReactNode {
  const caja = ['shell__main']
  if (props.ancha === true) caja.push('shell__main--ancha')
  if (props.sinTope === true) caja.push('shell__main--sin-tope')
  if (props.ficha === true) caja.push('shell__main--ficha')

  /*
    Los destinos de la navegación conservan el formato que se está mirando: al
    pasar de la vitrina a la búsqueda y vuelta, `?formato=movie` viaja en el
    enlace. La marca no lo hace —volver a la casa en «Todo» es el punto de
    referencia— y Ajustes tampoco, porque ahí no hay lista que partir.
  */
  const path = usePath()
  const route = useRoute()
  const formato = formatoFromPath(path)
  const navigate = useNavigate()
  const contenido = useRef<HTMLElement>(null)

  /*
    La dirección vieja se reescribe al entrar.

    `?tipo=` era la familia de contenido, retirada en T372. Se descarta el
    parámetro y se conservan el resto de la consulta y el formato: una dirección
    guardada o compartida abre la misma pantalla en vez de una vista distinta.
    Se hace con `replace` para no dejar en el historial una entrada que el botón
    de atrás volvería a limpiar.
  */
  useEffect(() => {
    if (!tieneTipoRetirado(path)) return

    navigate.replace(sinTipo(path))
  }, [navigate, path])
  /*
    El Perfil va aparte y al final, detrás de los mandos. La lista sigue siendo
    `NAV_ITEMS`: aquí se parte en dos grupos y la barra inferior recibe la
    completa, así que añadir un destino no obliga a tocar la cabecera.
  */
  const features = useCapabilities().features
  const visibles = visibleNavItems(features)
  const destinos = visibles.filter((item) => item.separado !== true)
  const separados = visibles.filter((item) => item.separado === true)
  /*
    La pantalla, no la consulta.

    Escribir en el buscador reemplaza `?q=` en cada pausa; si el foco se moviera
    con cada reemplazo, la casilla se vaciaría de foco a los 400 ms de teclear.
    Lo que cambia de pantalla es el camino, y sólo entonces el foco viaja al
    `main`: quien navega con el teclado sigue desde el contenido en vez de volver
    a recorrer la cabecera, y el lector de pantalla anuncia la pantalla nueva.
  */
  const camino = path.split('?')[0] ?? path
  const caminoAnterior = useRef(camino)

  /*
    La cabecera se guarda al bajar y vuelve cuando se sube de verdad.

    En un teléfono el alto de la cabecera es una franja que se resta a cada
    pantalla; al recorrer una lista larga, quedarse con ella quieta es gastar el
    sitio que pide el contenido. Se esconde después de bajar 16 px pasados los
    72 del principio, y no reaparece con el primer píxel hacia arriba: pide 48
    px de subida para no parpadear con el rebote del dedo. En el borde superior
    manda el «todo arriba» y se ve siempre. El foco también la devuelve (la hoja
    lo resuelve con `:focus-within`), así el teclado no se queda sin destinos.

    El ancho se mide aquí y no en la hoja porque el estado es de la cabecera:
    esconderla en escritorio no tendría sentido y el oyente no debe acumular
    desplazamiento que luego no se pinta.
  */
  const [cabeceraOculta, setCabeceraOculta] = useState(false)

  useEffect(() => {
    let anterior = window.scrollY
    let bajada = 0
    let subida = 0

    const alScroll = (): void => {
      if (!window.matchMedia('(max-width: 640px)').matches) {
        setCabeceraOculta(false)
        return
      }

      const y = window.scrollY
      const delta = y - anterior
      anterior = y

      if (y <= 8) {
        bajada = 0
        subida = 0
        setCabeceraOculta(false)
        return
      }

      if (delta > 0) {
        subida = 0
        bajada += delta
        if (y > 72 && bajada >= 16) setCabeceraOculta(true)
      } else if (delta < 0) {
        bajada = 0
        subida += -delta
        if (subida >= 48) setCabeceraOculta(false)
      }
    }

    window.addEventListener('scroll', alScroll, { passive: true })
    return () => window.removeEventListener('scroll', alScroll)
  }, [])

  useEffect(() => {
    if (caminoAnterior.current === camino) return

    setCabeceraOculta(false)

    const caminoViejo = caminoAnterior.current
    caminoAnterior.current = camino
    /*
      La pantalla nueva empieza arriba. El foco viaja al `main` con
      `preventScroll` —para no arrastrar el desplazamiento al cambiar de consulta
      en el buscador—, pero nadie devolvía la página al principio: una ficha
      abierta desde el final del mosaico aparecía a media altura. Las anclas de
      Ajustes no se rompen: su enlace es `#seccion` sobre el mismo camino y la
      regla deja el scroll en paz cuando hay hash.
    */
    if (tocaVolverArriba(caminoViejo, camino, window.location.hash)) {
      window.scrollTo(0, 0)
    }

    /*
      La pantalla que ya se ha llevado el foco lo conserva. La búsqueda enfoca su
      campo al abrirse, y este efecto —que corre después, de dentro hacia
      fuera— le devolvía el foco al `main` y dejaba la casilla sin escribir. Un
      foco explícito de la pantalla dice más que el de cortesía del armazón.
    */
    if (contenido.current?.contains(document.activeElement) === true) return

    contenido.current?.focus({ preventScroll: true })
  }, [camino])

  return (
    <div className="shell">
      <header
        className={cabeceraOculta ? 'shell__header shell__header--oculta' : 'shell__header'}
        data-tour={ANCLAS.cabecera}
      >
        {/*
          La primera parada del tabulador. Sin ella, cada pantalla empieza con
          los cinco destinos de la cabecera antes del contenido; con ella, quien
          navega con teclado salta al `main` con una pulsación.
        */}
        <a className="shell__saltar" href="#contenido">
          {t(LOCALE, 'nav.skip')}
        </a>
        <Link to="/" className="shell__brand">
          <img src="/brand/logo.svg" alt="" aria-hidden="true" />
          {t(LOCALE, 'app.name')}
        </Link>
        {route.name === 'home' || route.name === 'search' ? <FiltroFormato compacto /> : null}
        <nav className="shell__nav" aria-label={t(LOCALE, 'nav.primary')}>
          {destinos.map((item) => (
            <DestinoNav key={item.to} item={item} route={route.name} formato={formato} />
          ))}
        </nav>
        <BotonGuia />
        {separados.length === 0 ? null : (
          /*
            El grupo de la derecha lo empuja este `auto`, no un hueco fijo: así la
            cabecera se lee de fuera hacia dentro —marca, destinos, mandos y
            cuenta— y el Perfil queda pegado al borde. La etiqueta del grupo es el
            nombre del destino: dos navegaciones con el mismo nombre serían dos
            respuestas distintas a la misma pregunta.
          */
          <nav className="shell__nav shell__nav--separado" aria-label={t(LOCALE, 'nav.profile')}>
            {separados.map((item) => (
              <DestinoNav key={item.to} item={item} route={route.name} formato={formato} />
            ))}
          </nav>
        )}
      </header>
      <main className={caja.join(' ')} id="contenido" ref={contenido} tabIndex={-1}>
        {props.children}
      </main>
      {/*
        La barra del móvil se pinta siempre y la hoja decide si se ve: la consulta
        de ancho no existe en JavaScript y el conmutador de tipo sí —lo lee con
        `matchMedia`—, así que esconderla aquí obligaría a duplicar el punto de
        corte en los dos sitios.
      */}
      <BarraInferior />
      {/*
        El pie es de la aplicación y no de una pantalla: la promesa de que todo
        se queda en el equipo vale igual en la vitrina que en Ajustes, y una
        pantalla nueva lo hereda sin repetirlo. Las de reproducción son la
        excepción declarada en `sinPie`: se miden contra la ventana y el pie les
        roba el alto que el video necesita.
      */}
      {props.sinPie === true ? null : (
        <footer className="shell__footer">
          <div className="shell__footer-interior">
            <p className="shell__footer-nota">{t(LOCALE, 'app.footer')}</p>
            <AccionesDelPie />
          </div>
        </footer>
      )}
    </div>
  )
}

function _Pending(props: { readonly title: string; readonly body: string }): ReactNode {
  return (
    <section>
      <h1>{props.title}</h1>
      <p>{props.body}</p>
    </section>
  )
}

function screenFor(route: RouteMatch, path: string): ReactNode {
  switch (route.name) {
    case 'home':
      return <HomePage />
    case 'search':
      return <SearchPage />
    case 'detail':
      return (
        // La clave remonta la ficha al cambiar de título. Sin ella, React reutiliza
        // el componente y el estado de la anterior —la marca del usuario, el modo
        // de audio elegido— se cuela en la nueva mientras llega su respuesta.
        <DetailPage
          key={`${route.params.providerId ?? ''}:${route.params.ref ?? ''}`}
          providerId={route.params.providerId ?? ''}
          ref={route.params.ref ?? ''}
        />
      )
    case 'watch':
      return (
        // La clave remonta la pantalla al cambiar de episodio. Sin ella, React
        // reutiliza el componente y se queda con la posición del anterior: al
        // pasar al episodio de al lado, el video arrancaba donde iba el de
        // antes, y el visionado se seguía registrando contra el episodio viejo.
        <WatchPage
          key={`${route.params.providerId ?? ''}:${route.params.ref ?? ''}`}
          providerId={route.params.providerId ?? ''}
          ref={route.params.ref ?? ''}
        />
      )
    case 'settings':
      return <SettingsPage />
    case 'profile':
      return <ProfilePage />
    case 'taste':
      return <TastePage />
    case 'history':
      return <HistoryPage />
    case 'library':
    // La dirección vieja sigue abriendo la misma pantalla: un marcador de la
    // versión anterior no tiene por qué dejar de funcionar.
    case 'downloads':
      return <LibraryPage />
    case 'library-player':
      return <LibraryPlayerPage key={route.params.id ?? ''} id={route.params.id ?? ''} />
    case 'not-found':
      return (
        <section>
          <h1>{t(LOCALE, 'notFound.title')}</h1>
          <p>{t(LOCALE, 'notFound.body', { path })}</p>
          <Link to="/">{t(LOCALE, 'notFound.back')}</Link>
        </section>
      )
  }
}

export function App(): ReactNode {
  // El tema se aplica aquí: es de la aplicación entera, no de una pantalla.
  useAppTheme()
  // El idioma también: esta suscripción repinta el árbol entero cuando cambia,
  // aunque el cambio llegue de una pantalla que no es la raíz.
  useLocale()
  // La guía también: el recorrido de la primera vez y los faros de lo nuevo.
  useGuia()

  const route = useRoute()
  const path = usePath()

  // El título de la pestaña de las pantallas que no traen datos propios. La ficha
  // y el reproductor lo ponen ellos, con el nombre del título: si lo escribiera
  // este efecto, correría después del suyo —los efectos van de dentro hacia
  // fuera— y lo borraría.
  useDocumentTitle(routeTitleParts(route.name, path))

  return (
    <Shell
      ancha={route.name === 'home'}
      // Las dos pantallas de reproducción se miden contra la ventana: el video
      // crece hasta el alto disponible y un tope de 1200 px le dejaría a los
      // lados un margen que no gasta nada. En la biblioteca era además el motivo
      // de que los mandos del reproductor cayeran por debajo del pliegue.
      sinTope={route.name === 'watch' || route.name === 'library-player'}
      // Las mismas dos pantallas van sin pie: se miden contra la ventana y el
      // pie, que va después de la caja, les metía un desplazamiento de su alto.
      sinPie={route.name === 'watch' || route.name === 'library-player'}
      ficha={route.name === 'detail'}
    >
      {screenFor(route, path)}
    </Shell>
  )
}
