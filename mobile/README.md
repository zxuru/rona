# RoNa móvil

Cáscara Tauri para Android, iOS y Android TV. **No contiene lógica de producto**: la UI y el núcleo
siguen en `packages/web` y `packages/core`.

## Estructura

```
mobile/
└─ src-tauri/
   ├─ tauri.conf.json       ventana, CSP, `frontendDist` y mínimos
   ├─ capabilities/         la superficie de IPC, cerrada salvo `core:default`
   ├─ Cargo.toml            `rona-mobile`; el crate de Android es una librería
   └─ gen/android/          el proyecto Gradle que genera `tauri android init`
```

`frontendDist` apunta a `packages/web/dist`. El `beforeBuildCommand` construye esa carpeta antes de
empaquetar.

## Requisitos

- Rust + `cargo`, con los targets de Android (`rustup target add …`).
- JDK 17+ (`JAVA_HOME`).
- Android SDK (`ANDROID_HOME`) con `platform-tools`, el platform que use el proyecto y **NDK 27**.
- `NDK_HOME` apuntando a `%ANDROID_HOME%\ndk\<versión>`.

## Comandos

Desde la raíz:

```bash
bun run mobile:android:init     # una vez: genera gen/android
bun run mobile:android:dev      # compila, instala y abre en el emulador
bun run mobile:android:build    # APK/AAB de release
```

El proyecto también se puede abrir con Android Studio desde `mobile/src-tauri/gen/android`.
`android:dev` no tiene recarga en caliente todavía: recompila el bundle y el `.so` igual que un
build, que es lo que permite que Tauri embeba los assets.

## Proveedores incluidos

El APK **no lleva scrapers en el árbol de git**. El paquete se inyecta al construir:

```bash
# Opción A: una ruta cualquiera
RONA_MOBILE_PROVIDERS=/ruta/a/providers bun run mobile:android:build

# Opción B: copiar los .ts a mobile/providers/ (ignorado por git)
cp /ruta/a/providers/*.ts mobile/providers/
bun run mobile:android:build
```

Cada archivo debe exportar un `Provider` por defecto y usar `CallOptions.fetch`; no se ejecuta nada
descargado en tiempo de ejecución. Sin proveedores, el build cae en el de prueba (datos inventados) y
la app sigue arrancando, pero no hay contenido real.

El primer arranque **enciende todos los incluidos**. En `Ajustes → Fuentes` cada uno tiene su mando
para apagarlo o volver a encenderlo: la elección se guarda en la base y se aplica al registro vivo,
así que la siguiente búsqueda ya no lo consulta. No hace falta recompilar ni reiniciar; el archivo del
proveedor sigue dentro del APK y volver a encenderlo lo devuelve a su sitio.

## Red nativa

Los sitios de anime no mandan `Access-Control-Allow-Origin`: un `fetch` del WebView no puede leer
sus páginas. La cáscara usa `tauri-plugin-http`, que hace la petición desde Rust y devuelve el
cuerpo al WebView. El transporte de la API, hls.js y el proxy de bytes pasan por ahí; la lista
blanca de destinos de `fetchAllowed` se conserva, salvo la comprobación del nombre resuelto, que
está declarada en `SECURITY.md`. La superficie de IPC sigue cerrada: sólo `core:default` y HTTP.

## Estado medido

- `tauri android init` genera un manifiesto con `LEANBACK_LAUNCHER`,
  `android.software.leanback` y `usesCleartextTraffic=false` en release.
- **Barras del sistema.** `MainActivity` lee `WindowInsets` y escribe el recorte
  como `--inset-*`; las hojas lo suman además de `env(safe-area-inset-*)`. Con
  navegación por gestos `safe-area-inset-bottom` vale cero y la barra inferior
  quedaba debajo del tirador. El fondo del WebView se tiñe con el tema y los
  iconos de estado y navegación cambian con `data-theme`. Medido en el emulador
  `Medium_Phone_API_37.0`: cabecera por debajo de la barra de notificaciones,
  barra inferior por encima del tirador y carteles a dos columnas con la portada
  entera.
- **La cabecera se guarda al bajar.** En pantalla estrecha la cabecera se
  esconde a los 16 px de bajada pasados los 72 del principio y vuelve con 48 px
  de subida; el foco también la devuelve. El «?» de la guía va al borde derecho,
  la barra inferior deja sólo los iconos (el nombre sigue en el documento para
  el lector de pantalla) y el filtro de formato es una píldora en la cabecera,
  no una fila sobre la home. Medido en el e2e a 390×844: cabecera oculta al
  bajar y visible al subir, barra sin etiquetas visibles y chip de formato en la
  cabecera.
- `minSdk 26`, `targetSdk 37`, `versionCode 11004` para la `0.11.4`.
- APK de debug ARM64 generado y firmado con la clave de debug en esta máquina.
- Instalado y abierto en el emulador `Medium_Phone_API_37.0` (Android 37): la interfaz arranca con
  el layout táctil, la barra inferior y la Biblioteca oculta por capacidad. El origen
  `http://tauri.localhost` se reconoce como móvil sin inyectar nada.
- **La API corre dentro del WebView.** `bun run build:mobile` produce `packages/web/dist-mobile` con
  Hono, el contenedor y SQLite en WebAssembly; la pantalla de Ajustes lee y escribe, la home pide
  AniList y la búsqueda cruza el proveedor incluido. La base sobrevive al cierre porque se vuelca a
  IndexedDB.
- Medido en el emulador: la búsqueda de `aurora` devuelve el título del fixture **y** uno de AniList,
  la ficha lista doce episodios, marcar un favorito y recargar lo conserva, y el ajuste de saltos
  automáticos sobrevive a la recarga. Las descargas y la Biblioteca no se pintan por capacidad.
- **Contenido real y reproducción HLS.** Con los seis proveedores del paquete descargado
  (`jkanime`, `animeav1`, `animex`, `cuevana3`, `gnula`, `pelisplushd`): la búsqueda de `jujutsu`
  devuelve 23 resultados de 4 fuentes, la ficha de `jujutsu-kaisen-tv` lista 24 episodios y el
  episodio 1 se reproduce en HLS (23:56 de duración, posición avanzando) con hls.js y su cargador
  basado en `fetch`. `gnula` responde 403 y `pelisplushd` agota el plazo: son fallos del sitio, la
  app los enseña como avisos y no deja de enseñar las otras fuentes.
- Tauri **embebe** el frontend en la biblioteca Rust al compilar (`generate_context!`), así que un
  cambio de interfaz exige volver a compilar el `.so`, no sólo pasar Gradle.

## Windows sin Modo desarrollador

`tauri android build` crea un enlace simbólico del `.so` en `jniLibs` y Windows lo rechaza si el
usuario no tiene `SeCreateSymbolicLinkPrivilege` (error «Creation symbolic link is not allowed»).
Soluciones:

1. Activar **Modo desarrollador** en Windows, o
2. ejecutar la terminal como administrador, o
3. compilar la librería con `cargo build --target aarch64-linux-android` (con
   `CARGO_TARGET_DIR` fuera del repositorio y el linker del NDK), copiarla a
   `gen/android/app/src/main/jniLibs/arm64-v8a/` y compilar con Gradle quitando el plugin `rust`
   del `app/build.gradle.kts` **solo en la copia local**. Es un rodeo de esta máquina, no la
   configuración que se versiona.

El APK de debug de esta sesión se generó con el rodeo 3. La configuración versionada conserva el
plugin `rust`, que es la que funciona en CI y en máquinas con Modo desarrollador.

## Pendiente de F2

- **PiP de actividad** y reproducción en segundo plano.
- **Medición en un dispositivo Android real**, no sólo el emulador; y 30 minutos de reproducción
  sin cortes, seek y primer fotograma contra los presupuestos de `docs/plan-movil-tv.md`.
- **Descargas offline** (F3), que hoy se ocultan por capacidad.
- **Proveedores que bloquean la petición** (gnula 403, pelisplushd lento): no es un fallo de la
  cáscara, pero conviene enseñar el motivo y no esperar los 8 s completos en la búsqueda.
