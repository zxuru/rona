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
| **Inicio** | Continuar viendo con «Quitar del historial», Novedades, Tendencias, Favoritos y Quiero ver en filas horizontales | El resto de tramos de la antigua web |
| **Buscar** | Campo con 280 ms de espera y búsqueda incremental por SSE; rejilla de resultados | Ninguno declarado en esta pantalla |
| **Ficha** | Portada, sinopsis, géneros, estado y lista de episodios; botones Favoritos, «Quiero ver» y «Marcar como visto»; «Visto» o porcentaje por episodio y «Descargar» | Paginar más allá de la primera página; marcar un episodio suelto como visto (la API no tiene esa ruta: se deriva del progreso de reproducción) |
| **Reproductor** | Selector de fuentes y calidades, cambio de fuente conservando posición, siguiente fuente automática si falla, «Reintentar» con `refresh`, subtítulos VTT/SRT sobre el vídeo, saltos de opening/ending/resumen, pausa, avance y guardado cada 10 s | Pistas ASS; selector de pista de audio; lanzar mpv |
| **Descargas** | Lista las descargas, crea desde la ficha, pausa, reanuda, quita y enseña carpeta y espacio libre/ocupado; sondea mientras hay trabajo activo | Elegir carpeta, convertir a MP4, borrar completadas en bloque, reproducir el archivo bajado; verificar una bajada completa en local (el motor rechaza loopback) |
| **Ajustes** | Tema sistema/oscuro/claro, idioma es/en, proveedores con estado y motivo de rechazo, activar/desactivar, orden automático por velocidad o manual, contenido para adultos, aviso de modo restringido y rutas de datos | Presencia de Discord, alta/instalación de plugins o repositorios; `locked` es de sólo lectura porque lo fija el servidor (`RONA_LOCKED`) |

Fuera de esta rama y pendientes: recomendaciones en pantalla, watch party y cast,
bandeja, instancia única, actualizador, Windows, Android y Android TV.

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
GET  /api/anime/:providerId/:ref/enrichment
                                      id de AniList del título, si existe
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
│  └─ subtitulos.h/.cpp        análisis de WebVTT y conversión de SRT
├─ qml/
│  ├─ Main.qml                 ventana, barra lateral, pila de pantallas, tema, idioma y avisos
│  ├─ qmldir                   singletons Tema y Textos
│  ├─ tema.js                  tokens claros/oscuros reactivos y utilidades de portada, duración y bytes
│  ├─ textos.js                textos de interfaz en español e inglés
│  ├─ paginas/                 Inicio, Buscar, Ficha, Reproductor, Descargas y Ajustes
│  └─ componentes/             Pieza, Fila y Boton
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
- [ ] Recomendaciones visibles en Inicio o en otra pantalla nativa. **Pendiente.**
- [ ] Navegación completa por teclado, nombres accesibles y contraste medido en el cliente nativo.
      **Pendiente.**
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

1. ¿La paginación de episodios se resuelve pidiendo todas las páginas al abrir la ficha o con un
   botón «Cargar más»? Hoy sólo se pide la primera página.
2. ¿Los subtítulos ASS se convierten a VTT en el servidor o se descartan definitivamente en el
   cliente?
3. ¿Qué ajustes entran primero en el cliente nativo: tema e idioma, o gestión de proveedores y
   prioridad?
