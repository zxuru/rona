# Plan sin WebView

Rama de trabajo: **`feat/sin-webview`** (alterna a `main`, que conserva la aplicación React +
Tauri como referencia y red de seguridad).

Objetivo: que RoNa deje de depender de un WebView en todas las plataformas. La interfaz se dibuja
con herramientas nativas y el vídeo se reproduce con un motor multimedia nativo. El servidor y la
lógica de negocio en Bun/TypeScript se conservan en escritorio.

## Decisión de arquitectura

| Capa | Antes (`main`) | Ahora (`feat/sin-webview`) | Siguiente |
|---|---|---|---|
| Interfaz de escritorio | React 19 dentro del WebView de Tauri | **Qt 6 Quick/QML** en `nativo/` | portar el resto de pantallas |
| Ventana y empaquetado de escritorio | Tauri (WebKitGTK / WebView2 / WKWebView) | binario Qt `rona-nativa` | empaquetar por plataforma |
| Reproductor | `hls.js` + `<video>` | **Qt Multimedia** (backend FFmpeg) | selector de fuentes, pistas, saltos |
| Servidor y lógica | Bun + Hono + SQLite en `packages/*` | igual, sin cambios de arquitectura | mantener contrato de API |
| Proveedores | plugins TypeScript cargados en caliente | igual en escritorio | decidir hospedaje en Android |
| Android | Tauri + WebView + `packages/mobile-runtime` | retirado de esta rama | app Kotlin + Jetpack Compose + Media3 |
| Icono de bandeja y actualizador | Rust dentro de Tauri | pendiente | crate nativo / por plataforma |

No hay un kit que dé controles nativos de sistema en Linux, Windows y Android con una sola
interfaz. La lógica y la API sí se comparten; la interfaz se escribe una vez por plataforma.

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
- Flujos de GitHub: `release.yml` (artefactos Tauri/AppImage). `ci.yml` queda con instalación,
  tipos, lint y pruebas del servidor; `release-please.yml` sólo gestiona versión y changelog.
- `release-please-config.json`, `scripts/version.ts`, `tsconfig.json`, `biome.json`,
  `tests/seguridad.test.ts` y `scripts/workspaces.test.ts` ajustados a los paquetes que quedan.

### 4. Red de seguridad

- `bun run typecheck` sin errores.
- `bun run lint` sin errores.
- `bun test`: 2933 pasan, 1 omitida, 0 fallan (169 archivos).
- `bun run nativo:test`: 7 de 7.

## Fases pendientes (lista de trabajo)

### Fase 1. Paridad de escritorio (Linux)

- [ ] Portadas reales en las tarjetas (`/api/cover/:proveedor/:ref` con la cookie de sesión).
- [ ] Selector de fuentes y calidades; reintento si una fuente falla.
- [ ] Subtítulos externos (pistas de la respuesta de `stream/resolve`).
- [ ] Favoritos y «Quiero ver» desde ficha; continuar viendo con «Quitar del historial».
- [ ] Saltos de opening/ending (`/api/skip-times`) y marcar episodio como visto.
- [ ] Descargas: listar, crear, pausar/reanudar y espacio libre.
- [ ] Ajustes: tema, idioma, proveedores, prioridad, contenido adulto, modo bloqueado.
- [ ] Watch party y cast (o dejar claro que no están en escritorio nativo).
- [ ] Icono de bandeja nativo y actualizador fuera de Tauri (crate `rona-core` o `QSystemTrayIcon`).
- [ ] Instancia única, abrir con `--query` y registro en el menú de aplicaciones.

### Fase 2. Windows

- [ ] Compilar el cliente Qt con MSVC y Qt 6 para Windows (o WinUI 3 si se exige control nativo
  estricto; Qt da una sola interfaz para Linux y Windows).
- [ ] Empaquetar en instalador/portable sin WebView2 ni Bun visible para el usuario.
- [ ] Análisis de dependencias DLL y prueba en una máquina sin Qt instalado.

### Fase 3. Android (sin WebView)

- [ ] App Kotlin + Jetpack Compose + Media3/ExoPlayer (HLS y PiP reales).
- [ ] Sacar el núcleo de `packages/mobile-runtime`: Room/SQLite nativo y proveedores en Kotlin, o
  motor Rust/JS embebido con SQLite nativo.
- [ ] Descargas offline, servicio en primer plano, Android TV (Leanback) y D-pad.
- [ ] Firma, actualización y Play Store/APK según el plan móvil vigente.

### Fase 4. Limpieza final

- [ ] Retirar `withStaticAssets`/`webRoot` del servidor y las pruebas que hablan de interfaz web.
- [ ] Reescribir `AGENTS.md`, `DESIGN.md`, `PRODUCT.md` y `docs/specs/SPEC-web-ui.md` para el
  cliente nativo; archivar los documentos de Tauri/AppImage.
- [ ] CI: añadir trabajo de compilación Qt para Linux (y Windows) cuando la imagen tenga Qt 6.8+.
- [ ] Empaquetado Linux: `.desktop`, iconos, AppImage/Flatpak sin WebKitGTK.
- [ ] Verificar que ningún binario, dependencia ni flujo de empaquetado menciona WebView, WebKitGTK,
  WebView2, Tauri, React, Vite, `hls.js`, `driver.js` ni `playwright`.

## Criterio para decir «ya no existe WebView»

1. `git grep -nEi 'webkit|webview|tauri|react-dom|hls\\.js|playwright'` no devuelve nada en código,
   manifiestos ni flujos de construcción (puede quedar en documentos históricos o en `docs/`).
2. `ldd` del ejecutable de escritorio no enlaza WebKitGTK ni GTK 3; en Windows no depende de
   WebView2; en Android el manifiesto no declara un WebView.
3. La aplicación arranca y reproduce HLS en las tres plataformas con empaquetado propio.
