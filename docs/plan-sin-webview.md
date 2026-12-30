# Plan sin WebView

Rama de trabajo: **`feat/sin-webview`** (alterna a `main`, que conserva la aplicación React +
Tauri como referencia y red de seguridad).

Objetivo: que RoNa deje de depender de un WebView en todas las plataformas. La interfaz se dibuja
con herramientas nativas y el vídeo se reproduce con un motor multimedia nativo. El servidor y la
lógica de negocio en Bun/TypeScript se conservan en escritorio.

## Decisión de arquitectura

| Capa | Antes (`main`) | Ahora (`feat/sin-webview`) | Siguiente |
|---|---|---|---|
| Interfaz de escritorio | React 19 dentro del WebView de Tauri | **Qt 6 Quick/QML** en `nativo/` (Linux) y **WinUI 3 en C#** en `nativo-win/` (Windows) | completar paridad en ambos clientes |
| Ventana y empaquetado de escritorio | Tauri (WebKitGTK / WebView2 / WKWebView) | binario Qt `rona-nativa` y portable Windows; cliente WinUI en `nativo-win/` | empaquetar WinUI y firma por plataforma |
| Reproductor | `hls.js` + `<video>` | **Qt Multimedia** (backend FFmpeg) en Linux y **MediaPlayerElement/Media Foundation** en Windows | el nativo de cada plataforma (Media3 en Android) |
| Servidor y lógica | Bun + Hono + SQLite en `packages/*` | igual, sin cambios de arquitectura | mantener contrato de API |
| Proveedores | plugins TypeScript cargados en caliente | igual en escritorio | decidir hospedaje en Android |
| Android | Tauri + WebView + `packages/mobile-runtime` | retirado de esta rama | app Kotlin + Jetpack Compose + Media3 |
| Icono de bandeja y actualizador | Rust dentro de Tauri | pendiente | crate nativo / por plataforma |

No hay un kit que dé controles nativos de sistema en Linux, Windows y Android con una sola
interfaz. La lógica y la API sí se comparten; la interfaz se escribe una vez por plataforma.

## Ecosistema: una interfaz nativa por plataforma, un mismo progreso

Decisión (18 de diciembre de 2026): cada plataforma tiene su cliente nativo optimizado para su
sistema y no se busca una única interfaz que sirva para todas. Lo que se comparte es el progreso
de visualización y el resto del perfil (favoritos, «quiero ver», visto y ajustes), para que se
pueda empezar un episodio en un dispositivo y continuarlo en otro.

| Plataforma | Interfaz | Reproductor |
|---|---|---|
| Linux | Qt 6 Quick/QML (`nativo/`) | Qt Multimedia con FFmpeg |
| Windows | WinUI 3 en C# (`nativo-win/`, cliente propio de Windows) | Media Foundation/MediaPlayerElement |
| Android y TV | Kotlin + Jetpack Compose | Media3/ExoPlayer |

El progreso no vive en la interfaz: vive en el servidor Bun (`packages/server` y SQLite), que es la
única fuente de verdad. `watch_event` guarda una fila por visionado (episodio, modo, `position_s`,
`duration_s`, `started_at`, `finished`) y la API ya expone el contrato que cualquier cliente
necesita, sin nada específico de Qt, WinUI ni Android:

| Ruta | Para qué sirve |
|---|---|
| `POST /api/watch` | Abre el visionado y devuelve su `id`. |
| `PATCH /api/watch/:id` | Mueve la posición y calcula si el episodio queda terminado. |
| `GET /api/watch/recent` | Alimenta «Continuar viendo». |
| `GET /api/watch/history` y `DELETE /api/watch/episode` | Historial y «quitar del historial». |
| `GET /api/anime/:proveedor/:ref/watched`, `/api/watched-titles`, favoritos y «quiero ver» | Resto del perfil. |
| `GET/POST/PATCH/DELETE /api/lists` y `/api/lists/:id/items` | Listas personalizadas del usuario, aparte de favorito, visto y quiero ver. |
| `GET /api/profile`, `/api/profile/export`, `/api/profile/import` | Perfil completo y su exportación e importación (versión 2 con listas; la 1 se sigue leyendo). |

El cliente sólo tiene que hablar HTTP con la cookie de sesión. Los clientes Qt y WinUI ya lo hacen;
una app Android que use el mismo servidor comparte progreso sin tocar la base de datos ni crear
otro almacén.

Lo que falta para que el ecosistema funcione de verdad:

- [ ] **Un servidor común.** Hoy cada cliente arranca su propio servidor local con su propia base.
      El servidor ya admite modo remoto con `RONA_TOKEN` y Docker (`docs/docker.md`), pero los
      clientes aún no ofrecen una pantalla para conectarse a él (URL y token por HTTPS). Es la
      pieza que convierte varias aplicaciones en un ecosistema. El cliente Qt sólo acepta hoy
      `--url` o `RONA_NATIVA_URL` con el enlace de arranque de un servidor local.
- [ ] **Identidad estable del episodio.** El progreso se indexa por proveedor y referencia del
      anime y del episodio. Para que Android y escritorio reconozcan el mismo episodio, ambos deben
      usar los mismos proveedores y el mismo catálogo del servidor; la misma obra vista desde otro
      proveedor sería otra fila.
- [ ] **Sincronización si hay uso sin conexión.** Android podrá descargar episodios y avanzar sin
      red; al reconectar debe empujar esos cambios al servidor. Hay que decidir qué gana cuando dos
      dispositivos avanzaron el mismo episodio (la posición más reciente o la mayor posición vista).
- [ ] **No duplicar el almacén.** Las interfaces no guardan historial propio: leen y escriben en la
      API. Así una mejora de «Continuar viendo» vale para todas las plataformas.
- [ ] **Prueba de contrato entre clientes.** Un episodio iniciado en un cliente y continuado en otro
      debe aparecer en `/api/watch/recent` con la posición del segundo.

## Cambios ya hechos en la rama

### 1. Cliente de escritorio nativo nuevo (`nativo/`)

- `CMakeLists.txt`: compila `rona-nativa` y `prueba-integracion` con Qt 6.8+.
- `src/servidor.*`: lanza `packages/cli/src/index.ts --no-open` como proceso hijo, lee la línea
  `RONA_BOOT` y canjea el token de arranque por la cookie `nn_session` (redirección manual).
- `src/api.*`: cliente HTTP con cookie y cabecera `Origin` en mutaciones. Inicio, búsqueda por SSE,
  ficha, episodios, resolución de fuentes, ajustes y visionado (`/api/watch`).
- `qml/`: ventana con barra lateral; Inicio (Continuar viendo, Novedades, Tendencias, Favoritos),
  Buscar, Ficha, Reproductor y Ajustes.
- Reproductor con `MediaPlayer`, `VideoOutput` y `AudioOutput`: pausa, barra de avance y guardado
  de progreso cada 10 s.
- Prueba de integración (`nativo/pruebas/`): 7 casos contra el servidor Bun real con el proveedor
  de fixture. Verificado también a mano con un HLS local: la ventana muestra vídeo y el tiempo avanza.

### 2. Servidor

- `packages/server/src/routes/stream.ts`: cuando la playlist se pide con `?nativo=1`, las URIs
  reescritas llevan extensión (`.m3u8` para sub-playlists, `.ts` para segmentos). FFmpeg, el motor
  de Qt Multimedia, rechaza segmentos sin extensión. Sin el parámetro, la reescritura es la de
  siempre. Rutas hijas aceptan el índice con extensión. Pruebas nuevas en `stream.test.ts`.

### 3. Retirada de WebView y de la interfaz web

Eliminado del árbol de la rama:

- `desktop/` (anfitrión Tauri, ventana WebView, iconos y recursos de escritorio).
- `packages/web/` (interfaz React, Vite, `hls.js`, `driver.js`, pruebas de DOM y e2e).
- `mobile/` y `packages/mobile-runtime/` (anfitrión Tauri Android y API dentro del WebView).
- `packaging/` y `scripts/package/` (AppImage, portables, WebKitGTK, icono).
- Arneses y scripts que sólo existían para la web o Tauri: `e2e*`, `captura`, `recorte`,
  `desktop.test`, `mobile.test`, `package.test`, `ci.test`, `coverage-gate`, `icon`,
  `leer-version-esquema`, `playwright.config.ts`.
- Dependencias de `package.json`: `@tauri-apps/api`, `@tauri-apps/plugin-updater`,
  `@tauri-apps/cli`, `@playwright/test`.
- Se retiró el `release.yml` antiguo (artefactos Tauri/portables). En su lugar hay flujos
  nativos: `ci.yml` añade el trabajo `nativo-linux` (Qt 6.8 oficial, CMake y
  `bun run nativo:test` en Linux); `release.yml` construye y publica el AppImage x86_64 con su
  `SHA256SUMS.txt` y la imagen Docker del servidor en GHCR; `release-please.yml` gestiona
  versión/changelog y lanza `release.yml` sobre el tag recién creado.
- `release-please-config.json`, `scripts/version.ts`, `tsconfig.json`, `biome.json`,
  `tests/seguridad.test.ts` y `scripts/workspaces.test.ts` ajustados a los paquetes que quedan.

### 4. Red de seguridad

- `bun run typecheck` sin errores.
- `bun run lint` sin errores.
- `bun test`: 2933 pasan, 1 omitida, 0 fallan (169 archivos).
- `bun run nativo:test`: 7 de 7.

### 5. Escritorio y empaquetado Linux

- `nativo/src/bandeja.*`, `instancia.*` y `argumentos.*`: bandeja con `QSystemTrayIcon`
  (mostrar/ocultar/salir), instancia única por socket local, `--query`, enlaces
  `rona://buscar` y `rona://ficha`, y `--sin-bandeja`.
- `packaging/linux/`: `rona.desktop` (con `x-scheme-handler/rona`), iconos de la marca en
  `packaging/icons/`, `instalar.sh`, `generar-iconos.sh` y `empaquetar.sh` (AppImage x86_64 con
  Qt, plugins, QML y el servidor Bun compilado con migraciones; sin WebKitGTK ni GTK).
- `Servidor` lanza `rona-servidor` empaquetado si está junto al binario o en `../lib/rona`.
- Verificación: `bun run nativo:test` 50 pasan; AppImage ejecutado en offscreen con `--query` y
  captura; bandeja real registrada en el `StatusNotifierWatcher` de niri/Wayland.

### 6. Descubrimiento, listas y cachés (21 de diciembre de 2026)

- **Inicio con AniList**: `GET /api/discover/top100` (100 obras por puntuación),
  `GET /api/discover/trending` (30 por tendencia) y `GET /api/discover/movies` (películas del año
  por popularidad). Lo que alimenta Inicio se cachea un día; la parrilla de emisión sigue a 30
  minutos.
- **Listas personalizadas**: migración `0025-listas.sql`, repositorio y rutas `/api/lists` (crear,
  renombrar, eliminar, añadir y quitar títulos, y pertenencia para la ficha). Exportar e importar
  perfil sube a la versión 2 con `lists` y sigue leyendo archivos de la versión 1.
- **Miniaturas de episodios**: `streamingEpisodes` de AniList, sólo desde AniList y su CDN
  (Crunchyroll), con caché semanal; sin dato, la tarjeta muestra el número.
- **HLS sin huecos**: en `?mf=1`, una lista VOD de TS sin cifrar se limpia de segmentos que son
  sólo un PNG/JPEG/GIF/WebP, una página de error o un TS de menos de 188 bytes; se inserta
  `#EXT-X-DISCONTINUITY` cuando toca. Los segmentos se sondean en paralelo (8 a la vez, 6 s cada
  uno). Los modos navegador/Qt no se tocan.
- **Caché tolerante**: si una fila de AniList se guardó con el plazo anterior de 6 h, la
  comprobación del plazo nuevo la da por vigente hasta cumplir el día, así que no se repite la
  consulta.

### 7. Interfaz Qt alineada con WinUI (30 de diciembre de 2026)

- **Base**: `origin/main` en `v0.22.0` (`d93e205`). Se partió de la release publicada, no de
  `feat/sin-webview`; la rama antigua ya no existe en el remoto.
- **Tema y ventana**: `tema.js` pasa a la paleta de `nativo-win` (tinta ciruela, crema, naranja
  `#FF6A3D` y degradado de fondo) manteniendo Oscuro/Claro/Sistema. `Main.qml` usa barra lateral
  agrupada y colapsable (232 ↔ 72 px), barra superior con buscador (lupa, borrar y Enter), tarjeta
  lateral de progreso y arranque centrado con icono.
- **Componentes**: `TarjetaAnime` (170×244, título a cuatro líneas, rango y nota), `TarjetaContinuar`
  (356×140 con botón de reproducción y halo), `TarjetaHistorial` (progreso, estado y fecha),
  `CarruselAnime`, `CarruselContinuar`, `ItemNavegacion`; `Boton` estrena variante fantasma y
  degradado primario.
- **Pantallas**: Inicio con Continuar viendo, Quiero ver, Mis listas, Novedades, Top 100, Popular
  ahora, Películas más vistas y, debajo, recomendaciones/géneros/tendencias/favoritos; nuevas
  páginas Historial, Mis listas, ListaDetalle y Perfil; Ficha con «Añadir a lista» y creación de
  lista; Buscar y Ajustes/Descargas con los tokens nuevos.
- **API Qt**: `cargarDescubrimiento`, `cargarHistorial`, `cargarPerfil`, `cargarListas`,
  `cargarLista`, `crearLista`, `renombrarLista`, `eliminarLista`, `agregarALista` y
  `quitarDeLista`. `Portadas` acepta además rutas locales `/api/anilist/image/...` con cookie.
- **Pruebas**: 90 casos nativos en las 9 suites (integración 18, reproductor 14, Inicio 9, Buscar 4,
  Pantallas 12, Escritorio 11, API 9, Consumo 7, Servidor 6); `typecheck`, `lint` y
  `version:check` limpios; `bun test` 2997 pasan, 1 omitida. Capturas offscreen de Inicio, Historial,
  Listas y Perfil con servidor real de fixture.
- **No portado aún a Qt**: salto automático/cuenta atrás del siguiente episodio, selector de
  proveedor y miniaturas de episodio en la ficha, acciones avanzadas de Descargas, actualizador
  nativo y bandeja en Windows. No se compiló Windows en esta tanda.

## Fases pendientes (lista de trabajo)

### Fase 1. Paridad de escritorio (Linux)

- [x] Portadas reales en las tarjetas (`/api/cover/:proveedor/:ref` con la cookie de sesión).
      Medido en `portadaRealLlegaConCookieYSeDecodifica` y en captura de la ventana.
- [x] Selector de fuentes y calidades; reintento si una fuente falla. Medido en
      `resuelveFuentesCalidadesYSubtitulos`, `reintentoConRefreshTraeTicketsNuevos` y la sonda
      `prueba-reproductor`; probado a mano con un HLS local.
- [x] Subtítulos externos (pistas de la respuesta de `stream/resolve`). Medido en
      `subtitulosSeDescarganConCookieYSeAnalizan` y `analizaVttConFormatosYSuciedad`. Las pistas
      ASS no se pintan.
- [x] Favoritos y «Quiero ver» desde ficha; continuar viendo con «Quitar del historial». Medido
      en `favoritosQuieroVerYVistoSeMarcanYDesmarcan`, `marcarVistoOcultaDeContinuarYQuitarDelHistorialLoBorra`
      y la sonda `prueba-pantallas`.
- [x] Saltos de opening/ending (`/api/skip-times`). Medido en `saltosDeOpeningYEndingConDatosReales`.
      «Marcar como visto» funciona a nivel de título (`/api/watched-titles`) y los episodios
      vistos o su porcentaje salen de `/api/anime/:proveedor/:ref/watched`; **no existe ruta para
      marcar un episodio suelto como visto** y no se simuló.
- [x] Descargas: listar, crear, pausar/reanudar y espacio libre. Medido contra la API real en
      `descargasSeCreanPausanReanudanResumenEspacioYEliminan` y en `prueba-pantallas`. **No
      verificado** completar una bajada ni pausar a mitad de transferencia: el guard SSRF del
      motor rechaza loopback y no se probó con una fuente pública.
- [x] Ajustes: tema, idioma, proveedores, prioridad, contenido adulto, modo bloqueado. Medido en
      `ajustesSeLeenYSeParcheanContraElContratoReal`, `servidorBloqueadoExponeElModoYNoDejaCambiarlo`
      y `prueba-pantallas`; `locked` es de sólo lectura y lo fija `RONA_LOCKED`. Discord y el
      alta/instalación de plugins o repositorios no se ofrecen.
- [x] Interfaz Qt alineada con WinUI: barra lateral agrupada y colapsable, buscador superior,
  Inicio con descubrimiento y listas, Historial, Mis listas, Perfil y «Añadir a lista» en la ficha.
  Medido en `prueba-api` (descubrimiento, historial, perfil y listas), `prueba-inicio`,
  `prueba-pantallas` y `listasPerfilEHistorialContraElContratoReal`; capturas offscreen con el
  servidor real. Queda pendiente la paridad de salto automático/cuenta atrás, miniaturas y acciones
  avanzadas de Descargas.
- [x] Bajo consumo en Linux (batería): por defecto decodificación VAAPI en la GPU integrada
      (`QT_FFMPEG_DECODING_HW_DEVICE_TYPES=vaapi`), sin codificadores hardware
      (`QT_FFMPEG_ENCODING_HW_DEVICE_TYPES=,`) y proveedores EGL limitados a Mesa, respetando
      cualquier variable explícita del usuario. Medido en `prueba-consumo` y con el AppImage
      reconstruido: sin `/dev/nvidia*` ni bibliotecas de NVIDIA, sólo `/dev/dri/renderD128` e
      `iHD_drv_video.so`, con HLS local reproduciendo y la RTX en `suspended`. Queda pendiente
      medir el ahorro real de batería (el equipo estaba enchufado) y probarlo en un equipo sin
      VAAPI para confirmar la caída a CPU.
- [ ] Watch party y cast. **Pendientes** en el escritorio nativo; no se ofrecen en la interfaz.
- [x] Bandeja nativa con `QSystemTrayIcon` (mostrar/ocultar ventana, salir); sin bandeja, cerrar
      termina la aplicación. Medido en `prueba-escritorio` y `ventanaRealCierraSinBandejaYSale`;
      en la sesión niri/Wayland con `StatusNotifierWatcher`, el icono real se registró y cerrar la
      ventana la ocultó sin terminar el proceso. Los clics del menú y del icono no se automatizaron.
- [ ] Actualizador fuera de Tauri. **Pendiente**: no hay actualizador nativo.
- [x] Instancia única por socket local, abrir con `--query` o enlace `rona://buscar`/`rona://ficha`
      y registro en el menú de aplicaciones con `.desktop` e iconos propios. Medido en
      `prueba-escritorio` (reenvío, socket huérfano y dos procesos reales), en ejecución real con
      `--query` y `rona://buscar`, con `desktop-file-validate` y con `instalar.sh` en un prefijo
      temporal.

### Fase 2. Windows

- [x] Compilar el cliente Qt con MSVC y Qt 6 para Windows. Hecho con Qt 6.8.3 MSVC 2022 x64 y
  Visual Studio 17 2022: `bun run nativo:build:windows` genera `nativo/build/rona-nativa.exe`
  (subsistema GUI, icono, versión y AppUserModelID). `bun run nativo:test:windows`: las 9 suites
  pasan (76 casos y 2 omitidos: bandeja real bajo offscreen y señales POSIX). El servidor se lanza
  sin ventana de consola y queda atado a un Job Object; la instancia única usa named pipes.
- [x] Empaquetar en portable sin WebView2 ni Bun visible. `packaging/windows/empaquetar.ps1`
  genera `dist/rona-0.15.2-windows-x64.zip` (72,8 MB; 164,8 MB extraído) con Qt 6.8.3, FFmpeg,
  QML, runtime VC++ app-local y `rona-servidor.exe`. Arrancó con PATH limpio sin Qt ni Bun, cargó
  un proveedor local desde disco y cerró con código 0 sin dejar procesos. **Pendiente**: instalador
  MSI/NSIS, firma de código, registro de `rona://`, actualizador y prueba en una VM limpia.
- [x] Análisis de dependencias DLL. `dumpbin /dependents` de `rona-nativa.exe` sólo muestra Qt 6,
  VC++ y DLL del sistema; el paquete incluye las DLL del runtime VC++ junto al ejecutable y el
  script rechaza WebView2, WebEngine, WebKit, Tauri y `opengl32sw`. **Pendiente** la prueba en una
  máquina o VM sin Qt ni Visual Studio: aquí se probó con PATH limpio en el mismo equipo.
- [x] HLS real en Windows: `RONA_GUION=reproducir` con un HLS público (Mux) a través del proxy
  local; FFmpeg 7.1 de Qt Multimedia abrió las variantes y segmentos y la ventana pintó vídeo.
  **Pendiente**: tres episodios distintos, seek sistemático, subtítulos, decodificación por
  hardware y medición de RAM/CPU.

### Cliente WinUI 3 para Windows (base funcional)

Decisión: Windows usa su propio cliente **WinUI 3 en C#/.NET 10** (`nativo-win/`), sin WebView,
mientras Linux conserva Qt. Los dos hablan la misma API HTTP y comparten cookie, progreso, marcas,
listas y ajustes del servidor Bun. El uso y la verificación están en `nativo-win/README.md`.

- [x] Proyecto WinUI 3 sin empaquetar (`nativo-win/RonaWin.csproj`) compilado con .NET 10 y
  Windows App SDK 2.7.2.
- [x] Arranque del servidor local con Job Object, `RONA_BOOT`, canje de cookie e instancia única;
  reintento si SQLite abre la base en sólo lectura un instante.
- [x] Barra de título con buscador (lupa, borrar y Enter) y barra lateral colapsable: Inicio,
  Historial, Descargas, Mis listas, Perfil y Ajustes.
- [x] Inicio: Continuar viendo, Quiero ver, Mis listas, Novedades, Top 100 de AniList, Popular ahora
  y Películas más vistas; cada sección carga por su cuenta.
- [x] Buscar agrupado por obra con «N fuentes»; Ficha con selector de «Proveedor», marcas, «Añadir
  a lista», episodios con miniatura de AniList (si la hay) y descarga por episodio o de la serie.
  Ajustes de proveedores (interruptor Activo/Apagado y orden manual) e icono oficial en ejecutable,
  barra de título, barra lateral y barra de tareas (Win32).
- [x] Reproductor con `AdaptiveMediaSource`, `?mf=1`, selector de «Servidor», cambio automático de
  fuente (12 s de espera), pantalla completa con F11/Esc, barra que se oculta a los 2 s, salto de
  tramos atascados (7 s sin avanzar o en carga → salta 10,5 s) y salida sin crash.
- [x] Historial paginado con quitar del historial; Perfil con favoritos, Quiero ver, vistos y
  últimas reproducciones; Mis listas (crear, renombrar, eliminar, añadir y quitar títulos).
- [x] Descargas: progreso, pausar/reanudar, reproducir con puente local, convertir a MP4, quitar,
  limpiar completadas, abrir o cambiar carpeta y espacio libre.
- [ ] Bandeja del sistema, subtítulos externos y selector de servidor remoto (URL y token por
  HTTPS).
- [ ] Pruebas automáticas del cliente, empaquetado autocontenido/MSIX, firma y publicación en
  `release.yml`.
- [ ] Verificación visual y de reproducción en un equipo limpio sin Smart App Control bloqueando
  el binario recién compilado (en este equipo el `.exe` se bloqueó en algunos arranques).

### Fase 3. Android (sin WebView)

- [ ] App Kotlin + Jetpack Compose + Media3/ExoPlayer (HLS y PiP reales).
- [ ] Sacar el núcleo de `packages/mobile-runtime`: Room/SQLite nativo y proveedores en Kotlin, o
  motor Rust/JS embebido con SQLite nativo.
- [ ] Conectarse al servidor común para compartir progreso con Linux y Windows (ver «Ecosistema»);
  el historial no se guarda sólo en el dispositivo.
- [ ] Descargas offline, servicio en primer plano, Android TV (Leanback) y D-pad.
- [ ] Firma, actualización y Play Store/APK según el plan móvil vigente.

### Fase 4. Limpieza final

- [x] Retirar `withStaticAssets`/`webRoot` del servidor y las pruebas que hablan de interfaz web.
      Hecho en `9a7ea67` y `377a90b`; `bun test`: 2905 pasan, 1 omitida, 0 fallan.
- [x] Reescribir `AGENTS.md`, `DESIGN.md`, `PRODUCT.md` y `docs/specs/SPEC-web-ui.md` para el
      cliente nativo; archivar los documentos de Tauri/AppImage. Los cuatro están reescritos
      (`377a90b`). Los documentos históricos —análisis móvil/Tauri, plan móvil, especificaciones
      `SPEC-desktop`, `CAPABILITY-MAP`, `SPEC-rona`, `SPEC-live-home`, propuestas de la etapa
      anterior, guías de la SPA, diseño/revisión web, releases, persistencia y seguridad de la
      etapa web— están en `docs/historial/`, con su índice en `docs/historial/README.md`; la guía
      de Docker se reescribió para el servidor sin interfaz.
- [x] CI de Linux: `ci.yml` incluye `nativo-linux` con Qt 6.8.3 oficial, CMake y
      `bun run nativo:test`; también corre en pushes a `feat/sin-webview`. `release.yml` construye
      el AppImage con Qt 6.8.3, lo arranca en humo offscreen, escribe `SHA256SUMS.txt` y lo publica
      en la release (más la imagen Docker en GHCR). Verificado en local con el mismo Qt 6.8.3
      oficial y con `actionlint`; **pendiente** la primera ejecución real en GitHub Actions.
      Windows ya tiene `nativo-windows`: compila y prueba con MSVC, empaqueta el portable y hace un
      arranque de humo. Android sigue sin trabajo de CI y `release.yml` aún no publica Windows.
- [x] Empaquetado Linux: `.desktop`, iconos, AppImage sin WebKitGTK. Hecho con
      `packaging/linux/empaquetar.sh`: AppImage x86_64 con Qt, plugins, QML y servidor Bun
      compilado; `ldd` y búsqueda de archivos no encuentran WebKitGTK ni GTK. Flatpak no se genera
      y sólo se probó en CachyOS con esta sesión.
- [ ] Verificar que ningún binario, dependencia ni flujo de empaquetado menciona WebView, WebKitGTK,
      WebView2, Tauri, React, Vite, `hls.js`, `driver.js` ni `playwright`. Verificado en el binario
      y el AppImage (sin WebKitGTK/GTK y con el servidor compilado), y en Windows el ejecutable y
      el paquete portable (sin WebView2/WebEngine y con `dumpbin`/búsqueda de archivos). Queda
      Android y la publicación Windows en `release.yml`; las menciones deliberadas de la
      comprobación de empaquetado se quedan en los scripts.

## Criterio para decir «ya no existe WebView»

1. `git grep -nEi 'webkit|webview|tauri|react-dom|hls\\.js|playwright'` no devuelve nada en código,
   manifiestos ni flujos de construcción (puede quedar en documentos históricos o en `docs/`).
2. `ldd` del ejecutable de escritorio no enlaza WebKitGTK ni GTK 3; en Windows no depende de
   WebView2; en Android el manifiesto no declara un WebView.
3. La aplicación arranca y reproduce HLS en las tres plataformas con empaquetado propio.
