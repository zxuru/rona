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
| **Inicio** | Continuar viendo, Novedades, Tendencias y Favoritos en filas horizontales | Quitar del historial; el resto de tramos de la antigua web |
| **Buscar** | Campo con 280 ms de espera y búsqueda incremental por SSE; rejilla de resultados | Ninguno declarado en esta pantalla |
| **Ficha** | Portada, sinopsis, géneros, estado y lista de episodios; botón «Ver» por episodio | Favoritos y «Quiero ver», marcar visto y paginar más allá de la primera página |
| **Reproductor** | Selector de fuentes y calidades, cambio de fuente conservando posición, siguiente fuente automática si falla, «Reintentar» con `refresh`, subtítulos VTT/SRT sobre el vídeo, saltos de opening/ending/resumen, pausa, avance y guardado cada 10 s | Pistas ASS; selector de pista de audio; lanzar mpv |
| **Ajustes** | Proveedores activos, rutas de datos y botón «Actualizar» | Editar tema, idioma, proveedores, prioridad, contenido adulto o modo bloqueado |

Fuera de esta rama y pendientes: recomendaciones en pantalla, descargas, watch party y cast,
bandeja, instancia única, actualizador, Windows, Android y Android TV.

## Contrato

Superficie HTTP que el cliente nativo consume hoy. Las formas exactas viven en
`packages/core/src/api.ts` y en los esquemas de `packages/server`; este documento nombra las rutas.

```
GET  /api/feed                        novedades de los proveedores
GET  /api/trending                    tendencias
GET  /api/watch/recent                «continuar viendo»
GET  /api/favorites                   favoritos
GET  /api/search?q=                   SSE: resultados por proveedor según llegan
GET  /api/anime/:providerId/:ref      ficha (detalle)
GET  /api/anime/:providerId/:ref/episodes
                                      primera página de episodios (hoy no se piden más páginas)
GET  /api/anime/:providerId/:ref/enrichment
                                      id de AniList del título, si existe
POST /api/stream/resolve              body con episodio, modo y, si se reintenta, refresh y
                                      calidad preferida; devuelve fuentes y pistas de subtítulos
GET  /stream/:ticket                  proxy de bytes; las URLs de las fuentes apuntan aquí
GET  /api/subtitles/:ticket           proxy de subtítulos VTT/SRT
GET  /api/skip-times/:id/:episode     intervalos de opening, ending y resumen
GET  /api/settings                    proveedores activos y rutas de datos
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
- **Ajustes de sólo lectura.** El cliente muestra lo que devuelve `GET /api/settings`; no escribe
  ajustes todavía.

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
│  ├─ Main.qml                 ventana, barra lateral, pila de pantallas, avisos
│  ├─ tema.js                  tokens visuales y utilidades de portada y duración
│  ├─ paginas/                 Inicio, Buscar, Ficha, Reproductor y Ajustes
│  └─ componentes/             Pieza, Fila y Boton
├─ pruebas/                    integración contra el servidor Bun real y siembra de caché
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
- [ ] Recomendaciones visibles en Inicio o en otra pantalla nativa. **Pendiente.**
- [ ] Favoritos, «Quiero ver», marcar visto y quitar del historial desde el cliente. **Pendiente.**
- [ ] Paginación de episodios más allá de la primera página. **Pendiente.**
- [ ] Descargas, watch party y cast desde el cliente nativo. **Pendiente.**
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
