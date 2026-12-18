# Spec: cliente nativo de escritorio

> **Nota de la rama `feat/sin-webview`.** Este archivo sustituye al contrato de la antigua SPA
> React (`packages/web`, retirada de esta rama). Conserva el nombre `SPEC-web-ui.md` y el module id
> `web-ui` por los enlaces existentes; el módulo es ahora el cliente Qt de `nativo/`. El plan de
> fases y lo que falta para Windows y Android viven en `docs/plan-sin-webview.md`.

Module id: `web-ui` · Depende de: la superficie HTTP de `provider-core`, `catalog-store`,
`media-proxy` y `recsys` · Paquete: `nativo/` (C++20 + Qt 6 Quick/QML, fuera de `packages/`)
Convenciones heredadas de `SPEC-rona.md`.

## Objective

Dar al usuario la misma experiencia que ani-cli en una **ventana nativa de escritorio**: llegar,
buscar, ver, continuar y recibir recomendaciones, sin WebView, sin Tauri, sin React y sin WebKit.
El motor sigue siendo el servidor Bun/TypeScript de `packages/`.

Éxito significa:

1. `bun run nativo` abre una ventana Qt con contenido útil en Inicio sin ningún paso manual.
2. Buscar no bloquea la ventana: los resultados se añaden por proveedor según llegan.
3. El vídeo se reproduce en la propia ventana (Qt Multimedia/FFmpeg), con fuentes y calidades,
   subtítulos VTT/SRT y saltos de opening/ending.
4. Inicio, Buscar y Ficha muestran portadas reales cuando el servidor las tiene; si faltan o
   fallan, la tarjeta conserva sus iniciales.
5. La construcción y el ejecutable de Linux no enlazan ni arrancan WebKitGTK, WebView2, Tauri,
   React ni Vite.

## Alcance de hoy

| Pantalla | Qué hace | Qué falta |
|---|---|---|
| **Inicio** | Continuar viendo con barra de progreso, «Ep. N · X min restantes» y «Quitar del historial» como icono al pasar el ratón; «Recomendado para ti» (`/api/recommendations`) y banda de géneros derivada de sus etiquetas reales; Novedades, Tendencias, Favoritos y Quiero ver; esqueleto de 2×5 tarjetas durante la carga y error con «Reintentar»; meta «año · tipo · n.º de episodios» sólo con datos reales | El resto de tramos de la antigua web (destacado, parrilla de emisión, filas de gusto) |
| **Buscar** | Campo con 280 ms de espera y búsqueda incremental por SSE; rejilla de resultados; 8 tarjetas de esqueleto mientras busca; estados de vacío inicial («¿Qué quieres ver?»), cero resultados con «Borrar búsqueda» y error con «Reintentar»; chip «Filtro +18 activo · Cambiar en Ajustes» cuando `adultContent` está activo (sin cifra inventada: el servidor no informa cuántos ocultó) | Búsqueda dentro de resultados o filtros avanzados |
| **Ficha** | Columna centrada de hasta 1160 px; portada 200×300; chips traducidos de formato, año, estado y número de episodios; título, géneros, estudio y sinopsis plegada a 4 líneas con «Leer más»/«Leer menos»; acción principal contextual («Continuar Ep. N», «Ver Ep. N», «Volver a ver», «Ver película»/«Continuar película»); Favoritos, «Quiero ver» y «Marcar como visto» con variante `activo`; lista de episodios en una sola superficie con número, título, duración, modalidad, porcentaje y minutos restantes, barra de progreso y chip «Visto»; sólo el episodio sugerido lleva «Ver» primario y «Descargar» queda visible con opacidad reducida; resumen «N vistos · N en curso · N restantes»; 24 filas por lote con «Mostrar más episodios»; fila «Relacionados» con `/api/anime/:p/:r/related`; esqueleto (portada 200×300, título, chips, 3 barras de sinopsis, botones y 6 filas de 58 px) y error con «Reintentar» | Marcar un episodio suelto como visto (la API no tiene esa ruta: se deriva del progreso); relaciones de AniList (`/anilist-related`); miniaturas por episodio (AniList sólo las da en `streamingEpisodes` para algunos títulos y no en emisión reciente) |
| **Reproductor** | Interfaz de cristal con degradados, progreso y volumen propios; un único botón «Ajustes del episodio» abre la tarjeta lateral con fuentes/calidades y subtítulos VTT/SRT; cambio de fuente conservando posición, siguiente fuente automática si falla y «Reintentar» con `refresh`; subtítulos con fondo negro al 70 %, 22 px, máximo 2 líneas; saltos opening/ending/resumen; clic en el vídeo pausa/reproduce (en pausa, símbolo central de 64 px sin texto; al reanudar, confirmación central de 600 ms); doble clic y `F` alternan pantalla completa; teclado Espacio/K, ←/→ ±10 s (Shift ±30 s), ↑/↓ volumen ±5 %, M silencio, Escape con prioridad panel → pantalla completa → salir; barras superior e inferior, botón de salto y símbolo de pausa se funden juntos en 280 ms a los 3 s sin movimiento real del ratón (reproduciendo o en pausa, también en pantalla completa) y vuelven al moverlo sobre el vídeo o pulsar una tecla; siempre visibles en carga/error/búfer/atasco/panel/fin; «Cargando episodio…», «Almacenando en búfer…» a los 2 s y «La reproducción se detuvo» a los 4 s con «Reintentar»/«Elegir otra fuente»; «Siguiente episodio» al terminar; barra lateral oculta; guardado cada 10 s y parada/guardado al salir por cualquier ruta | Pistas ASS; selector de pista de audio; lanzar mpv; autoavance de episodio y cuenta atrás |
| **Descargas** | Lista las descargas, crea desde la ficha, pausa, reanuda, quita y enseña carpeta y espacio libre/ocupado; sondea mientras hay trabajo activo | Elegir carpeta, convertir a MP4, borrar completadas en bloque, reproducir el archivo bajado; verificar una bajada completa en local (el motor rechaza loopback) |
| **Ajustes** | Tema sistema/oscuro/claro, idioma es/en, proveedores con estado y motivo de rechazo, activar/desactivar, orden automático por velocidad o manual, contenido para adultos, aviso de modo restringido y rutas de datos | Presencia de Discord, alta/instalación de plugins o repositorios; `locked` es de sólo lectura porque lo fija el servidor (`RONA_LOCKED`) |

La interfaz usa iconos SVG monocromos propios (`nativo/qml/iconos/*.svg`, trazo 1,75 sobre
lienzo de 24) a través de `Icono.qml` y del proveedor `image://icono`; `Boton.qml` ofrece variantes
primaria, secundaria, icono y activo (36×36 mínimo, radio 9), hover, pressed, disabled, anillo de
foco de teclado de 2 px y tooltip con el atajo cuando existe. La variante `activo` tiñe de coral
un botón ya seleccionado sin convertirlo en primario; los botones sobre el vídeo usan `sobreVideo`
(cristal oscuro, texto claro) y el panel del reproductor es una tarjeta flotante con radio 18.

Fuera de esta rama y pendientes: watch party y cast, actualizador, Windows, Android y Android TV.

## Contrato

Superficie HTTP que el cliente nativo consume hoy. Las formas exactas viven en
`packages/core/src/api.ts` y en los esquemas de `packages/server`; este documento nombra las rutas.

```
GET  /api/feed                        novedades de los proveedores
GET  /api/trending                    tendencias
GET  /api/watch/recent                «continuar viendo»
GET  /api/favorites                   favoritos
GET  /api/plan-to-watch               «quiero ver»
GET  /api/watched-titles              títulos marcados como vistos
GET  /api/search?q=                   SSE: resultados por proveedor según llegan
GET  /api/anime/:providerId/:ref      ficha (detalle)
GET  /api/anime/:providerId/:ref/episodes
                                      todas las páginas de episodios (hasMore)
GET  /api/anime/:providerId/:ref/watched
                                      episodios vistos y porcentaje del título
GET  /api/anime/:providerId/:ref/related
                                      hermanos de saga locales (item de tarjeta)
GET  /api/anime/:providerId/:ref/enrichment
                                      id de AniList del título, si existe
GET  /api/recommendations?limit=10    motor de recomendaciones: items con ref, tags y motivo,
                                      y coldStart
POST /api/favorites                   { ref, value } -> 204; alterna favorito
POST /api/plan-to-watch               { ref, value } -> 204; alterna «quiero ver»
POST /api/watched-titles              { ref, value } -> 204; marca o quita el título como visto
DELETE /api/watch/episode?provider=&episode=
                                      quita el episodio del historial -> 204
POST /api/stream/resolve              body con episodio, modo y, si se reintenta, refresh y
                                      calidad preferida; devuelve fuentes y pistas de subtítulos
GET  /stream/:ticket                  proxy de bytes; las URLs de las fuentes apuntan aquí
GET  /api/subtitles/:ticket           proxy de subtítulos VTT/SRT
GET  /api/skip-times/:id/:episode     intervalos de opening, ending y resumen
GET  /api/settings                    ajustes, proveedores, modo restringido y rutas de datos
PATCH /api/settings                   parche parcial: theme, language, autoSpeedPriority,
                                      providerPriority, disabledProviders, adultContent;
                                      no acepta `locked`
GET  /api/downloads                   lista de descargas
POST /api/downloads                   { providerId, animeRef, episodeRef, mode } -> 201 { id }
GET  /api/downloads/space             carpeta, libre, total y ocupado por completas
POST /api/downloads/:id/pause         pausa -> 204
POST /api/downloads/:id/resume        reanuda -> 204
DELETE /api/downloads/:id             quita la descarga -> 204
POST /api/watch                       crear una entrada de visionado
PATCH /api/watch/:id                  guardar la posición
GET  /api/cover/:providerId/:ref      portada real a través del servidor
```

## Arranque y sesión

- `nativo/src/servidor.cpp` lanza `bun run packages/cli/src/index.ts --no-open` como proceso hijo.
- Lee de la salida estándar la línea `RONA_BOOT {"port":…,"url":"…"}` y hace una petición `GET` a
  esa URL sin seguir redirecciones: el servidor contesta `302` con `Set-Cookie: nn_session=…`.
- Con la cookie y la URL base configura `Api` y `Portadas`. Las mutaciones llevan la cabecera
  `Origin` del servidor local. La cookie vive en memoria y no se escribe a disco.
- `--url <url>` o `RONA_NATIVA_URL` conectan a un servidor ya arrancado en vez de lanzar uno.
- Al cerrar la ventana se pide el cierre ordenado del servidor por la entrada estándar
  (`shutdown\n`).

## Reglas de la interfaz nativa

- **Sin WebView.** Todo se dibuja con Qt Quick/QML (`nativo/qml/`); los datos salen por Qt Network;
  el vídeo, por Qt Multimedia con backend FFmpeg. No hay HTML, JavaScript de página ni puente a un
  navegador incrustado.
- **Tokens en un solo sitio.** Color, radio y familias viven en `nativo/qml/tema.js`; el detalle
  está en `DESIGN.md`.
- **Portadas por el servidor.** `nativo/src/portadas.cpp` implementa `QQuickImageProvider` bajo
  `image://portada/…`, pide `/api/cover/…` con la cookie, guarda la imagen en una caché en memoria y
  la entrega a QML. La pieza pinta iniciales y degradado de reserva mientras tanto o si falla.
- **Respuestas viejas se descartan.** Las resoluciones de fuentes y los saltos usan generaciones
  para que una respuesta tardía de un episodio anterior no pise la reproducción actual. Los
  subtítulos se cachean por URL.
- **Fallo de fuente visible.** Si una fuente no reproduce, el reproductor pasa a la siguiente y lo
  avisa; cuando fallan todas, aparece «Reintentar», que vuelve a resolver con `refresh` y la
  calidad preferida. Si se cambia de fuente a mano, se conserva la posición.
- **Subtítulos como texto.** El cliente descarga VTT/SRT con su cookie, analiza WebVTT/SubRip y
  pinta el texto sobre el vídeo. Las pistas ASS se omiten.
- **Saltos acotados.** Se piden tras resolver el id de AniList con `/enrichment` y tener duración;
  el botón sólo aparece si la posición cae dentro de un intervalo conocido y sólo para episodios
  con número entero.
- **Ajustes editables y confirmados.** La pantalla de Ajustes manda `PATCH /api/settings` con
  sólo el campo que cambia y, tras el 204, relee `GET /api/settings` para pintar el estado real.
  El tema y el idioma se aplican en toda la ventana con los singletons `Tema` y `Textos`. El modo
  restringido (`locked`) sólo se lee y se explica: lo fija el servidor al arrancar y el `PATCH`
  lo rechaza; no se inventa un interruptor.
- **Biblioteca como la API.** Favoritos, «Quiero ver» y «Marcar como visto» se escriben con
  `POST` y `value` booleano, y el estado de la ficha y de Inicio sale de releer las listas reales.
  La baja del historial va por referencia del episodio (`DELETE /api/watch/episode`). No hay ruta
  para marcar un episodio aislado como visto: los episodios vistos salen de
  `GET /api/anime/:providerId/:ref/watched`, alimentado por el progreso de reproducción.
- **Descargas sin simular.** Listar, crear, pausar, reanudar, quitar y espacio se piden a la API
  real; la interfaz no crea estados de descarga locales. El sondeo sólo está activo mientras hay
  filas en cola o bajando.
- **Carga y error visibles.** `Esqueleto.qml` es un rectángulo de radio 10 y color `Tema.superficie`
  con pulso de opacidad 0,55→1,0 en 1200 ms; ocupa las mismas medidas que el contenido real. Inicio
  pinta 2 filas de 5 tarjetas de 158×204, Buscar 8 tarjetas de 158×204 y Ficha portada 190×270, dos
  barras de título, tres de sinopsis y 6 filas de 58 px. Si la petición falla, el esqueleto se
  sustituye por un mensaje claro y «Reintentar».
- **Teclado del reproductor sin robar campos de texto.** Las teclas se atienden en la raíz del
  reproductor cuando la ventana tiene el foco y el foco activo no es un campo de texto. Escape
  primero cierra el panel de ajustes del episodio, después sale de pantalla completa y sólo al
  final vuelve al mismo destino que «Volver» (la ficha de origen o la sección anterior), guardando
  la posición una sola vez y dejando el `MediaPlayer` detenido.
- **Paridad acotada a la API real.** Inicio consume `/api/recommendations` y deriva los géneros de
  las etiquetas de sus piezas; Ficha consume `/api/anime/:p/:r/related`; el reproductor ofrece
  «Siguiente episodio» con el siguiente elemento real de la lista de episodios cargada. No se
  construyen rutas que el servidor no exponga (watch party, cast, gusto o parrilla de AniList).

## Estructura del módulo

```
nativo/
├─ CMakeLists.txt              ejecutable rona-nativa y prueba de integración
├─ src/
│  ├─ main.cpp                 arranque de Qt Quick, contexto QML y tarea de captura
│  ├─ servidor.h/.cpp          proceso hijo Bun, RONA_BOOT, canje de cookie y cierre
│  ├─ api.h/.cpp               cliente HTTP/SSE, ficha, episodios, fuentes, subtítulos, saltos,
│  │                           ajustes y visionado
│  ├─ portadas.h/.cpp          QQuickImageProvider con caché en memoria
│  ├─ iconos.h/.cpp            QQuickImageProvider que tiñe y rasteriza los SVG propios
│  └─ subtitulos.h/.cpp        análisis de WebVTT y conversión de SRT
├─ qml/
│  ├─ Main.qml                 ventana, barra lateral, pila de pantallas, tema, idioma y avisos
│  ├─ qmldir                   singletons Tema y Textos
│  ├─ tema.js                  tokens claros/oscuros reactivos y utilidades de portada, duración y bytes
│  ├─ textos.js                textos de interfaz en español e inglés
│  ├─ iconos/                  SVG monocromos propios (23) e iconos.qrc
│  ├─ paginas/                 Inicio, Buscar, Ficha, Reproductor, Descargas y Ajustes
│  └─ componentes/             Pieza, Fila, Boton, Icono y Esqueleto
├─ pruebas/                    integración contra el servidor Bun real, sondas QML y siembra de caché
└─ README.md                   requisitos, comandos y límites conocidos
```

## Success Criteria

- [x] El cliente lanza el servidor Bun, canjea la cookie y pide la API real. **Medido en la prueba
      de integración de `nativo/pruebas/`** (`bun run nativo:test`).
- [x] Inicio muestra Continuar viendo, Novedades, Tendencias y Favoritos con datos del servidor de
      fixture. **Medido en `nativo:test` y en captura de la ventana.**
- [x] Buscar muestra resultados incrementales por SSE. **Medido en `nativo:test`; la ventana se
      comprobó con captura.**
- [x] La portada real llega con la cookie y se decodifica para Inicio, Buscar y Ficha; si falta, la
      pieza conserva iniciales. **Medido con `portadaRealLlegaConCookieYSeDecodifica` y captura.**
- [x] `stream/resolve` alimenta el selector de fuentes y calidades y el reintento con `refresh`
      devuelve tickets nuevos. **Medido en `resuelveFuentesCalidadesYSubtitulos` y
      `reintentoConRefreshTraeTicketsNuevos`.**
- [x] Los subtítulos VTT/SRT se descargan con cookie y se analizan; las pistas ASS se filtran.
      **Medido en `subtitulosSeDescarganConCookieYSeAnalizan` y `analizaVttConFormatosYSuciedad`.**
      No se probó con una fuente real de internet ni con el texto superpuesto sobre vídeo en una
      ventana visible.
- [x] Los saltos de opening y ending salen de `/enrichment` y `/api/skip-times` con datos
      sembrados en la caché real; **AniSkip no se consultó online** (`RONA_ANISKIP_OFFLINE=1`).
- [x] Favoritos, «Quiero ver», marcar visto y quitar del historial desde el cliente. **Medido
      contra el servidor real en `favoritosQuieroVerYVistoSeMarcanYDesmarcan` y
      `marcarVistoOcultaDeContinuarYQuitarDelHistorialLoBorra`; los botones de Ficha e Inicio se
      pulsan en la sonda QML `prueba-pantallas`.**
- [x] Paginación de episodios más allá de la primera página. **Medido en
      `cargaTodasLasPaginasDeEpisodios`.**
- [ ] Descargas desde el cliente nativo. **Listar, crear, pausar, reanudar, quitar y espacio se
      probaron contra la API real (`descargasSeCreanPausanReanudanResumenEspacioYEliminan`) y los
      botones en `prueba-pantallas`. No se verificó una bajada completa ni la pausa a mitad de
      transferencia: el motor de descargas rechaza destinos loopback y no hubo una fuente pública
      de prueba. Watch party y cast siguen pendientes.**
- [x] Ajustes de tema, idioma, proveedores, prioridad, contenido adulto y lectura del modo
      restringido. **Medido contra el servidor real en `ajustesSeLeenYSeParcheanContraElContratoReal`
      y `servidorBloqueadoExponeElModoYNoDejaCambiarlo`; tema claro y textos en inglés comprobados
      en captura de la ventana.**
- [x] Recomendaciones visibles en Inicio. **Medido contra la API real en `inicioTraeFilas`
      (`/api/recommendations` devuelve ref, título y etiquetas) y en `prueba-inicio`
      (`recomendacionesYGenerosSalenDeDatosReales`); la captura de Inicio muestra «Recomendado para
      ti». La banda de géneros se deriva de `tags` reales y se oculta sin etiquetas.**
- [x] Ficha con relaciones de saga. **Medido en `cargaFichaYEpisodios` (la llamada real a
      `/api/anime/fixture/aurora-nocturna/related` llega y emite lista) y en `prueba-pantallas`
      (la fila aparece sólo con datos de la ficha actual).**
- [x] Reproductor con clic, teclado, Escape por prioridades, pantalla completa, interfaz que se
      oculta con fundido (también en pausa), símbolo de pausa sin texto, un solo acceso a ajustes
      del episodio, estados de carga/búfer/atasco, subtítulos con fondo y «Siguiente episodio».
      **Medido en `prueba-reproductor` (`clicYTecladoAlternanPausaConIconoCentral`,
      `unSoloBotonAbreLosAjustesDelEpisodio`,
      `controlesSeOcultanSinMovimientoYVuelvenConTeclado`,
      `enPausaSeOcultanSimboloEInterfazConFundido`,
      `tecladoSaltaYControlaVolumenYSilencio`, `escapeRespetaPrioridadYAlSalirGuardaYDetiene`,
      `campoDeTextoConservaEspacio`, `cargaBufferYAtascoSeVenYOfrecenSalida`,
      `siguienteEpisodioApareceAlTerminar`) y en capturas offscreen con controles visibles, en
      pausa con el símbolo sin texto, panel abierto y a los 7 s sin interfaz.**
- [x] Esqueletos y estados de error con «Reintentar» en Inicio, Buscar y Ficha. **Medido en
      `prueba-inicio` (`errorDeCargaCambiaEsqueletoPorAvisoYReintento`), `prueba-buscar`
      (`estadosVacioSinResultadosErrorYFiltroAdultos`) y `prueba-pantallas`
      (`fichaErrorMuestraAvisoYReintento`); captura offscreen de Inicio con esqueleto.**
- [x] Ficha rediseñada: chips traducidos, sinopsis plegable, acción principal contextual,
      marcas con variante `activo`, lista de episodios en una sola superficie con progreso y
      resumen, y carga por lotes de 24 filas. **Medido en
      `prueba-pantallas::fichaAlternaMarcasDescargaYEnseniaEpisodiosVistos` (etiquetas legibles,
      «Leer más»/«Leer menos», «Ver Ep. 1» → «Continuar Ep. 2», resumen en singular, variantes de
      «Ver» y «Mostrar más episodios (quedan 6)») y en capturas offscreen con y sin progreso.**
- [x] Iconos propios teñibles, botones con variantes, hover/pressed/disabled, anillo de foco y
      tooltips; barra lateral con iconos. **Medido en capturas offscreen y en las pruebas QML que
      pulsan los botones reales; el contraste de todos los estados no se midió con herramienta.**
- [ ] Navegación completa por teclado fuera del reproductor, lector de pantalla y contraste medido
      en todo el cliente. **Pendiente:** el reproductor y el anillo de foco de `Boton` están
      probados; no se hizo una auditoría de orden de tabulación ni de contraste.**
- [ ] Compilación y ejecución en Windows y Android. **Pendiente: no hay toolchain aquí.**

## Boundaries

**Always**

- Consumir la API por HTTP con la cookie de sesión; no leer la base SQLite ni importar lógica de
  servidor desde C++/QML.
- Tratar todo dato de proveedor como hostil: títulos, sinopsis, géneros y URLs. Las URLs devueltas
  por `stream/resolve` sólo se aceptan si apuntan a `/stream/` o `/api/subtitles/` del servidor
  local; las portadas pasan por `/api/cover/`.
- Pintar los subtítulos como texto plano; no interpretar HTML ni etiquetas enriquecidas de una
  pista.
- Mantener los tokens visuales en `tema.js` y las pantallas en `nativo/qml/paginas/`.
- Compilar (`bun run nativo:build`) y pasar `bun run nativo:test` antes de commitear cambios en
  `nativo/`.

**Ask first**

- Añadir módulos de Qt o dependencias nuevas al cliente.
- Añadir una pantalla con datos de un tercero o abrir un origen de red distinto del servidor local.
- Cambiar la paleta de `tema.js`.
- Cambiar el contrato HTTP que consume el cliente (es cambio de spec de servidor).

**Never**

- Reintroducir WebView, Tauri, React, React Native, Vite, WebKitGTK, WebView2, `hls.js`,
  `driver.js` o Playwright.
- Cargar portadas, subtítulos o vídeo directamente desde el upstream saltándose el servidor local.
- Escribir, leer o persistir la cookie de sesión en disco o en QML.
- Declarar hecha una pantalla o plataforma sin compilarla y probarla.

## Open Questions

1. ¿Watch party y cast tendrán pantalla nativa propia o se declaran fuera del cliente Qt?
2. ¿Los subtítulos ASS se convierten a VTT en el servidor o se descartan definitivamente en el
   cliente?
3. ¿Se añade autoavance de episodio con cuenta atrás o «Siguiente episodio» se queda como botón
   explícito al terminar?
4. ¿Se incorporan la parrilla de emisión y las filas de gusto de la antigua web cuando sus rutas
   estén verificadas en el cliente?
