# RoNa para Windows (WinUI 3)

Cliente nativo de RoNa para Windows, escrito en **C# / .NET 10 con WinUI 3** (Windows App SDK).
No usa WebView2, Tauri, WebKit, Electron ni la SPA React. Comparte el mismo servidor Bun y la misma
API HTTP que el cliente Qt de Linux, así que el progreso de visualización, las marcas y los ajustes
son los mismos.

## Estado

- [x] Proyecto WinUI 3 sin empaquetar y sin consola (`RonaWin.csproj`), icono oficial de RoNa
      (`.ico` en el ejecutable y PNG en la barra de título y la barra lateral).
- [x] Arranque del servidor local: proceso hijo con `CREATE_NO_WINDOW`, Job Object para que muera si
      el cliente muere de golpe, lectura de `RONA_BOOT` y canje del token por la cookie de sesión.
- [x] Instancia única con mutex local.
- [x] API HTTP en C#: feed, tendencias, continuar viendo, favoritos, «Quiero ver», vistos, búsqueda
      SSE, ficha, episodios paginados (en paralelo cuando el proveedor da el total), relacionados,
      resolución de streams, inicio y avance de visionado, ajustes y portadas.
- [x] Identidad visual propia: barra lateral, tipografía, paleta tinta/crema/naranja del icono,
      tarjetas con portada, chips, estados vacíos, de carga y de error.
- [x] **Inicio**: cabecera, «Continuar viendo» (una tarjeta por obra, con progreso y tiempo
      restante), Novedades y Tendencias en estanterías horizontales.
- [x] **Buscar**: una tarjeta por obra. Si varios proveedores tienen el mismo título se agrupan en
      una sola tarjeta con insignia «N fuentes» y la lista de proveedores; al abrirla, la ficha
      permite cambiar de proveedor con el selector «Fuente». La lista se conserva al volver de una
      ficha y se limpia si en Ajustes cambian los proveedores. El cuadro de búsqueda es un `TextBox`
      con plantilla propia (texto centrado en vertical) y el botón «Buscar» mide lo mismo que él
      (48 px de alto); Enter también busca.
- [x] **Ficha**: portada, metadatos, sinopsis ampliable, géneros y estudio, marcas de biblioteca
      (Favorito / Quiero ver / Visto), «Ver episodio 1» y cuadrícula de episodios.
- [x] **Reproductor**: `MediaPlayerElement`/Media Foundation con `AdaptiveMediaSource` para HLS y
      `MediaSource` para archivos progresivos. Progreso enviado cada 5 s y al salir. Si una fuente
      falla o tarda demasiado, prueba sola la siguiente y, si no queda ninguna, muestra un error
      con «Reintentar».
- [x] **Salida segura**: el reproductor se suelta y se destruye fuera de `OnNavigatedFrom`; volver
      mientras reproduce, mientras carga o con una fuente colgada no tumba la app.
- [x] **Ajustes**: tema, idioma y **proveedores** contra `/api/settings`. Cada proveedor instalado
      tiene su interruptor (Activo/Apagado → `disabledProviders`): al apagar Cuevana3, por ejemplo,
      deja de salir en Buscar y en Inicio sin desinstalarlo. Con la prioridad automática apagada
      aparecen los botones Subir/Bajar para el orden manual (`providerPriority`). Los proveedores
      rechazados se listan con su motivo y sin interruptor.
- [x] **Icono en la barra de tareas**: además de `AppWindow.SetIcon`, la ventana fija su icono por
      Win32 (`WM_SETICON` grande y pequeño, y el de la clase de ventana), que es de donde lo leen la
      barra de tareas y Alt+Tab.
- [ ] Bandeja del sistema, descargas, subtítulos, pantalla completa propia y selector de servidor
      remoto.
- [ ] Pruebas automáticas del cliente, empaquetado autocontenido, MSIX/instalador y firma.

## Por qué `?mf=1` en las playlists

El proxy de streams (`packages/server/src/routes/stream.ts`) reescribe las playlists HLS. El
cliente WinUI pide las suyas con `?mf=1`, un modo pensado para Media Foundation:

- añade extensión a las URIs hijas: `.m3u8` para sub-playlists, `.mp4` para segmentos e
  inicializadores fMP4 y `.ts` para MPEG-TS;
- impone el `Content-Type` que corresponde al contenido (el upstream a veces declara
  `text/html` para un inicializador fMP4 o sirve un TS disfrazado de PNG);
- no reempaqueta los segmentos fMP4 (eso es `?nativo=1`, para el FFmpeg del cliente Qt);
- en MPEG-TS, quita la basura que algunos CDN anteponen al segmento (PNG de 1×1, ID3) para que
  Media Foundation encuentre el primer byte de sincronismo.

`?nativo=1` y las rutas sin marca siguen igual para Qt y para el navegador.

## Si la base de datos está ocupada o en sólo lectura

Windows permite que otro proceso (un antivirus, una copia de seguridad, la instancia anterior
cerrándose) tenga `rona.db` un instante sin compartir escritura. SQLite entonces abre el archivo
**en sólo lectura sin avisar**: las lecturas van, y el primer guardado falla con `attempt to write a
readonly database`. Eso era lo que rompía la lista de episodios de una ficha que aún no estaba en
caché. Hay dos defensas:

- `openDb` (`packages/catalog-store/src/db.ts`) comprueba al abrir que la conexión escribe de
  verdad (reescribe `user_version` con su mismo valor) y, si no, cierra, espera y reintenta hasta
  4 veces. Si sigue en sólo lectura, el servidor no arranca a medias: `ServerHost` reconoce el
  error, reintenta el proceso y, si persiste, muestra un mensaje claro con «Reintentar».
- `readThrough` (`packages/server/src/cache-read.ts`) trata el guardado en caché como una
  comodidad: si falla, sirve igual lo que acaba de traer el proveedor y anota el fallo sin tumbar
  la respuesta. Un fallo de caché ya no deja una ficha sin episodios.

## Requisitos

- Windows 10 1809 o superior (probado en Windows 11).
- SDK de .NET 10.
- Para desarrollo desde el repositorio: Bun y las dependencias instaladas (`bun install`).
- Para ejecutar el empaquetado: `rona-servidor.exe` junto a `Rona.exe`, o la variable
  `RONA_SERVIDOR`. También se puede apuntar a un servidor ya arrancado con `RONA_NATIVA_URL`
  (el enlace `?boot=` de un servidor recién iniciado).

## Compilar y ejecutar

```powershell
bun run nativo-win:build
bun run nativo-win
```

O directamente:

```powershell
dotnet build nativo-win/RonaWin.csproj -c Debug -p:Platform=x64
dotnet run --project nativo-win -c Debug -p:Platform=x64
```

Si el SDK no está en el `PATH`, el script `nativo-win/scripts/compilar.ps1` también busca en
`DOTNET_ROOT` o en la variable `DOTNET`.

### Diagnóstico opcional

Con `RONA_WIN_LOG=1` el reproductor escribe `rona-win.log` junto al ejecutable (arranque de la
fuente, estado de `AdaptiveMediaSource`, `MediaOpened`/`MediaFailed`, posición al salir y si el
`Dispose` se hizo o se dejó al GC). Un fallo de arranque deja `rona-startup-error.log` en la misma
carpeta. Sin esas variables no se escribe nada.

## Estructura

```
nativo-win/
  RonaWin.csproj
  App.xaml / App.xaml.cs          aplicación, recursos de estilo, instancia única, fallo de arranque
  MainWindow.xaml / .cs           barra de título, barra lateral propia, navegación y modo reproductor
  Models/RonaModels.cs            contrato JSON con la API, textos de ficha y SearchGroup
  Services/ServerHost.cs          proceso del servidor, Job Object, sesión
  Services/RonaApi.cs             cliente HTTP y SSE
  Services/Registro.cs            registro de diagnóstico opcional (RONA_WIN_LOG=1)
  Controls/CoverImage.xaml/.cs    portada a través de /api/cover con cancelación por versión
  Controls/Convertidores.cs       bool → Visibility para las plantillas
  Views/                          Inicio, Buscar, Ficha, Reproductor, Ajustes
  Assets/AppIcon.ico / .png       icono oficial de RoNa
  scripts/compilar.ps1
```

El servidor sigue siendo el de `packages/cli` y la lógica de proveedores, catálogo, historial y
ajustes vive en `packages/*`; este cliente solo pinta la interfaz y habla HTTP con la misma sesión.

## Verificación hecha en este equipo

Con un servidor temporal y datos de prueba (no la base del usuario):

- Búsqueda `naruto`: 84 resultados de 6 proveedores se muestran como 67 obras; «Naruto» aparece una
  vez con «5 fuentes» (antes salía tres veces).
- Reproductor: AnimeAV1 (HLS fMP4) y JKAnime (HLS TS con prefijo PNG) abren y avanzan; un
  episodio de AnimeAV1 se reanuda en la posición guardada; al elegir una fuente caída se prueba
  sola la siguiente.
- Volver desde el reproductor: tras 25 s de reproducción, durante la carga y con
  `AdaptiveMediaSource.CreateFromUriAsync` aún en vuelo; la app siguió viva en los tres casos y
  guardó la posición (el binario anterior se cerraba con `0xC000027B` en el tercero).
- Proveedores: con Cuevana3 apagado en Ajustes y guardado, la búsqueda `frieren` pasó de «4 obras ·
  6 fuentes» (con Cuevana3) a «2 obras · 4 fuentes» (solo AnimeAV1 y JKAnime); al volver a Buscar
  los resultados viejos se habían limpiado solos. El orden manual (prioridad automática apagada,
  JkAnime arriba) y los interruptores quedaron guardados en la base (`disabledProviders`,
  `providerPriority`, `autoSpeedPriority`) y la pantalla los volvió a leer sin marcar cambios
  pendientes.
- La ficha «Kanata kara» (JKAnime) abierta desde Inicio cargó «12 disponibles» y «Ver episodio 1»
  sin errores.
- Buscar: el texto «frieren» queda centrado en el cuadro de 48 px y el botón «Buscar» mide lo
  mismo; Enter y el botón lanzan la búsqueda.
- Icono: la ventana responde a `WM_GETICON` grande/pequeño y a `GetClassLongPtr(GCLP_HICON)` con el
  icono de RoNa; la captura de la barra de tareas lo muestra en el botón de la app.
- Base en sólo lectura: el servidor sale con `attempt to write a readonly database` (mensaje que
  `ServerHost` reconoce para reintentar) y arranca bien en cuanto se quita el atributo; prueba
  unitaria de `readThrough` con escritura y anotación fallidas sirviendo igual el dato del
  proveedor; prueba de `openDb` que rechaza una base en sólo lectura.
- `dotnet build` Debug y Release sin errores; `bun test packages/server/src/routes/stream.test.ts`
  en verde (42 pruebas, incluidas las tres de `mf=1`); `bun test packages/catalog-store
  packages/cli packages/server/src/routes` en verde (1193 pruebas); `tsc --noEmit` sin errores.

Pendiente de comprobar: instalador/MSIX y firma, reproducción en un equipo limpio sin Smart App
Control, subtítulos y descargas.
