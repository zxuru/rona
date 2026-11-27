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
bun run mobile:android:dev      # emulador o dispositivo conectado
bun run mobile:android:build    # APK/AAB de release
```

El proyecto también se puede abrir con Android Studio desde `mobile/src-tauri/gen/android`.

## Estado medido

- `tauri android init` genera un manifiesto con `LEANBACK_LAUNCHER`,
  `android.software.leanback` y `usesCleartextTraffic=false` en release.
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

- **Reproductor**: el proxy de bytes necesita CORS del sitio de video, y casi ninguno lo da. El
  siguiente corte es un transporte nativo (`reqwest` por IPC o un cargador de hls.js) para que el
  `<video>`/hls.js no pida los segmentos al origen del WebView.
- PiP de actividad y reproducción en segundo plano.
- Proveedores reales en el paquete del build (hoy va el de prueba, con URLs de `fixture.invalid`).
- Medición en un dispositivo Android real, no sólo el emulador.
