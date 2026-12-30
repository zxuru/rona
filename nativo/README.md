# Cliente nativo de RoNa

Ventana de escritorio escrita con **Qt 6 Quick + Qt Multimedia + Qt Network**. No usa Tauri,
WebView, WebKit ni Electron: la interfaz se dibuja con Qt y el vídeo lo reproduce FFmpeg a través
de Qt Multimedia.

Es el cliente propio de **Linux**. En Windows el cliente de RoNa es el de **WinUI 3** en
[`nativo-win/`](../nativo-win/README.md); el cliente Qt también se compila y empaqueta en Windows
como portable, y esa parte se describe más abajo.

## Requisitos (Linux)

- Qt 6.8 o posterior con `Quick`, `QuickControls2`, `Multimedia`, `Network`, `Widgets` y `Svg`
  (paquetes de desarrollo de tu distribución). `Widgets` sólo se enlaza por `QSystemTrayIcon` y su
  menú; `Svg` rasteriza los iconos SVG propios con el color del tema. No hay controles de
  escritorio ni GTK/WebKit.
- CMake 3.21+, compilador C++20 y `pkg-config`.
- Bun (el mismo que usa el servidor) en el `PATH`.
- Para construir y ejecutar las pruebas: `Qt6Test`.
- Para empaquetar: `patchelf`, `ldd`, `curl` y `appimagetool` (el script lo descarga y comprueba su
  SHA-256) y, sólo si regeneras iconos, `rsvg-convert`.

En Arch/CachyOS: `sudo pacman -S qt6-declarative qt6-multimedia qt6-svg cmake gcc bun patchelf librsvg`.

## Construir y ejecutar

```bash
bun run nativo:build     # cmake -S nativo -B nativo/build && cmake --build nativo/build
bun run nativo           # compila si hace falta y abre la ventana
bun run nativo:test      # compila y ejecuta todas las pruebas nativas
```

La aplicación arranca el servidor local (`packages/cli/src/index.ts --no-open`), lee su línea
`RONA_BOOT`, canjea el token de arranque por la cookie de sesión y consume la API con Qt Network.
Al cerrar la ventana pide el cierre ordenado del servidor.

## Windows 10/11 x64

Requisitos:

- Visual Studio 2022 o posterior con la carga de trabajo **Desarrollo para escritorio con C++**
  (MSVC x64, CMake y el generador de Visual Studio).
- Qt 6.8 o posterior para MSVC 2022 x64 con el módulo `qtmultimedia`. El script lo busca en
  `QT_ROOT_DIR`, `QTDIR` o `C:\Qt\<versión>\msvc2022_64`; también se puede pasar `-QtDir`.
- Bun en el `PATH`.

Instalación de Qt con `aqtinstall` (alternativa al instalador oficial):

```powershell
uvx --from aqtinstall aqt install-qt windows desktop 6.8.3 win64_msvc2022_64 `
  -m qtmultimedia --outputdir C:\Qt
```

Comandos, desde la raíz del repositorio:

| Comando | Qué hace |
|---|---|
| `bun run nativo:build:windows` | Configura con MSVC y compila `nativo/build/rona-nativa.exe`. |
| `bun run nativo:windows` | Compila y abre la ventana. |
| `bun run nativo:test:windows` | Compila y ejecuta las 9 suites nativas con `QT_QPA_PLATFORM=offscreen`. |
| `bun run nativo:empaquetar:windows` | Genera el portable y el ZIP en `dist/`. |

`nativo/scripts/construir.ps1` detecta CMake y el generador de Visual Studio, y `nativo/pruebas/ejecutar.ps1`
prepara los proveedores de prueba en `.tmp\nativo-prueba`, igual que `ejecutar.sh` en Linux.
Los ejecutables quedan directamente en `nativo/build/` también con el generador de Visual Studio.

**Particularidades de Windows**

- `rona-nativa.exe` es una aplicación GUI (sin ventana de consola) con icono, versión y
  `AppUserModelID` propios.
- El servidor se lanza con `CREATE_NO_WINDOW` (sin consola visible) y se asigna a un Job Object con
  `KILL_ON_JOB_CLOSE`: si RoNa muere de golpe, el servidor y sus hijos mueren con él. El cierre
  normal sigue pidiendo `shutdown` por la entrada estándar.
- La instancia única usa un named pipe local (`QLocalServer`) con acceso sólo para el usuario. El
  valor de `RONA_SOCKET` se transforma en un nombre de pipe estable, así que sigue aislando
  perfiles y pruebas aunque no sea una ruta de archivo.
- `consumo.*` (VAAPI/EGL) sólo actúa en Linux. En Windows Qt Multimedia usa su backend FFmpeg para
  Windows con la aceleración que ofrezca el sistema; queda pendiente medir la decodificación por
  hardware.
- No están portados todavía el registro automático de enlaces `rona://`, el instalador MSI/NSIS, la
  firma de código ni el actualizador.

**Empaquetado portable**

`packaging/windows/empaquetar.ps1` compila el cliente, compila `rona-servidor.exe` con Bun
(`--compile` y migraciones incrustadas), reúne Qt, plugins, módulos QML, FFmpeg, `D3Dcompiler_47.dll`
y las DLL del runtime VC++ junto al ejecutable, y genera:

- `dist/rona-<versión>-windows-x64.zip`
- `dist/SHA256SUMS-windows.txt`

Medido el 18/12/2026 con la versión 0.15.2, Qt 6.8.3 y MSVC 14.44: 166 archivos, 164,8 MB
descomprimido y 72,8 MB en ZIP. `dumpbin /dependents` de `rona-nativa.exe` sólo muestra Qt 6, VC++
y DLL del sistema; el paquete no contiene WebView2, WebEngine, WebKit, Tauri, `opengl32sw` ni
`vc_redist`. Se arrancó el ZIP extraído con un `PATH` limpio (sin Qt ni Bun), cargó un proveedor
local desde la carpeta de configuración y cerró con código 0 sin dejar procesos. También se
reprodujo un HLS público (Mux) a través del proxy local: FFmpeg 7.1 abrió variantes y segmentos y
la ventana pintó vídeo.

Pendiente de probar en una VM limpia sin Qt ni Visual Studio, tres episodios distintos con seek y
subtítulos, la medición de hardware/RAM/CPU y un instalador NSIS/MSI firmado. La bandeja real se
comprobó a mano en esta sesión: ocultar con la X dejó viva la aplicación y «Salir» la cerró. Las
pruebas automáticas de Windows dejan 2 omisiones esperadas: señales POSIX y la bandeja real bajo
offscreen.

## Qué hace hoy

- **Interfaz alineada con WinUI (30/12/2026)**: la paleta, los radios y la composición vienen de
  `nativo/qml/tema.js` y siguen a `nativo-win/` (tinta ciruela con degradado, superficies
  violáceas, crema y naranja `#FF6A3D`). La barra lateral agrupada («Explorar», «Tu biblioteca»,
  «Sistema») mide 232 px, se colapsa a iconos de 72 px y lleva la marca, la tarjeta «Tu progreso se
  guarda solo» y la versión. La barra superior contiene el buscador con lupa, borrado y Enter. La
  ventana mide 1260×820 y no baja de 960×640. Los iconos SVG propios (`qml/iconos/`, 29 SVG
  más el PNG de marca y su `iconos.qrc`) se tiñen con el color pedido mediante `image://icono`. `Boton.qml` tiene
  variantes primaria (degradado naranja), secundaria, fantasma, icono, activo y `sobreVideo`, con
  hover, pulsado, deshabilitado, anillo de foco de 2 px y tooltip. La barra lateral y la superior
  desaparecen en el reproductor para dejar todo el ancho al vídeo.
- **Inicio**: Continuar viendo con tarjetas anchas de 356×140 px (portada de 96 px, episodio, barra
  de 4 px, minutos restantes, botón de reproducción con halo y X para quitar del historial);
  Quiero ver siempre visible con una pista cuando está vacío; Mis listas con hasta tres listas y
  sus primeras portadas; Novedades; Top 100 de AniList con puesto y nota; Popular ahora; Películas
  más vistas; y debajo «Recomendado para ti» (`GET /api/recommendations?limit=10`), la banda de
  géneros derivada de sus etiquetas y las filas Tendencias y Favoritos. Cada bloque de AniList se
  pide por su cuenta: si falla, se muestra un aviso y el resto de Inicio sigue. Mientras carga
  muestra 2 filas de 5 tarjetas de esqueleto de 158×204; si falla la carga base, mensaje y
  «Reintentar».
- **Buscar**: búsqueda incremental por SSE contra todos los proveedores activos, con campo propio
  de 48 px y el buscador superior sincronizado. Mientras busca pinta 8 tarjetas de esqueleto;
  estados de vacío inicial («¿Qué quieres ver?» + ayuda + sugerencias), cero resultados («Nada para
  “consulta”» + «Borrar búsqueda») y error con «Reintentar». Con `adultContent` activo enseña bajo
  el contador el chip «Filtro +18 activo · Cambiar en Ajustes» (el servidor no informa de cuántos
  títulos ocultó y no se inventa la cifra). Las tarjetas usan `TarjetaAnime` (170×244, título de
  cuatro líneas y pie).
- **Historial**: página propia con `GET /api/watch/history?page=N` (50 episodios por página),
  tarjetas anchas con portada, episodio, progreso, estado y fecha, «Cargar más» y la X para quitar
  un episodio del historial (`DELETE /api/watch/episode`). Incluye estados de carga, error, vacío
  y «Actualizar».
- **Mis listas**: `GET/POST/PATCH/DELETE /api/lists` y las rutas de sus títulos. La página lista
  cada lista con su contador y acciones Abrir/Renombrar; el diálogo sirve para crear o renombrar.
  El detalle (`ListaDetalle.qml`) muestra sus obras en tarjetas, quita un título con la X y
  permite renombrar o eliminar la lista con confirmación. En la ficha, «Añadir a lista» abre un
  diálogo con las listas del usuario (marca/desmarca) y permite crear una nueva y añadir el título
  en un solo paso.
- **Perfil**: una sola lectura de `GET /api/profile` pinta cuatro contadores (Favoritos, Quiero
  ver, Vistos y En el historial), las filas de portadas de Favoritos, Quiero ver y Vistos, y las
  últimas reproducciones con acceso al Historial completo.
- **Portadas**: se piden a `/api/cover/:proveedor/:ref` o, para AniList, a la ruta local
  `/api/anilist/image/...` (sólo esa familia) con la cookie de sesión, y se guardan en una caché en
  memoria; las tarjetas muestran sus iniciales mientras tanto o si la portada falla.
- **Ficha**: columna centrada de hasta 1160 px, portada real de 200×300 y cabecera con chips
  legibles para formato, año, estado («En emisión», «Finalizado», «Próximamente») y número de
  episodios; nunca se pinta el valor crudo de la API. Debajo van título original, géneros,
  estudio, sinopsis plegada a 4 líneas con «Leer más»/«Leer menos» y una sola acción principal:
  «Continuar Ep. N» si hay un episodio a medias, «Ver Ep. N» para el primer capítulo pendiente,
  «Volver a ver» si ya está todo visto o «Ver película»/«Continuar película» para películas.
  Favoritos, «Quiero ver» y «Marcar como visto» siguen alternándose con sus listas reales, pero
  cuando están activos usan la variante `activo` (tinte y borde naranja) en vez de competir como
  botones primarios. «Añadir a lista» abre un diálogo con las listas del usuario para marcar o
  desmarcar el título y crear una nueva allí mismo. La lista de episodios es una única superficie
  con separadores finos, no una
  tarjeta por fila: número en insignia, título, duración y modalidad, porcentaje y minutos
  restantes junto al título, barra de progreso de 3 px y chip «Visto»; sólo el episodio sugerido
  lleva el «Ver» primario, el resto secundario, y «Descargar» queda visible con opacidad reducida
  y se realza al pasar el ratón o enfocar. La cabecera de la sección resume «N vistos · N en
  curso · N restantes» y, en títulos largos, se montan 24 filas y «Mostrar más episodios» pide el
  resto. Relacionados de saga con `GET /api/anime/:proveedor/:ref/related` (la fila se oculta si
  la lista viene vacía). Mientras carga muestra esqueleto (portada 200×300, título, chips, tres
  barras de sinopsis y 6 filas de 58 px); si falla, mensaje y «Reintentar». No existe una ruta
  para marcar un episodio suelto como visto: el visto por episodio sale del progreso de
  reproducción guardado por el servidor; «Marcar como visto» es la marca del título
  (`POST /api/watched-titles`).
- **Descargas**: página propia que lista `GET /api/downloads`, crea con
  `POST /api/downloads` desde la ficha, pausa y reanuda con
  `POST /api/downloads/:id/pause|resume`, quita con `DELETE /api/downloads/:id` y
  muestra la carpeta, el espacio libre, el total y lo ocupado por descargas
  completas (`GET /api/downloads/space`). Refresca mientras hay algo en cola o
  bajando y se para cuando todo está quieto.
- **Reproductor**: `MediaPlayer` + `VideoOutput` de Qt Multimedia, con barra lateral oculta para
  usar todo el ancho, barra superior flotante con degradado y «← Volver», y barra inferior de
  cristal con degradado, progreso propio con tirador, tiempos actual/restante y volumen propio.
  Clic sobre el vídeo pausa/reproduce: al pausar aparece en el centro un símbolo de pausa de
  64 px **sin texto**, dentro de un doble círculo oscuro; al volver a reproducir hay una
  confirmación central de 600 ms. Doble clic y `F` alternan pantalla completa. Teclado con foco
  en la ventana y sin robar teclas a campos de texto: Espacio/K pausa, ←/→ ±10 s (Shift ±30 s),
  ↑/↓ volumen ±5 %, M silencio, F pantalla completa y Escape con prioridad: cierra el panel de
  ajustes del episodio, luego sale de pantalla completa y por último sale al mismo destino que
  «Volver» (la ficha de origen o la sección anterior), guardando posición y deteniendo el
  `MediaPlayer`. La barra superior (Volver y título), la inferior (play/pausa, ±10 s, volumen con
  silencio, **un solo** botón «Ajustes del episodio», pantalla completa, tiempo actual/restante y
  progreso), el botón de salto y el símbolo de pausa se ocultan juntos con un fundido de 280 ms
  a los 3 s sin movimiento real del ratón, tanto reproduciendo como en pausa y también en
  pantalla completa; vuelven al mover el ratón sobre el vídeo o pulsar una tecla. Siguen siempre
  visibles mientras carga, almacena en búfer, se atasca, hay error, el panel está abierto o
  termina el episodio. El panel de «Ajustes del episodio» es una tarjeta de cristal flotante con
  las fuentes/calidades y los subtítulos VTT/SRT (no hay accesos duplicados que abran la misma
  ventana); el cambio de fuente conserva la posición, una fuente rota pasa a la siguiente y
  «Reintentar» vuelve a resolver con `refresh`. Estados visibles:
  «Cargando episodio…» con spinner y Pausa desactivado al abrir, «Almacenando en búfer…» si la
  posición no avanza más de 2 s reproduciendo y «La reproducción se detuvo» a los 4 s con
  «Reintentar» y «Elegir otra fuente». Al terminar ofrece «Siguiente episodio» con el siguiente
  elemento real de la lista cargada (sin autoavance). Registra el visionado con `POST /api/watch`
  y `PATCH /api/watch/:id` cada 10 s.
- **Subtítulos externos**: selector de pistas VTT/SRT devueltas por `stream/resolve` dentro del
  panel de ajustes del episodio. El cliente pide el texto al proxy con su cookie, lo analiza y lo
  pinta sobre el vídeo con máximo 2 líneas, 22 px, fondo negro al 70 %, radio 4, relleno de 12 px y
  anclado 22 px sobre la zona inferior de controles; las pistas ASS no se ofrecen.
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
  Detecta Qt del sistema (`/usr/lib/qt6`) o el Qt oficial de Qt Group (`QT_ROOT_DIR` o `qmake6`;
  también se pueden fijar `RONA_QT_PLUGINS`, `RONA_QT_QML` y `RONA_QT_LIBS`).
- **CI y releases**: `.github/workflows/ci.yml` ejecuta `bun run nativo:test` en Linux con Qt 6.8.3
  oficial (en PRs, cola de merge y pushes a `feat/sin-webview`). `.github/workflows/release.yml`
  compila y prueba el cliente, construye el AppImage con Qt 6.8.3, hace un arranque de humo
  offscreen, escribe `SHA256SUMS.txt` y lo publica en la release de GitHub; también publica la
  imagen Docker del servidor en GHCR. El AppImage sale sin firma de código y la app todavía no
  tiene actualizador automático.

## Consumo y batería (Linux)

En equipos híbridos (por ejemplo Intel Iris Xe + NVIDIA RTX), Qt Multimedia sondea por defecto
todos los aceleradores de vídeo disponibles (VAAPI, VDPAU, CUDA) y glvnd prueba todos los
proveedores EGL. Ese sondeo abre `/dev/nvidia*` y carga bibliotecas de NVIDIA aunque la interfaz
se dibuje en la gráfica integrada, así que la GPU dedicada se queda despierta y consume batería
sin usarse para nada. Para evitarlo, `main()` aplica estos valores por defecto en Linux **antes**
de crear `QApplication` y cualquier objeto de Qt Multimedia (`src/consumo.*`):

| Variable | Valor por defecto | Efecto |
|---|---|---|
| `QT_FFMPEG_DECODING_HW_DEVICE_TYPES` | `vaapi` | Decodifica en la GPU integrada Intel/AMD. Si el sistema no tiene VAAPI, FFmpeg cae a decodificación por CPU sin romper la reproducción. |
| `QT_FFMPEG_ENCODING_HW_DEVICE_TYPES` | `,` | Lista vacía: RoNa no codifica y no sondea codificadores por hardware (NVENC, etc.). |
| `__EGL_VENDOR_LIBRARY_DIRS` | `$XDG_RUNTIME_DIR/rona-egl-<uid>` (o `/tmp/rona-egl-<uid>`) | Directorio propio con un único `50_mesa.json` que apunta a `libEGL_mesa.so.0`, para que glvnd no cargue `libEGL_nvidia`. Sólo se aplica si Mesa EGL está instalado y el usuario no ha fijado ya los proveedores EGL. |

Se respeta cualquier valor que el usuario haya definido antes, **incluido vacío**
(`qEnvironmentVariableIsSet`). Si prefieres otro comportamiento, exporta la variable al lanzar
RoNa:

```bash
# Usar la NVIDIA para decodificar (volverá a despertar la GPU dedicada si hay CUDA)
QT_FFMPEG_DECODING_HW_DEVICE_TYPES=cuda rona-nativa

# Forzar decodificación por CPU (coma = lista vacía de tipos hardware)
QT_FFMPEG_DECODING_HW_DEVICE_TYPES=, rona-nativa

# Volver a permitir todos los proveedores EGL (Mesa y NVIDIA)
__EGL_VENDOR_LIBRARY_DIRS=/usr/share/glvnd/egl_vendor.d rona-nativa
# o, alternativamente, desactivar sólo la restricción de RoNa:
RONA_EGL_MESA=0 rona-nativa

# Forzar render de la interfaz por software (opción manual, no es el valor por defecto:
# pierde la aceleración GPU de la interfaz; el vídeo sigue con la configuración de FFmpeg)
QT_QUICK_BACKEND=software rona-nativa
```

`QT_FFMPEG_DECODING_HW_DEVICE_TYPES` y `QT_FFMPEG_ENCODING_HW_DEVICE_TYPES` son las variables
oficiales de Qt Multimedia (backend FFmpeg); `__EGL_VENDOR_LIBRARY_DIRS` y
`__EGL_VENDOR_LIBRARY_FILENAMES` son las de glvnd. `RONA_EGL_MESA=0` es una salida de emergencia
propia para dejar los proveedores EGL del sistema intactos. Nada de esto cambia el comportamiento
en Windows u otros sistemas.

Para comprobar que la GPU dedicada no se despierta con RoNa abierta:

```bash
ls -l /proc/$(pgrep -n rona-nativa)/fd | grep -E 'nvidia|dri'   # sólo /dev/dri/renderD128
grep -E 'nvidia|vdpau_nvidia' /proc/$(pgrep -n rona-nativa)/maps # sin resultados
fuser /dev/nvidia*                                                # no lista rona-nativa
cat /sys/bus/pci/devices/*/power/runtime_status | grep -c suspended
```

Si queda abierta una instancia anterior de RoNa (o cualquier otro programa que use la RTX), la
GPU seguirá encendida hasta cerrarla del todo (en RoNa, «Salir» desde la bandeja). `nvidia-smi`
también despierta la GPU al consultarla, así que conviene mirar `runtime_status` antes.

## Variables de entorno útiles

| Variable | Para qué sirve |
|---|---|
| `RONA_RAIZ` | Ruta del repositorio si el binario se mueve fuera de `nativo/build`. |
| `RONA_SERVIDOR` | Ruta a un servidor empaquetado (`rona-servidor` o `rona-servidor.exe`); si no, se busca junto al binario y en `../lib/rona`. |
| `RONA_NATIVA_URL` o `--url <url-de-arranque>` | Conectarse a un servidor ya arrancado (el token de arranque se canjea una sola vez). |
| `RONA_SOCKET` | Ruta del socket de instancia única en Linux; en Windows se convierte en un nombre de named pipe estable (útil para pruebas o perfiles aislados). |
| `RONA_SIN_BANDEJA=1` o `--sin-bandeja` | No crea el icono de bandeja aunque el escritorio lo soporte. |
| `RONA_GUION=inicio\|ficha\|buscar\|ajustes\|descargas\|historial\|listas\|perfil\|reproducir` | Recorrido automático para desarrollo y capturas. `ficha` y `reproducir` usan `fixture/aurora-nocturna`. |
| `RONA_CAPTURA=/ruta.png` y `RONA_CAPTURA_MS=6000` | Guarda una captura de la ventana para revisar el render. |
| `RONA_CIERRE_MS=N` | Desarrollo/pruebas: pide cerrar la ventana a los N ms (para comprobar el cierre real). |
| `RONA_SALIR_MS=N` | Desarrollo/pruebas: pulsa «Salir» de la bandeja a los N ms (mismo cierre ordenado que el menú). |
| `RONA_ALLOW_LOOPBACK=1` | Sólo pruebas: permite que el proxy reproduzca medios servidos en `127.0.0.1`. |
| `RONA_EGL_MESA=0` | No restringe los proveedores EGL a Mesa (por defecto sí se restringen en Linux). |
| `QT_FFMPEG_DECODING_HW_DEVICE_TYPES` / `QT_FFMPEG_ENCODING_HW_DEVICE_TYPES` | Si están definidas, RoNa respeta su valor; por defecto `vaapi` y `,`. |

## Estructura

```
nativo/
  CMakeLists.txt           ejecutable `rona-nativa` y pruebas nativas
  src/main.cpp             arranque de Qt Quick, instancia única, bandeja y contexto QML
  src/argumentos.*         `--query`, `--url`, `--sin-bandeja` y enlaces `rona://`
  src/instancia.*          socket local de instancia única
  src/bandeja.*            `QSystemTrayIcon` con mostrar/ocultar y salir
  src/consumo.*            valores por defecto de bajo consumo en Linux (VAAPI, EGL Mesa)
  src/servidor.*           lanza el servidor empaquetado o el CLI con Bun, lo ata al Job Object
                           en Windows y canjea la cookie
  src/api.*                cliente HTTP de la API local
  win/rona.rc.in           icono, versión y metadatos del ejecutable de Windows
  scripts/                 construir.ps1, windows.ps1 (Qt/CMake/VS) y pruebas/ejecutar.ps1
  src/portadas.*           proveedor `image://portada/...` con caché y cookie
  src/iconos.*             proveedor `image://icono/...` que tiñe y rasteriza los SVG propios
  src/subtitulos.*         análisis de WebVTT a señales de tiempo
  qml/Main.qml             ventana, navegación, cierre a bandeja y enlaces
  qml/paginas/             Inicio, Buscar, Ficha, Reproductor, Descargas, Ajustes, Historial,
                           Listas, ListaDetalle, Perfil
  qml/componentes/         TarjetaAnime, TarjetaContinuar, TarjetaHistorial, CarruselAnime,
                           CarruselContinuar, ItemNavegacion, Pieza, Fila, Boton, Icono, Esqueleto
  qml/iconos/              SVG monocromos propios, PNG de marca y su iconos.qrc
  qml/qmldir               singletons Tema y Textos
  qml/tema.js              tokens claros/oscuros reactivos y utilidades visuales
  qml/textos.js            textos de la interfaz en español e inglés
  pruebas/                 integración contra el servidor Bun real, sondas QML,
                           escritorio, prueba HTTP de la API, consumo/batería y
                           ciclo de vida del hijo; ejecutar.sh (Linux) y ejecutar.ps1
                           (Windows), con procesos.h para named pipes/Job Object
packaging/
  icons/                   maestro icon.svg, PNG e icon.ico de la marca
  linux/                   rona.desktop, generar-iconos.sh, instalar.sh y empaquetar.sh
  windows/                 empaquetar.ps1 (portable ZIP con Qt, FFmpeg y servidor)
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
- Paridad de interfaz con WinUI (30/12/2026): la barra lateral agrupada y colapsable, el buscador
  superior, los tokens visuales, Inicio con descubrimiento y listas, Historial, Mis listas (crear,
  renombrar, eliminar, añadir y quitar títulos), Perfil y «Añadir a lista» en la ficha ya están en
  el cliente Qt. Siguen fuera de paridad el salto automático de opening/ending y la cuenta atrás
  del siguiente episodio (el reproductor Qt mantiene el botón manual de saltar y «Siguiente
  episodio» sin autoavance), las acciones avanzadas de Descargas (descargar serie, convertir a
  MP4, limpiar completadas, cambiar carpeta y reproducir desde la descarga local), el actualizador
  nativo, la bandeja en Windows y watch party/cast. El detalle completo y las fases para Windows y
  Android están en `docs/plan-sin-webview.md`.
- El aviso único de «RoNa sigue en segundo plano» al ocultar la ventana a la bandeja se pide con
  `QSystemTrayIcon::showMessage`; si el escritorio no admite mensajes del icono, no se pinta, pero
  el estado «ya avisado» sí queda marcado. Los clics del menú de bandeja siguen sin automatizarse.
- La navegación completa con Tab fuera del reproductor y el contraste de todos los estados no se
  auditaron; el foco visible de `Boton` y las teclas del reproductor sí se probaron.
- El ocultado de controles se probó con ratón simulado por eventos hover en ventana offscreen,
  incluido el fundido de salida/entrada y el caso de pausa, y con capturas reales offscreen a los
  7 s (sin interfaz reproduciendo y en pausa); el movimiento físico del ratón sobre la sesión
  niri no se automatizó.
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
