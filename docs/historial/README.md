# Historial: la etapa web/Tauri de RoNa

Estos documentos describen la aplicación **anterior a la rama `feat/sin-webview`**: la interfaz
React 19 + Vite que corría dentro de un WebView de Tauri, el servidor que la servía como estáticos,
la app móvil Tauri/WebView y el empaquetado con WebKitGTK, WebView2 y AppImage de escritorio.

**No son documentación vigente.** Se conservan para poder consultar decisiones, medidas y fallos
de aquella etapa. La documentación actual es:

- [`AGENTS.md`](../../AGENTS.md): reglas de trabajo del repositorio.
- [`DESIGN.md`](../../DESIGN.md), [`PRODUCT.md`](../../PRODUCT.md) y
  [`docs/specs/SPEC-web-ui.md`](../specs/SPEC-web-ui.md): cliente nativo Qt.
- [`nativo/README.md`](../../nativo/README.md): cómo se construye y qué hace el cliente.
- [`docs/plan-sin-webview.md`](../plan-sin-webview.md): plan, cambios y fases pendientes.
- [`SECURITY.md`](../../SECURITY.md): modelo de amenaza vigente. El de la etapa web está en
  [`SECURITY-etapa-web.md`](SECURITY-etapa-web.md).

Los archivos se movieron con `git mv` el 2026-12-17, sin reescribir su contenido. Sus enlaces
relativos pueden apuntar a rutas que existían antes del traslado.

## Qué hay aquí y por qué

### Especificaciones que describían la arquitectura web/Tauri

| Archivo | Qué describía | Dónde está ahora |
|---|---|---|
| [`specs/SPEC-desktop.md`](specs/SPEC-desktop.md) | Anfitrión Tauri de escritorio: ventana WebView, IPC, actualizador | Cliente Qt en `nativo/` y `docs/plan-sin-webview.md` |
| [`specs/CAPABILITY-MAP.md`](specs/CAPABILITY-MAP.md) | Mapa de módulos con `web-ui` (SPA) y `desktop` (Tauri) | `AGENTS.md`, `docs/specs/SPEC-web-ui.md` y el plan |
| [`specs/SPEC-rona.md`](specs/SPEC-rona.md) | Spec de proyecto de la v1: React, Vite, Playwright, `hls.js`, árbol con `packages/web` | `AGENTS.md`, `DESIGN.md`, `PRODUCT.md` |
| [`specs/SPEC-live-home.md`](specs/SPEC-live-home.md) | Home de la web que se refresca sola: hooks y estilos de `packages/web` | `docs/specs/SPEC-web-ui.md` (Inicio del cliente Qt) |
| [`proposals/`](proposals/) | Propuestas de contrato de la etapa anterior, muchas sobre la SPA, el anfitrión Tauri o Android WebView | El proceso de propuestas y los contratos vivos siguen en `docs/specs/` |

### Móvil, TV, Tauri y empaquetado anteriores

| Archivo | Qué describía |
|---|---|
| [`analisis-app-movil.md`](analisis-app-movil.md) | Análisis de la app móvil Tauri/WebView con SQLite en WebAssembly |
| [`plan-movil-tv.md`](plan-movil-tv.md) | Plan móvil y TV con UI WebView y adaptadores nativos |
| [`estudio-tauri.md`](estudio-tauri.md) | Estudio que eligió Tauri como anfitrión de ventana |
| [`desktop-pip.md`](desktop-pip.md), [`desktop-pip-pip.png`](desktop-pip-pip.png) | Medición de «Imagen en imagen» en WebView2 (T378) |
| [`plan-sincronizacion.md`](plan-sincronizacion.md) | Plan de sincronización entre dispositivos que asumía WebView y Tauri como arquitectura |
| [`analisis-migracion-scrapling.md`](analisis-migracion-scrapling.md) | Análisis de migrar el scraper a Scrapling; cita el empaquetado Tauri de entonces |
| [`release.md`](release.md) | Flujo de release con anfitrión Tauri, actualizador y portables |
| [`persistencia.md`](persistencia.md) | Inventario de persistencia de la etapa web: `localStorage` del WebView, e2e de la SPA |
| [`seguridad-mejoras.md`](seguridad-mejoras.md) | Revisión de seguridad sobre la v1, incluido el servido de estáticos |

### Guías e informes de la SPA React

| Archivo | Qué describía |
|---|---|
| [`guia.md`](guia.md) | Recorridos y avisos de novedad con `driver.js` y `localStorage` |
| [`cast.md`](cast.md) | Transmitir a la TV desde la pestaña web con el SDK de Cast y Safari |
| [`watch-party.md`](watch-party.md) | Cómo se usaba la sala desde la interfaz React |
| [`rediseno-vitrina.md`](rediseno-vitrina.md) | Port del rediseño «Vitrina» a `packages/web` |
| [`revision-frontend.md`](revision-frontend.md) | Revisión del frontend web y pase de movimiento |
| [`a11y.md`](a11y.md) | Accesibilidad de la SPA: `a11y.test.ts`, `<dialog>`, `aria-live`, e2e |
| [`marca.md`](marca.md) | Construcción de la marca y sus usos en la web, Tauri y el icono de Windows |
| [`PLAN-B-HLS.md`](PLAN-B-HLS.md) | Decisión del Checkpoint F sobre `hls.js` |
| [`informe-buffering-rona.md`](informe-buffering-rona.md) | Informe de buffering del reproductor `hls.js` |

### Diagnósticos, roadmap e historia

| Archivo | Qué describía |
|---|---|
| [`diagnostico-peliculas-series.md`](diagnostico-peliculas-series.md) | Diagnóstico de películas y series no anime con medidas del e2e web |
| [`roadmap.md`](roadmap.md) | Roadmap abierto tras la v0.3.1, con tareas y comandos de la interfaz web |
| [`v1-report.md`](v1-report.md) | Informe de la v1 y sus fallos de medición |
| [`captura.png`](captura.png), [`recorte.png`](recorte.png) | Capturas de la interfaz web anterior |
| [`SECURITY-etapa-web.md`](SECURITY-etapa-web.md) | Modelo de amenaza anterior: WebView de Tauri, IPC, actualizador y móvil WebView |

## Qué se quedó en `docs/` como vigente

- [`docs/plan-sin-webview.md`](../plan-sin-webview.md): plan actual de la rama.
- [`docs/providers.md`](../providers.md): cómo escribir un plugin de proveedor.
- [`docs/estudio-busqueda-ani-cli-mx.md`](../estudio-busqueda-ani-cli-mx.md): investigación sobre la
  búsqueda de ani-cli-mx; sus menciones a WebKit son cadenas `User-Agent` ajenas, no arquitectura.
- [`docs/docker.md`](../docker.md): reescrita para el contenedor que sólo sirve la API.
- [`docs/specs/`](../specs/): contratos vivos. Los del servidor mencionan a veces rutas de la
  antigua interfaz web porque su contrato de API sigue siendo el mismo; el contrato del cliente es
  `SPEC-web-ui.md`.

## Cómo consultar o recuperar un documento

- Ver la versión anterior en git: `git show main:docs/<ruta>`.
- Recuperar un archivo movido: `git mv docs/historial/<archivo> docs/<archivo>` (las
  especificaciones, desde `docs/historial/specs/` a `docs/specs/`).
