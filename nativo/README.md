# Cliente nativo de RoNa

Ventana de escritorio escrita con **Qt 6 Quick + Qt Multimedia + Qt Network**. No usa Tauri,
WebView, WebKit ni Electron: la interfaz se dibuja con Qt y el vídeo lo reproduce FFmpeg a través
de Qt Multimedia.

## Requisitos (Linux)

- Qt 6.8 o posterior con `Quick`, `QuickControls2`, `Multimedia` y `Network` (paquetes de
  desarrollo de tu distribución).
- CMake 3.21+, compilador C++20 y `pkg-config`.
- Bun (el mismo que usa el servidor) en el `PATH`.
- Para construir y ejecutar la prueba de integración: `Qt6Test`.

En Arch/CachyOS: `sudo pacman -S qt6-declarative qt6-multimedia cmake gcc bun`.

## Construir y ejecutar

```bash
bun run nativo:build     # cmake -S nativo -B nativo/build && cmake --build nativo/build
bun run nativo           # compila si hace falta y abre la ventana
bun run nativo:test      # compila y ejecuta la prueba de integración
```

La aplicación arranca el servidor local (`packages/cli/src/index.ts --no-open`), lee su línea
`RONA_BOOT`, canjea el token de arranque por la cookie de sesión y consume la API con Qt Network.
Al cerrar la ventana pide el cierre ordenado del servidor.

## Qué hace hoy

- **Inicio**: Continuar viendo, Novedades, Tendencias y Favoritos.
- **Buscar**: búsqueda incremental por SSE contra todos los proveedores activos.
- **Ficha**: sinopsis, géneros, estado y lista de episodios.
- **Reproductor**: `MediaPlayer` + `VideoOutput` de Qt Multimedia, con pausa, barra de avance y
  registro del visionado (`POST /api/watch` y `PATCH /api/watch/:id` cada 10 s).
- **Ajustes**: proveedores activos y rutas de datos.

## Variables de entorno útiles

| Variable | Para qué sirve |
|---|---|
| `RONA_RAIZ` | Ruta del repositorio si el binario se mueve fuera de `nativo/build`. |
| `RONA_NATIVA_URL` o `--url <url-de-arranque>` | Conectarse a un servidor ya arrancado (el token de arranque se canjea una sola vez). |
| `RONA_GUION=ficha\|buscar\|ajustes\|reproducir` | Recorrido automático para desarrollo y capturas. Usa el título `fixture/aurora-nocturna`. |
| `RONA_CAPTURA=/ruta.png` y `RONA_CAPTURA_MS=6000` | Guarda una captura de la ventana para revisar el render. |
| `RONA_ALLOW_LOOPBACK=1` | Sólo pruebas: permite que el proxy reproduzca medios servidos en `127.0.0.1`. |

## Estructura

```
nativo/
  CMakeLists.txt           ejecutable `rona-nativa` y prueba `prueba-integracion`
  src/main.cpp             arranque de Qt Quick y contexto QML
  src/servidor.*           lanza el CLI, lee RONA_BOOT y canjea la cookie
  src/api.*                cliente HTTP de la API local
  qml/Main.qml             ventana, navegación y estado
  qml/paginas/             Inicio, Buscar, Ficha, Reproductor, Ajustes
  qml/componentes/         Pieza, Fila, Boton
  qml/tema.js              colores y utilidades visuales
  pruebas/                 integración contra el servidor Bun real
```

## Decisiones y pendientes

- El proxy HLS añade extensión `.ts`/`.m3u8` a las URIs **sólo** cuando la playlist se pide con
  `?nativo=1`, porque FFmpeg exige extensión en los segmentos. El cliente nativo añade ese
  parámetro a las fuentes `hls`; el navegador (en `main`) sigue recibiendo las rutas sin extensión.
- Pendiente de esta primera porción: portadas reales en las tarjetas, selector de fuentes y
  calidades, subtítulos, favoritos/«quiero ver», descargas, gestión de proveedores y ajustes de
  tema/idioma. El detalle completo y las fases para Windows y Android están en
  `docs/plan-sin-webview.md`.
