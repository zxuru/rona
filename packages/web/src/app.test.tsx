import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { App } from './app'
import { createMemoryHistory, HistoryProvider } from './router'

/**
 * Renderizado en servidor, sin DOM.
 *
 * Sirve para fijar qué pinta la aplicación en cada ruta sin necesidad de una
 * biblioteca de DOM, que no está en la tabla de Tech Stack. Lo que se comprueba
 * es el marcado de salida, no el comportamiento reactivo.
 */
function render(path: string): string {
  return renderToString(
    <HistoryProvider history={createMemoryHistory(path)}>
      <App />
    </HistoryProvider>,
  )
}

describe('App: pantallas', () => {
  test('la raíz es la pantalla de inicio, con su panel', () => {
    // La home arranca con el panel cargando: el primer render no depende de una
    // petición, que en servidor no hay.
    const html = render('/')

    expect(html).toContain('Inicio')
    expect(html).toContain('Recomendado para ti')
    expect(html).not.toContain('Aquí irán')
  })

  /**
   * El pie es de la aplicación entera. Va en el `Shell` y no en cada pantalla,
   * así que una ruta nueva lo hereda; y su texto sale del catálogo, como todo lo
   * que se lee. La prueba lo mira en dos rutas distintas para que no dependa de
   * la pantalla que se pinte.
   *
   * Las dos de reproducción son la excepción —ver el caso de abajo—: se miden
   * contra la ventana y el pie, que va después de la caja, las empujaba a un
   * desplazamiento de su altura.
   */
  test('las pantallas llevan el pie de la aplicación', () => {
    for (const path of ['/', '/settings']) {
      const html = render(path)

      expect(html).toContain('<footer class="shell__footer">')
      expect(html).toContain('Sin cuentas ni telemetría')
    }
  })

  test('las pantallas de reproducción no llevan el pie', () => {
    for (const path of ['/watch/fuente/titulo-1', '/library/1']) {
      const html = render(path)

      expect(html).not.toContain('<footer class="shell__footer">')
    }
  })

  test('la búsqueda tiene su propia pantalla, con su campo y su estado vacío', () => {
    const html = render('/search')

    expect(html).toContain('Buscar por título')
    expect(html).toContain('type="search"')
    expect(html).toContain('Escribe un título')
  })

  test('los ajustes tienen su propia pantalla, y arranca cargando', () => {
    const html = render('/settings')

    expect(html).toContain('Ajustes')
    expect(html).toContain('Cargando los ajustes')
    expect(html).not.toContain('los proveedores, las rutas de datos')
  })

  test('el detalle arranca con su esqueleto, sin esperar a la red', () => {
    // El primer render no puede depender de una petición: en servidor no hay
    // `useEffect`, y en el navegador la ficha llega después. Que la referencia
    // llegue a la petición se comprueba en las pruebas de la pantalla.
    const html = render('/anime/fuente/titulo-1')

    expect(html).toContain('Cargando la ficha')
    expect(html).toContain('aria-busy="true"')
  })

  test('el reproductor tiene su propia pantalla, y arranca cargando', () => {
    // La pantalla resuelve el stream en un efecto, así que en servidor se ve su
    // estado de carga. Que el `<video>` aparece con una fuente se prueba en las
    // pruebas del reproductor.
    const html = render('/watch/fuente/titulo-1')

    expect(html).toContain('Cargando el video')
    expect(html).not.toContain('Aquí irá')
  })

  test('la biblioteca tiene su pantalla y arranca leyendo la cola', () => {
    const html = render('/library')

    expect(html).toContain('Tu biblioteca')
    expect(html).toContain('Leyendo la cola')
  })

  test('el reproductor de una descarga arranca leyendo el archivo', () => {
    const html = render('/library/7')

    expect(html).toContain('Reproductor')
    expect(html).toContain('Leyendo la descarga')
  })
})

describe('App: cabecera', () => {
  test('muestra el nombre de la aplicación desde el catálogo', () => {
    expect(render('/')).toContain('RoNa')
  })

  test('los cinco destinos de navegación son enlaces reales', () => {
    const html = render('/')

    expect(html).toContain('href="/"')
    expect(html).toContain('href="/search"')
    expect(html).toContain('href="/profile"')
    expect(html).toContain('href="/library"')
    expect(html).toContain('href="/settings"')
  })

  /**
   * El destino actual se marca en la navegación.
   *
   * Sin `aria-current`, una cabecera de cinco destinos no dice dónde estás ni a
   * la vista ni para un lector de pantalla. La marca es una y sólo una: dos
   * destinos encendidos serían dos respuestas distintas a la misma pregunta.
   */
  test('marca el destino actual con aria-current', () => {
    const inicio = navegacion('/')
    const actualInicio = enlaceActual(inicio)
    // El texto del destino y su dibujo, dentro del enlace encendido: la marca
    // es una y sólo una, pero cada destino lleva las dos cosas.
    expect(actualInicio).toContain('>Inicio<')
    expect(actualInicio).toContain('<svg')
    expect(inicio.match(/aria-current="page"/g)).toHaveLength(1)

    const busqueda = navegacion('/search')
    expect(enlaceActual(busqueda)).toContain('>Buscar<')
    expect(busqueda.match(/aria-current="page"/g)).toHaveLength(1)

    // La ficha y el reproductor no son destinos de la cabecera: en ellos no se
    // enciende ninguno, porque volver a Inicio es un destino y no el estado.
    expect(navegacion('/anime/fuente/titulo-1')).not.toContain('aria-current="page"')
  })

  /**
   * La barra del móvil pinta los mismos cinco destinos.
   *
   * En una pantalla estrecha la cabecera se queda sin ellos —su hoja los
   * esconde— y la barra es la única navegación: si la lista se separara de la de
   * arriba, una pantalla podría quedarse sin salida. Se comprueba que los cinco
   * están, que el actual se enciende y que cada uno tiene su dibujo.
   */
  /**
   * El Perfil, al final de la cabecera.
   *
   * Es una pantalla de cuenta y no un destino del día a día: va detrás de los
   * mandos, pegado al borde derecho. El orden se mide en el marcado porque el
   * tabulador lo sigue, y `display: none` de la barra inferior no cambia el del
   * documento: si el Perfil volviera al centro, esta prueba lo diría.
   */
  test('el Perfil va al final de la cabecera, detrás de los mandos', () => {
    const html = render('/')
    const cabecera = /<header class="shell__header"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? ''
    expect(cabecera, 'falta la cabecera en el marcado').not.toBe('')

    const marca = cabecera.indexOf('class="shell__brand"')
    const destinos = cabecera.indexOf('<nav class="shell__nav"')
    const guia = cabecera.indexOf('class="shell__guia"')
    const perfil = cabecera.indexOf('shell__nav--separado')

    for (const [nombre, posicion] of Object.entries({
      marca,
      destinos,
      guia,
      perfil,
    })) {
      expect(posicion, `falta ${nombre} en la cabecera`).toBeGreaterThan(-1)
    }

    expect(marca).toBeLessThan(destinos)
    expect(destinos).toBeLessThan(guia)
    expect(guia).toBeLessThan(perfil)
  })

  test('el Perfil conserva su aria-current, fuera del grupo de destinos', () => {
    const trozo =
      /<nav class="shell__nav shell__nav--separado"[^>]*>([\s\S]*?)<\/nav>/.exec(
        render('/profile'),
      )?.[1] ?? ''

    expect(trozo, 'falta el grupo del Perfil').not.toBe('')
    expect(trozo).toContain('href="/profile"')
    expect(trozo).toContain('aria-current="page"')
    expect(trozo).toContain('>Perfil<')
    // El grupo de la izquierda ya no lo repite: una lista, una definición.
    expect(navegacion('/profile')).not.toContain('href="/profile"')
  })

  test('la barra inferior repite los cinco destinos, con dibujo y nombre oculto', () => {
    const html = render('/')
    const barra = /<nav class="barra"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? ''

    expect(barra, 'falta la barra inferior en el marcado').not.toBe('')
    expect(barra.match(/<a /g)).toHaveLength(5)
    expect(barra.match(/<svg/g)).toHaveLength(5)
    expect(barra).toContain('aria-current="page"')
    for (const destino of ['Inicio', 'Buscar', 'Perfil', 'Biblioteca', 'Ajustes']) {
      expect(barra).toContain(destino)
    }
    // En la pantalla sólo va el icono; el nombre sigue en el documento para el
    // lector de pantalla y para el nombre accesible del enlace.
    expect(barra.match(/class="barra__texto solo-lectores"/g)).toHaveLength(5)
  })

  test('el formato compacto vive en la cabecera de las listas', () => {
    for (const path of ['/', '/search']) {
      expect(render(path), `${path} no lleva el filtro en la cabecera`).toContain('filtro-compacto')
    }

    expect(render('/settings')).not.toContain('filtro-compacto')
  })

  /**
   * El enlace de salto y su destino.
   *
   * Es la primera parada del tabulador y apunta al `main`, que tiene que poder
   * recibir el foco para que el salto no se quede en un desplazamiento sin
   * foco. Se mide en el marcado porque es lo único que un `renderToString`
   * puede sujetar de una interacción de teclado.
   */
  test('la primera parada salta al contenido', () => {
    const html = render('/')

    expect(html).toContain('class="shell__saltar"')
    expect(html).toContain('href="#contenido"')
    expect(html).toContain('Saltar al contenido')
    expect(html).toContain('id="contenido"')
    expect(html).toContain('tabindex="-1"')
  })

  /**
   * El bloque de la navegación, que es donde se decide qué arrastra cada destino.
   *
   * Se mira el `<nav>` y no el documento entero: el conmutador de tipo también
   * enlaza a `/?tipo=movies`, así que una comprobación sobre todo el marcado no
   * distinguiría su enlace del de «Inicio».
   */
  function navegacion(path: string): string {
    const trozo = /<nav class="shell__nav"[^>]*>([\s\S]*?)<\/nav>/.exec(render(path))
    if (trozo === null) throw new Error(`la navegación no está en el marcado de ${path}`)

    return trozo[1] ?? ''
  }

  /** El cuerpo del enlace que lleva `aria-current="page"`, si lo hay. */
  function enlaceActual(nav: string): string {
    return /<a [^>]*aria-current="page"[^>]*>([\s\S]*?)<\/a>/.exec(nav)?.[1] ?? ''
  }

  /**
   * El formato que se mira viaja en los destinos de la navegación.
   *
   * Es lo que hace que el filtro **recuerde su estado** al pasar de la vitrina a
   * la búsqueda y vuelta: el formato vive en la dirección, y el destino que no lo
   * arrastra lo pierde. La marca no lo lleva —volver a la casa en «Todo» es el
   * punto de referencia—, y por eso se mide el `<nav>` y no la cabecera entera.
   */
  test('los destinos conservan el formato que se está mirando', () => {
    const nav = navegacion('/?formato=movie')

    expect(nav).toContain('href="/?formato=movie"')
    expect(nav).toContain('href="/search?formato=movie"')
  })

  test('en «Todo», que es el defecto, los destinos van sin el parámetro', () => {
    const nav = navegacion('/')

    expect(nav).toContain('href="/"')
    expect(nav).toContain('href="/search"')
    expect(nav).not.toContain('formato=')
  })

  test('desde la búsqueda en películas, Inicio vuelve a la vitrina en películas', () => {
    expect(navegacion('/search?formato=movie')).toContain('href="/?formato=movie"')
  })
})

describe('App: ruta desconocida', () => {
  test('dice que la ruta no existe', () => {
    expect(render('/no-existe')).toContain('Esa ruta no existe')
  })

  test('nombra la ruta pedida, que es la que leyó el enrutador', () => {
    // Este es el caso que el código anterior no cumplía: leía la ruta de
    // `window.location` en lugar del historial, así que en cualquier contexto
    // sin `window` el mensaje salía con la ruta vacía.
    expect(render('/no-existe')).toContain('/no-existe')
  })

  test('nombra una ruta anidada entera', () => {
    expect(render('/muy/raro/esto')).toContain('/muy/raro/esto')
  })
})

/**
 * App: la caja de cada pantalla.
 *
 * La caja es la que decide si la pantalla llega a los bordes de la ventana o se
 * queda en la columna de lectura de 1200 px. Es una decisión de composición, y
 * por eso se mide en el marcado: la vitrina va a sangre —su marquesina cruza la
 * pantalla— y el reproductor va sin tope —el video se mide contra la ventana—.
 */
describe('App: la caja de la pantalla', () => {
  /** La clase del `<main>`, que es donde la decisión se ve. */
  function caja(path: string): string {
    const trozo = /<main class="([^"]*)"/.exec(render(path))
    if (trozo === null) throw new Error(`no hay <main> en el marcado de ${path}`)

    return trozo[1] ?? ''
  }

  test('la vitrina va a sangre', () => {
    expect(caja('/')).toContain('shell__main--ancha')
  })

  test('el reproductor va sin tope y con relleno', () => {
    const clase = caja('/watch/fuente/titulo-1')

    expect(clase).toContain('shell__main--sin-tope')
    // A sangre no: el relleno es el margen del video, y sin él quedaría pegado
    // al borde de la ventana.
    expect(clase).not.toContain('shell__main--ancha')
  })

  test('la ficha va a sangre y sin relleno', () => {
    const clase = caja('/anime/fuente/titulo-1')

    // Su banda cruza la pantalla y va pegada a la cabecera: el aire y la medida
    // los reparten las dos cajas de dentro, que es lo que mide `styles.test.ts`.
    expect(clase).toContain('shell__main--ficha')
    expect(clase).not.toContain('shell__main--ancha')
    expect(clase).not.toContain('shell__main--sin-tope')
  })

  test('la búsqueda y los ajustes se quedan en la columna de siempre', () => {
    for (const ruta of ['/search', '/settings']) {
      expect(caja(ruta), `la caja de ${ruta} cambió de ancho`).toBe('shell__main')
    }
  })
})
