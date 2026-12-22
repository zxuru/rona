# RoNa para Windows (WinUI 3)

Cliente nativo de RoNa para Windows, escrito en **C# / .NET 10 con WinUI 3** (Windows App SDK).
No usa WebView2, Tauri, WebKit, Electron ni la SPA React; tampoco es el cliente Qt. Comparte el
mismo servidor Bun y la misma API HTTP que el cliente Qt de Linux, así que el progreso de
visualización, las marcas, las listas y los ajustes son los mismos en ambos.

## Estado

- [x] Proyecto WinUI 3 sin empaquetar y sin consola (`RonaWin.csproj`), icono oficial de RoNa
      (`.ico` en el ejecutable y PNG en la barra de título y la barra lateral). La ventana fija su
      icono también por Win32 (`WM_SETICON` grande y pequeño, y el de la clase de ventana), que es
      de donde lo leen la barra de tareas y Alt+Tab.
- [x] Arranque del servidor local: proceso hijo con `CREATE_NO_WINDOW`, Job Object para que muera si
      el cliente muere de golpe, lectura de `RONA_BOOT` y canje del token por la cookie de sesión.
- [x] Instancia única con mutex local.
- [x] API HTTP/SSE en C#: feed, tendencias, continuar viendo, historial, perfil, favoritos, «Quiero
      ver», vistos, búsqueda SSE, ficha, episodios paginados, relacionados, miniaturas de episodios,
      descubrimiento de AniList (top 100, tendencia y películas), listas personalizadas, descargas
      (incluye crear descarga de un episodio o de una serie, pausar, reanudar, convertir y limpiar),
      resolución de streams, inicio y avance de visionado, ajustes y portadas.
- [x] Identidad visual propia: barra lateral, tipografía, paleta tinta/crema/naranja del icono,
      tarjetas con portada, chips, estados vacíos, de carga y de error.
- [x] **Barra lateral y barra de título**: la búsqueda vive en la barra de título (lupa, borrar y
      Enter). La barra lateral se colapsa a iconos de 44×44 y se agrupa en «Explorar» (Inicio),
      «Tu biblioteca» (Historial, Descargas, Mis listas, Perfil) y «Sistema» (Ajustes). En el
      reproductor la barra lateral desaparece y el vídeo usa todo el ancho.
- [x] **Inicio**: «Continuar viendo» (una tarjeta por obra, con progreso y tiempo restante),
      «Quiero ver» (siempre visible, con una pista si está vacía), «Mis listas» (cada lista como
      fila con sus primeros títulos), «Novedades» de los proveedores, «Top 100 de AniList» (por
      puntuación), «Popular ahora» (tendencia de AniList) y «Películas más vistas» (películas del
      año por popularidad). Cada sección se pide y se pinta por su cuenta: si una falla, las demás
      siguen apareciendo y AniList avisa sin tumbar el resto. Las portadas de AniList se descargan
      aparte con un límite de descargas simultáneas.
- [x] **Buscar**: una tarjeta por obra. Si varios proveedores tienen el mismo título se agrupan en
      una sola tarjeta con insignia «N fuentes» y la lista de proveedores; al abrirla, la ficha
      permite cambiar de proveedor con el selector «Proveedor». La lista se conserva al volver de
      una ficha y se limpia si en Ajustes cambian los proveedores.
- [x] **Ficha**: fondo de AniList y portada, metadatos, sinopsis ampliable, géneros y estudio, marcas
      de biblioteca (Favorito / Quiero ver / Visto), «Añadir a lista» (marca o desmarca este título
      en cualquiera de tus listas y permite crear una nueva ahí mismo), «Ver episodio 1» y
      cuadrícula de episodios con miniatura si AniList la tiene (si no, el número). En cada episodio
      se ve el estado de su descarga (anillo de progreso, marca verde) y se puede descargar; también
      está «Descargar serie» y un acceso a «Ver descargas».
- [x] **Reproductor**: `MediaPlayerElement`/Media Foundation con `AdaptiveMediaSource` para HLS y
      `MediaSource` para archivos progresivos. Progreso enviado cada 5 s y al salir. Selector de
      «Servidor»; si una fuente falla o tarda más de 12 s, prueba sola la siguiente y, si no queda
      ninguna, muestra un error con «Reintentar» y «Probar otro servidor». Al cambiar de fuente a
      mitad de reproducción se retoma desde donde iba.
- [x] **Reproductor: pantalla completa y atascos**: F11 alterna pantalla completa y Esc sale de
      ella (también hay botón), recordando tamaño y posición de la ventana. La barra superior se
      oculta a los 2 s de reproducir y vuelve al mover el mouse o entrar en ella. Si la posición no
      avanza en 7 s aunque el reproductor diga que reproduce (o se quede en «cargando»), recarga la
      fuente saltando al siguiente tramo de 10,5 s; «Pausado» es decisión del usuario y se respeta.
- [x] **Reproductor: saltos y siguiente episodio**: con la duración conocida se piden a
      `/api/anime/:proveedor/:ref/enrichment` y `/api/skip-times/:anilistId/:episodio?length=` los
      intervalos de opening, ending y resumen. Mientras la posición cae dentro de uno aparece
      «Saltar opening/ending/resumen» (también con la tecla S), aunque la barra superior esté
      oculta; el salto deja la reproducción al final del intervalo menos el margen configurado
      (0–5 s), sin pasarse de la duración real. Si el salto automático está encendido salta una
      sola vez por intervalo y episodio; el botón vuelve a ofrecerse al salir y volver a entrar.
      Al terminar, la tarjeta de fin muestra el siguiente episodio real de la lista con cuenta
      atrás de 8 s, «Reproducir ahora» y «Cancelar»; con el paso automático apagado no avanza sola.
      El siguiente se reproduce en la misma página (se conserva la pantalla completa y «Volver»
      sigue yendo a la ficha), mantiene el modo y usa la descarga local si existe. Las preferencias
      (paso automático, salto automático, margen y consulta a AniSkip) se guardan en
      `%LOCALAPPDATA%\RoNa\reproductor.json` y se editan en Ajustes → Reproductor.
- [x] **Salida segura**: el reproductor se suelta y se destruye fuera de `OnNavigatedFrom`; volver
      mientras reproduce, mientras carga o con una fuente colgada no tumba la app.
- [x] **Descargas**: página propia con la lista de episodios guardados, tamaño, modo, estado y
      progreso (se refresca cada segundo), espacio ocupado y libre. Permite reproducir lo ya
      descargado (a través de un puente local que pone la cookie, con rangos para buscar dentro del
      vídeo), pausar, reanudar, convertir a MP4, quitar del disco con confirmación, limpiar las
      completadas, abrir la carpeta en el Explorador y cambiarla con el selector de carpetas.
- [x] **Historial**: todo lo reproducido, de lo más reciente a lo más antiguo, paginado con «Cargar
      más», con portada, episodio, avance, estado y fecha; abre una tarjeta para retomar y permite
      quitar un episodio del historial.
- [x] **Mis listas**: crear, renombrar y eliminar listas con el nombre que quieras (hasta 60
      caracteres, sin duplicados aunque cambien mayúsculas). Cada lista tiene su pantalla con sus
      títulos, «Quitar de esta lista» y acceso a la ficha. En Ajustes no hay que hacer nada: las
      listas se guardan en el servidor.
- [x] **Perfil**: favoritos, Quiero ver, vistos y últimas reproducciones, leídos de
      `GET /api/profile`; abre fichas y el historial.
- [x] **Ajustes**: tema, idioma, **reproductor** (siguiente episodio automático, saltar opening y
      ending automáticamente, margen del salto y consulta a AniSkip; se guardan al instante en este
      equipo) y **proveedores** contra `/api/settings`. Cada proveedor instalado
      tiene su interruptor (Activo/Apagado → `disabledProviders`): al apagar Cuevana3, por ejemplo,
      deja de salir en Buscar y en Inicio sin desinstalarlo. Con la prioridad automática apagada
      aparecen los botones Subir/Bajar para el orden manual (`providerPriority`). Los proveedores
      rechazados se listan con su motivo y sin interruptor.
- [ ] Bandeja del sistema, subtítulos externos y selector de servidor remoto (URL y token por
      HTTPS).
- [x] Empaquetado autocontenido en ZIP y autoextraible `.exe`
      (`packaging/windows/empaquetar-winui.ps1`, comando `bun run nativo-win:empaquetar:windows`) y
      publicación en `release.yml` (trabajo `winui-windows`, archivos
      `rona-<versión>-winui-windows-x64.zip` y `rona-<versión>-winui-windows-x64-autoextraible.exe`).
      El autoextraible lleva el ZIP incrustado, el icono oficial y el lanzador
      `packaging/windows/autoextraible/RonaIniciar.cs`, y se extrae en
      `%LOCALAPPDATA%\Programs\RoNa\<versión>`. La primera vez muestra una ventana oscura con el
      icono oficial, la barra de extracción y, al terminar, dos botones: **Colocar icono en el
      escritorio** (crea `RoNa.lnk` en el escritorio) y **Abrir RoNa**. El acceso directo apunta a
      `%LOCALAPPDATA%\Programs\RoNa\Iniciar RoNa.exe`, un lanzador estable que abre siempre la
      versión más nueva instalada: sigue funcionando después de actualizar aunque la limpieza borre
      la carpeta de la versión anterior. En arranques posteriores el autoextraible reutiliza la
      carpeta y abre la app directamente; el actualizador lo llama con `--abrir` para saltarse la
      ventana de bienvenida. `--icono-escritorio` (solo pruebas) crea el acceso directo sin
      interfaz y `RONA_ESCRITORIO_DIR` / `RONA_AUTOEXTRAIBLE_DESTINO` redirigen escritorio y
      carpeta de instalación en pruebas. El empaquetador fija la versión publicada en `Rona.exe`
      (`-p:Version` / `-p:InformationalVersion`), que es la que se compara al buscar
      actualizaciones.
- [x] **Actualizaciones desde GitHub** (`Services/Actualizaciones.cs` y la tarjeta
      «Actualizaciones» de Ajustes): consulta `releases/latest` de `zxuru/rona` (como mucho una vez
      cada 10 minutos; el resultado se guarda en memoria), avisa con un punto en Ajustes si hay una
      versión nueva, descarga `rona-<versión>-winui-windows-x64-autoextraible.exe` en
      `%LOCALAPPDATA%\Programs\RoNa\Updates` y solo lo instala si el SHA-256 coincide con
      `SHA256SUMS-winui-windows.txt`. Un lanzador oculto espera a que RoNa se cierre y abre el
      autoextraible; los datos, listas y descargas del usuario no se tocan. La variable
      `RONA_ACTUALIZACIONES_DIR` solo existe para pruebas. Si Windows bloquea el ejecutable sin firma
      (Smart App Control), el aviso queda en la tarjeta y hay que bajar la release a mano.
- [x] **Limpieza de versiones anteriores** (`Actualizaciones.LimpiarInstalacionesAnteriores`, en
      segundo plano al arrancar): si RoNa corre desde `%LOCALAPPDATA%\Programs\RoNa\<versión>`, borra
      las carpetas hermanas de versiones estrictamente anteriores, los restos `*.parcial` de más de
      un día y los autoextraibles de versiones viejas de `Updates`. Conserva la versión actual, las
      más nuevas, las carpetas ajenas y cualquier portable descomprimido a mano; no sigue accesos
      directos ni uniones y nunca toca datos, listas ni descargas. `RONA_INSTALACIONES_DIR` es solo
      para pruebas.
- [ ] Pruebas automáticas del cliente, MSIX/instalador y firma.

## Por qué `?mf=1` en las playlists

El proxy de streams (`packages/server/src/routes/stream.ts`) reescribe las playlists HLS. El
cliente WinUI pide las suyas con `?mf=1`, un modo pensado para Media Foundation:

- añade extensión a las URIs hijas: `.m3u8` para sub-playlists, `.mp4` para segmentos e
  inicializadores fMP4 y `.ts` para MPEG-TS;
- impone el `Content-Type` que corresponde al contenido (el upstream a veces declara
  `text/html` para un inicializador fMP4 o sirve un TS disfrazado de PNG);
- no reempaqueta los segmentos fMP4 (eso es `?nativo=1`, para el FFmpeg del cliente Qt);
- en MPEG-TS, quita la basura que algunos CDN anteponen al segmento (PNG de 1×1, ID3) para que
  Media Foundation encuentre el primer byte de sincronismo;
- **quita de la lista los segmentos que no tienen vídeo**: un PNG/JPEG/GIF/WebP de relleno, una
  respuesta de error o un TS de menos de 188 bytes. Antes Media Foundation se quedaba en el último
  fotograma con estado «reproduciendo» y el reproductor parecía colgado. La lista resultante es
  coherente (duración de la variante menos los tramos quitados) y se separa con
  `#EXT-X-DISCONTINUITY` cuando hace falta.

`?nativo=1` y las rutas sin marca siguen igual para Qt y para el resto de clientes.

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

## AniList: Inicio, miniaturas y perfil

- **Inicio**: `GET /api/discover/top100` (100 obras por `SCORE_DESC`), `GET /api/discover/trending`
  (30 por `TRENDING_DESC`) y `GET /api/discover/movies` (películas del año en curso por
  popularidad). Lo que alimenta Inicio se guarda **un día** en la caché local; la parrilla de
  emisión y lo recién emitido caducan cada 30 minutos. Una tarjeta de AniList sin ficha local abre
  la búsqueda con su título para que elijas proveedor.
- **Miniaturas de episodios**: se piden a AniList (`streamingEpisodes`) y se sirven sólo desde
  AniList y su CDN; si una obra no tiene, la tarjeta muestra el número del episodio, nunca el arte
  de la serie. Se cachean una semana.
- **Perfil**: exportar e importar (`/api/profile/export` e `/api/profile/import`) llega a la
  versión 2 con las listas personalizadas; los archivos de la versión 1 se siguen leyendo.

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
  MainWindow.xaml / .cs           barra de título con buscador, barra lateral, navegación,
                                  modo reproductor y pantalla completa
  Models/
    RonaModels.cs                 contrato JSON con la API, textos de ficha y SearchGroup
    DescubrimientoYListas.cs      AniList (Top 100, Popular ahora, Películas) y listas
    EpisodeVista.cs               episodio con miniatura, estado de descarga y marcas
  Services/
    ServerHost.cs                 proceso del servidor, Job Object, sesión
    RonaApi.cs                    cliente HTTP y SSE
    PuenteDescargas.cs            puente local 127.0.0.1 para reproducir descargas con cookie
    Registro.cs                   registro de diagnóstico opcional (RONA_WIN_LOG=1)
  Controls/CoverImage.xaml/.cs    portada a través de /api/cover con cancelación por versión
  Controls/Convertidores.cs       bool → Visibility y otros convertidores de plantilla
  Views/                          Inicio, Buscar, Ficha, Reproductor, Historial, Descargas,
                                  Mis listas, Lista, Perfil y Ajustes
  Assets/AppIcon.ico / .png       icono oficial de RoNa
  scripts/compilar.ps1
```

El servidor sigue siendo el de `packages/cli` y la lógica de proveedores, catálogo, historial,
listas y ajustes vive en `packages/*`; este cliente sólo pinta la interfaz y habla HTTP con la
misma sesión.

## Verificación hecha en este equipo

Con el servidor real y datos de prueba (no la base del usuario), en rondas del 20 y 21 de diciembre
de 2026:

- Búsqueda `naruto`: 84 resultados de 6 proveedores se muestran como 67 obras; «Naruto» aparece una
  vez con «5 fuentes». Al pulsar la lupa o Enter en la barra de título, `frieren` devuelve
  4 obras · 6 fuentes.
- Reproductor: AnimeAV1 (HLS fMP4) y JKAnime (HLS TS con prefijo PNG) abren y avanzan; un episodio
  de AnimeAV1 se reanuda en la posición guardada; al elegir una fuente caída se prueba sola la
  siguiente.
- Atascos y saltos: en *Tank Chair* la lista tenía 149 segmentos y 29 eran PNG de relleno; el
  servidor la dejó en 120 segmentos útiles y 26 discontinuidades, y la reproducción pasó de
  648,3 s a 972,0 s sin atascos. Un salto forzado y la reapertura funcionaron; el progreso se
  ajustó a 545 s.
- Volver desde el reproductor: tras 25 s de reproducción, durante la carga y con
  `AdaptiveMediaSource.CreateFromUriAsync` aún en vuelo; la app siguió viva en los tres casos y
  guardó la posición (el binario anterior se cerraba con `0xC000027B` en el tercero).
- Pantalla completa y barra: el botón, F11 y Esc alternan la pantalla completa y restauran tamaño y
  posición; la barra superior se oculta al reproducir y vuelve con el mouse.
- Proveedores: con Cuevana3 apagado en Ajustes y guardado, la búsqueda `frieren` pasó de «4 obras ·
  6 fuentes» (con Cuevana3) a «2 obras · 4 fuentes» (solo AnimeAV1 y JKAnime); al volver a Buscar
  los resultados viejos se habían limpiado solos. El orden manual (prioridad automática apagada,
  JkAnime arriba) y los interruptores quedaron guardados en la base (`disabledProviders`,
  `providerPriority`, `autoSpeedPriority`) y la pantalla los volvió a leer sin marcar cambios
  pendientes.
- La ficha «Kanata kara» (JKAnime) abierta desde Inicio cargó «12 disponibles» y «Ver episodio 1»
  sin errores.
- Historial y Perfil: el historial enseñó 10 episodios en dos columnas y «Cargar más»; el perfil
  leyó Favoritos, Quiero ver, Vistos y Últimas reproducciones; abrir una tarjeta lleva a la ficha o
  al reproductor y «Volver» restaura la pantalla.
- Descargas: la página enseñó 12 descargas (Kono Subarashii, episodios 3 a 10), 2,1 GB ocupados y
  422 GB libres. Reproducir la descarga del episodio 10 («Episodio 10 · Descargado», «Archivo ·
  Descargado») siguió desde 11:50 sin atascos. Pausar, Reanudar y Quitar con confirmación se
  probaron sobre una descarga de prueba que falló por `ECONNREFUSED` del proveedor; al quitarla
  quedaron las 12 originales. El selector de carpeta se abrió hasta `jkanime/subcarpetas` y se
  canceló sin cambios.
- Inicio: «Continuar viendo» (4 en curso) y «Quiero ver» (3 títulos) se pintan; el lateral tiene
  «Mis listas» y la ficha «Añadir a lista». Las rutas nuevas del servidor se comprobaron en vivo
  (`top100` devuelve 100 piezas, `trending` 30, `movies` 5; listas: crear, renombrar, duplicado
  409, pertenencia, borrar) y la suite completa dio 2973 pruebas en verde, `typecheck` y Biome
  limpios. La revisión visual final de las filas de AniList y de las acciones de listas en la app
  quedó pendiente al cerrar esta ronda.
- Base en sólo lectura: el servidor sale con `attempt to write a readonly database` (mensaje que
  `ServerHost` reconoce para reintentar) y arranca bien en cuanto se quita el atributo; prueba
  unitaria de `readThrough` con escritura y anotación fallidas sirviendo igual el dato del
  proveedor; prueba de `openDb` que rechaza una base en sólo lectura.
- Icono: la ventana responde a `WM_GETICON` grande/pequeño y a `GetClassLongPtr(GCLP_HICON)` con el
  icono de RoNa; la captura de la barra de tareas lo muestra en el botón de la app.
- `dotnet build` Debug y Release sin errores ni avisos.

Pendiente de comprobar: instalador/MSIX y firma, reproducción en un equipo limpio sin Smart App
Control, subtítulos externos y bandeja; completar una descarga nueva desde cero, «Limpiar
completadas», «Abrir carpeta» y «Convertir a MP4» (los botones existen y están habilitados, pero no
se ejecutaron para no tocar las descargas reales); y medir RAM, CPU y decodificación por hardware.
