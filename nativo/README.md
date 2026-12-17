# Cliente nativo de RoNa

Ventana de escritorio escrita con **Qt 6 Quick + Qt Multimedia + Qt Network**. No usa Tauri,
WebView, WebKit ni Electron: la interfaz se dibuja con Qt y el vídeo lo reproduce FFmpeg a través
de Qt Multimedia.

## Requisitos (Linux)

- Qt 6.8 o posterior con `Quick`, `QuickControls2`, `Multimedia`, `Network` y `Widgets` (paquetes de
  desarrollo de tu distribución). `Widgets` sólo se enlaza por `QSystemTrayIcon` y su menú; no hay
  controles de escritorio ni GTK/WebKit.
- CMake 3.21+, compilador C++20 y `pkg-config`.
- Bun (el mismo que usa el servidor) en el `PATH`.
- Para construir y ejecutar las pruebas: `Qt6Test`.
- Para empaquetar: `patchelf`, `ldd`, `curl` y `appimagetool` (el script lo descarga y comprueba su
  SHA-256) y, sólo si regeneras iconos, `rsvg-convert`.

En Arch/CachyOS: `sudo pacman -S qt6-declarative qt6-multimedia cmake gcc bun patchelf librsvg`.

## Construir y ejecutar

```bash
bun run nativo:build     # cmake -S nativo -B nativo/build && cmake --build nativo/build
bun run nativo           # compila si hace falta y abre la ventana
bun run nativo:test      # compila y ejecuta todas las pruebas nativas
```

La aplicación arranca el servidor local (`packages/cli/src/index.ts --no-open`), lee su línea
`RONA_BOOT`, canjea el token de arranque por la cookie de sesión y consume la API con Qt Network.
Al cerrar la ventana pide el cierre ordenado del servidor.

## Qué hace hoy

- **Inicio**: Continuar viendo con «Quitar del historial» en cada tarjeta, Novedades,
  Tendencias, Favoritos y Quiero ver.
- **Buscar**: búsqueda incremental por SSE contra todos los proveedores activos.
- **Ficha**: portada real, sinopsis, géneros, estado, lista de episodios y botones
  para alternar Favoritos, «Quiero ver» y «Marcar como visto». Cada episodio enseña
  «Visto» o el porcentaje avanzado que devuelve `/api/anime/:proveedor/:ref/watched`,
  y tiene «Descargar». No existe una ruta para marcar un episodio suelto como visto:
  el visto por episodio sale del progreso de reproducción guardado por el servidor;
  «Marcar como visto» es la marca del título (`POST /api/watched-titles`).
- **Portadas**: se piden a `/api/cover/:proveedor/:ref` con la cookie de sesión y se
  guardan en una caché en memoria; las tarjetas muestran sus iniciales mientras
  tanto o si la portada falla.
- **Descargas**: página propia que lista `GET /api/downloads`, crea con
  `POST /api/downloads` desde la ficha, pausa y reanuda con
  `POST /api/downloads/:id/pause|resume`, quita con `DELETE /api/downloads/:id` y
  muestra la carpeta, el espacio libre, el total y lo ocupado por descargas
  completas (`GET /api/downloads/space`). Refresca mientras hay algo en cola o
  bajando y se para cuando todo está quieto.
- **Reproductor**: `MediaPlayer` + `VideoOutput` de Qt Multimedia, con selector de
  fuentes y calidades de la respuesta de `stream/resolve`, cambio de fuente
  conservando la posición, paso automático a la siguiente fuente si una falla y
  botón «Reintentar» que vuelve a resolver con `refresh`. También pausa, barra de
  avance y registro del visionado (`POST /api/watch` y `PATCH /api/watch/:id`
  cada 10 s).
- **Subtítulos externos**: selector de pistas VTT/SRT devueltas por
  `stream/resolve`. El cliente pide el texto al proxy con su cookie, lo analiza y
  lo pinta sobre el vídeo; las pistas ASS no se ofrecen.
- **Saltos**: pide `/api/skip-times` tras resolver el id de AniList con
  `/enrichment` y muestra «Saltar opening/ending/resumen» cuando la reproducción
  entra en un intervalo.
- **Ajustes**: tema (sistema/oscuro/claro; «sistema» sigue el esquema que anuncia
  Qt), idioma (español/inglés, con los textos de la interfaz en `textos.js`),
  proveedores activos con su estado y motivo de rechazo, activar/desactivar
  (`disabledProviders`), orden automático por velocidad o manual con subir/bajar
  (`autoSpeedPriority` y `providerPriority`), contenido para adultos
  (`adultContent`), aviso de modo restringido (`locked` viene fijado por el
  servidor y el `PATCH` no lo acepta) y rutas de datos. Todo cambio va por
  `PATCH /api/settings` y después se relee `GET /api/settings` para pintar lo que
  confirmó el servidor. La presencia de Discord y el alta/instalación de plugins o
  repositorios no se ofrecen aún en la interfaz nativa.

## Escritorio e integración Linux

- **Bandeja nativa**: si el escritorio ofrece anfitrión de bandeja (`QSystemTrayIcon`), se crea un
  icono con el menú «Mostrar/Ocultar ventana» y «Salir»; el clic izquierdo enseña la ventana y
  cerrar con la X la oculta sin terminar la aplicación ni el servidor (al ocultarse la ventana,
  el reproductor detiene el audio y guarda la posición). «Salir» termina el cliente, el servidor
  y cualquier hijo, también ante `SIGTERM`/`SIGINT`. Si no hay bandeja (o se pasa
  `--sin-bandeja` / `RONA_SIN_BANDEJA=1`), no se crea icono y cerrar la ventana termina la
  aplicación y su servidor con normalidad.
- **Instancia única**: la primera ventana escucha en un socket local
  (`$XDG_RUNTIME_DIR/rona-nativa-<uid>-<hash-de-config>.sock`; `RONA_SOCKET` lo sustituye). Un
  segundo lanzamiento envía su enlace y termina con 0 sin arrancar otro servidor.
- **Abrir con enlace**: `--query <texto>` o `rona://buscar?q=<texto>` abren Buscar con esa
  consulta; `rona://ficha?proveedor=<id>&ref=<valor>` abre la ficha. En ambos casos se usan las
  rutas reales de la API (`/api/search`, `/api/anime/:proveedor/:ref`). Un `--url <url-de-arranque>`
  sigue sirviendo para conectar a un servidor ya arrancado al iniciar; si se envía a una instancia
  que ya está en marcha y su servidor falló, se reintenta con ese enlace. El `.desktop` declara
  `MimeType=x-scheme-handler/rona;` y `instalar.sh` registra el manejador si existe `xdg-mime`.
- **Menú de aplicaciones e iconos**: `packaging/linux/rona.desktop` y los PNG/SVG de
  `packaging/icons/` (maestro `icon.svg`, regenerable con `packaging/linux/generar-iconos.sh`).
  `packaging/linux/instalar.sh` instala en `$HOME/.local` (o `--prefijo DIR`) el binario, los
  iconos y el lanzador, y opcionalmente el servidor empaquetado en `lib/rona/rona-servidor`.
- **Empaquetado AppImage**: `packaging/linux/empaquetar.sh` compila el cliente Qt, compila el
  servidor Bun autocontenido con las migraciones incrustadas (`bun build --compile … --asset
  packages/catalog-store/src/migrations`), reúne Qt, plugins (xcb, Wayland, offscreen, multimedia
  FFmpeg, imagen, TLS) y módulos QML, y genera `dist/rona-<versión>-x86_64.AppImage`. Si el
  servidor empaquetado está junto al binario (`usr/bin/rona-servidor` o `lib/rona/rona-servidor`),
  `Servidor` lo lanza directamente sin necesitar Bun ni el árbol de fuentes. No incluye
  `libqgtk3.so` ni WebKit/GTK; el script falla si aparece algo con `webkit` o `gtk` en el AppDir.

## Variables de entorno útiles

| Variable | Para qué sirve |
|---|---|
| `RONA_RAIZ` | Ruta del repositorio si el binario se mueve fuera de `nativo/build`. |
| `RONA_SERVIDOR` | Ruta a un `rona-servidor` empaquetado; si no, se busca junto al binario y en `../lib/rona`. |
| `RONA_NATIVA_URL` o `--url <url-de-arranque>` | Conectarse a un servidor ya arrancado (el token de arranque se canjea una sola vez). |
| `RONA_SOCKET` | Ruta del socket de instancia única (útil para pruebas o perfiles aislados). |
| `RONA_SIN_BANDEJA=1` o `--sin-bandeja` | No crea el icono de bandeja aunque el escritorio lo soporte. |
| `RONA_GUION=ficha\|buscar\|ajustes\|descargas\|reproducir` | Recorrido automático para desarrollo y capturas. Usa el título `fixture/aurora-nocturna`. |
| `RONA_CAPTURA=/ruta.png` y `RONA_CAPTURA_MS=6000` | Guarda una captura de la ventana para revisar el render. |
| `RONA_CIERRE_MS=N` | Desarrollo/pruebas: pide cerrar la ventana a los N ms (para comprobar el cierre real). |
| `RONA_SALIR_MS=N` | Desarrollo/pruebas: pulsa «Salir» de la bandeja a los N ms (mismo cierre ordenado que el menú). |
| `RONA_ALLOW_LOOPBACK=1` | Sólo pruebas: permite que el proxy reproduzca medios servidos en `127.0.0.1`. |

## Estructura

```
nativo/
  CMakeLists.txt           ejecutable `rona-nativa` y pruebas nativas
  src/main.cpp             arranque de Qt Quick, instancia única, bandeja y contexto QML
  src/argumentos.*         `--query`, `--url`, `--sin-bandeja` y enlaces `rona://`
  src/instancia.*          socket local de instancia única
  src/bandeja.*            `QSystemTrayIcon` con mostrar/ocultar y salir
  src/servidor.*           lanza el servidor empaquetado o el CLI con Bun y canjea la cookie
  src/api.*                cliente HTTP de la API local
  src/portadas.*           proveedor `image://portada/...` con caché y cookie
  src/subtitulos.*         análisis de WebVTT a señales de tiempo
  qml/Main.qml             ventana, navegación, cierre a bandeja y enlaces
  qml/paginas/             Inicio, Buscar, Ficha, Reproductor, Descargas, Ajustes
  qml/componentes/         Pieza, Fila, Boton
  qml/qmldir               singletons Tema y Textos
  qml/tema.js              tokens claros/oscuros reactivos y utilidades visuales
  qml/textos.js            textos de la interfaz en español e inglés
  pruebas/                 integración contra el servidor Bun real, sondas QML,
                           escritorio, prueba HTTP de la API y ciclo de vida del hijo
packaging/
  icons/                   maestro icon.svg y PNG generados de la marca
  linux/                   rona.desktop, generar-iconos.sh, instalar.sh y empaquetar.sh
```

La prueba de integración levanta un servidor HTTP local con una portada PNG, un
VTT, un SRT y una fuente rota; el proxy de subtítulos rechaza destinos loopback
por su protección SSRF, así que el cuerpo de las pistas se comprueba contra un
`Api` apuntado a ese servidor local, no a través del servidor real.

## Decisiones y pendientes

- El proxy HLS añade extensión `.ts`/`.m3u8` a las URIs **sólo** cuando la playlist se pide con
  `?nativo=1`, porque FFmpeg exige extensión en los segmentos. El cliente nativo añade ese
  parámetro a las fuentes `hls`; el navegador (en `main`) sigue recibiendo las rutas sin extensión.
- La prueba de integración crea, pausa, reanuda, consulta espacio y elimina una
  descarga contra la API real, pero el upstream de prueba está en loopback y el motor
  de descargas aplica su guard SSRF sin la excepción `RONA_ALLOW_LOOPBACK` del proxy:
  la fila acaba en `failed` con «destino no permitido: loopback». Por eso no se pudo
  verificar en local una pausa a mitad de bajada ni una descarga completada con
  bytes reales; queda pendiente probarlo con una fuente pública alcanzable.
- Pendiente de esta porción: presencia de Discord, alta/instalación de plugins y
  repositorios, actualizador nativo, watch party y cast. El detalle completo y las
  fases para Windows y Android están en `docs/plan-sin-webview.md`.
- El AppImage es Linux x86_64 y se probó en CachyOS/Arch con la sesión Wayland/niri:
  arranca con su servidor Bun y Qt empaquetados, busca con `--query`, carga los QML y
  cierra sin bandeja con código 0. No se probó en una máquina sin Qt ni en otra
  distribución; depende de glibc y de las bibliotecas base del escritorio (X11, Wayland,
  OpenGL, fontconfig) que no se empaquetan. Flatpak no se genera.
- La bandeja se verificó en la sesión real: el icono se registra en el `StatusNotifierWatcher`
  y cerrar la ventana lo deja oculto y vivo; que no hay bandeja también se prueba con
  `--sin-bandeja`. Los clics del menú y el clic izquierdo del icono no se automatizaron.
- Un plugin de proveedor que importe en tiempo de ejecución un paquete del workspace
  (`@rona/core`, `@rona/providers-fixture`) funciona con el CLI de Bun desde el repositorio,
  pero no dentro del servidor empaquetado, que no lleva `node_modules`; los plugins reales
  usan sólo `import type` y no necesitan nada de eso.
- Los subtítulos ASS que algunos proveedores devuelven no se pintan en el
  reproductor nativo; solo se ofrecen VTT y SRT (el servidor convierte SRT a VTT).
