# RoNa — clientes nativos sin WebView

RoNa es un visor de anime **local** con un cliente nativo por plataforma sobre el mismo servidor Bun
y la misma base SQLite. Nada de Tauri, WebView, WebKit, Electron, React ni `hls.js`: la interfaz se
dibuja con las herramientas nativas de cada sistema y el vídeo lo reproduce el motor del sistema o
FFmpeg. El progreso, las marcas, las listas y los ajustes viven en el servidor, así que se comparten
entre clientes.

| Plataforma | Cliente | Reproductor |
|---|---|---|
| Linux | **Qt 6 Quick/QML** en [`nativo/`](nativo/README.md) (C++20) | Qt Multimedia con FFmpeg |
| Windows | **WinUI 3** en [`nativo-win/`](nativo-win/README.md) (C#/.NET 10), más el portable Qt | Media Foundation (`MediaPlayerElement`); Qt Multimedia en el portable |
| macOS, Android y TV | pendientes (ver [el plan](docs/plan-sin-webview.md)) | — |

## Qué puedes hacer

**Cliente WinUI 3 de Windows** (`nativo-win/`):

- **Inicio**: Continuar viendo (una tarjeta por obra), Quiero ver, Mis listas, Novedades de tus
  proveedores, Top 100 de AniList por puntuación, Popular ahora (lo que marca tendencia en AniList)
  y Películas más vistas (las películas del año por popularidad). Cada sección carga por su cuenta:
  si AniList o un proveedor falla, el resto sigue apareciendo.
- **Buscar**: desde la barra de título; los resultados llegan en vivo y se agrupan en una tarjeta
  por obra con el número de fuentes («N fuentes»). Al abrir la ficha se cambia de proveedor con el
  selector «Proveedor».
- **Ficha**: fondo y portada, sinopsis, géneros y estudio; Favorito, Quiero ver y Visto; «Añadir a
  lista»; episodios con miniatura si AniList la tiene, y descarga de un episodio o de la serie.
- **Reproductor**: HLS y archivos progresivos con selector de servidor; si una fuente falla o tarda
  más de 12 s se prueba sola la siguiente; pantalla completa con F11/Esc, barra superior que se
  oculta al reproducir, salto automático de tramos atascados y guardado del avance cada 5 s y al
  salir. Botón para **saltar opening, ending o resumen** (también con la tecla S), con salto
  automático opcional, margen configurable y aviso de AniSkip; al terminar un episodio, tarjeta con
  **cuenta atrás de 8 s para pasar al siguiente** (con «Reproducir ahora» y «Cancelar», y la opción
  de desactivar el paso automático). Ambas preferencias se ajustan en Ajustes → Reproductor.
- **Historial**: todo lo reproducido, paginado, con quitar del historial y retomar donde ibas.
- **Descargas**: progreso, pausar, reanudar, reproducir lo descargado, convertir a MP4, quitar,
  limpiar completadas, abrir o cambiar la carpeta de descargas y ver el espacio libre.
- **Mis listas**: listas personalizadas con el nombre que quieras; crear, renombrar, eliminar y
  añadir o quitar títulos desde la ficha.
- **Perfil**: favoritos, Quiero ver, vistos y últimas reproducciones, todo leído del servidor.
- **Ajustes**: tema, idioma, proveedores activos (interruptor por proveedor) y orden automático o
  manual (Subir/Bajar).

**Cliente Qt de Linux** (`nativo/`): Inicio con Continuar viendo, Recomendado, Novedades,
Tendencias, Favoritos y Quiero ver; Buscar; Ficha; Reproductor con selector de fuentes y calidades,
subtítulos externos, saltos de opening/ending y bajo consumo con VAAPI; Descargas; Ajustes; bandeja
del sistema, instancia única y enlaces `rona://`. También se compila y empaqueta como portable ZIP
para Windows. El detalle está en [`nativo/README.md`](nativo/README.md).

## Servidor y API (`packages/server`)

El servidor es el mismo para todos los clientes: **Bun + TypeScript + Hono + SQLite** con los
proveedores como plugins. Entre otras cosas:

- **Descubrimiento AniList** con caché de un día para lo que sale en Inicio: `GET /api/discover/top100`
  (100 obras por puntuación), `GET /api/discover/trending` (30 en tendencia) y
  `GET /api/discover/movies` (películas del año por popularidad), además del top y las novedades que
  ya existían. Las parrillas de emisión caducan cada 30 minutos.
- **Listas personalizadas**: `GET/POST /api/lists`, `PATCH/DELETE /api/lists/:id` y
  `POST/DELETE /api/lists/:id/items`. Exportar e importar el perfil (`/api/profile/export` e
  `/api/profile/import`, versión 2) incluye las listas; los archivos de la versión 1 se siguen
  leyendo.
- **Progreso compartido**: `POST /api/watch`, `PATCH /api/watch/:id`, `GET /api/watch/recent` e
  `GET /api/watch/history`.
- **Miniaturas de episodios**: las que AniList publica para cada episodio (`streamingEpisodes`), con
  caché semanal y servidas sólo desde AniList y su CDN; si una obra no las tiene, la tarjeta muestra
  el número del episodio.
- **Proxy de medios**: `?nativo=1` para el reproductor FFmpeg de Qt y `?mf=1` para Media Foundation
  (extensiones y `Content-Type` reales, fMP4 sin reempaquetar y TS limpio; además quita de la lista
  los segmentos que son sólo un PNG de relleno o una página de error, que antes atascaban el vídeo).
- **Resistencia**: la caché no tumba la respuesta si falla el guardado (`readThrough`) y `openDb`
  comprueba que la base escribe de verdad y reintenta si SQLite la abre un instante en sólo lectura.

## Arranque rápido

### Windows (cliente WinUI 3)

Requisitos: Windows 10 1809 o superior, SDK de .NET 10 y Bun. Desde la raíz:

```powershell
bun install
bun run nativo-win:build   # compila en Debug (x64)
bun run nativo-win         # compila y abre la ventana
bun run nativo-win:empaquetar:windows   # portable ZIP + autoextraible .exe en dist/
```

### Windows (portable Qt)

Hacen falta Visual Studio con C++ (MSVC x64), Qt 6.8+ para MSVC 2022 x64 con Multimedia y Bun. El
script busca Qt en `QT_ROOT_DIR`, `QTDIR` o `C:\Qt\6.8.3\msvc2022_64`:

```powershell
bun install
bun run nativo:windows               # compila y abre la ventana
bun run nativo:test:windows          # ejecuta las 9 suites nativas
bun run nativo:empaquetar:windows    # genera el portable ZIP en dist/
```

### Linux (cliente Qt)

En Arch/CachyOS:

```bash
sudo pacman -S qt6-declarative qt6-multimedia qt6-svg cmake gcc bun
bun install
bun run nativo          # compila nativo/ y abre la ventana
```

### Comandos útiles

| Comando | Qué hace |
|---|---|
| `bun run nativo:build` / `bun run nativo` | Compila y abre el cliente Qt en Linux. |
| `bun run nativo:test` | Compila y ejecuta las pruebas nativas en Linux contra el servidor real. |
| `bun run nativo-win:build` / `bun run nativo-win` | Compila y abre el cliente WinUI 3 en Debug. |
| `bun run nativo-win:empaquetar:windows` | Genera `dist/rona-<versión>-winui-windows-x64.zip` y `dist/rona-<versión>-winui-windows-x64-autoextraible.exe` (WinUI 3 autocontenido, servidor e icono dentro) con su SHA-256. El autoextraible se descomprime solo en `%LOCALAPPDATA%\Programs\RoNa\<versión>`, ofrece colocar un acceso directo en el escritorio y abre RoNa; ese acceso directo apunta al lanzador estable `Iniciar RoNa.exe` y sigue funcionando tras actualizar. |
| `bun run nativo:build:windows` / `bun run nativo:windows` | Compila (MSVC) y abre el cliente Qt en Windows. |
| `bun run nativo:test:windows` | Compila y ejecuta las pruebas nativas del cliente Qt en Windows. |
| `bun run nativo:empaquetar:windows` | Genera `dist/rona-<versión>-windows-x64.zip` y su SHA-256. |
| `bun run start` | Arranca sólo el servidor local sin abrir ninguna ventana. |
| `bun run typecheck` | Comprueba tipos de TypeScript. |
| `bun run lint` | Biome sobre el código TypeScript. |
| `bun test` | Pruebas del servidor, paquetes y scripts. |

Al abrir, cada cliente lanza su servidor local, lee la línea `RONA_BOOT` y canjea el enlace de
arranque por la cookie de sesión. No hace falta abrir un navegador.

## Qué hay en el repositorio

```
nativo/            cliente Qt 6 (C++ + QML) para Linux y portable Windows, con sus pruebas
nativo-win/        cliente WinUI 3 en C#/.NET 10 para Windows
packages/          motor y servidor Bun/TypeScript
  server/          API HTTP, proxy de medios, reescritura HLS, descubrimiento AniList
  core/            modelos, esquemas y contratos
  catalog-store/   SQLite, migraciones, listas y caché
  cli/             arranque local del servidor
  media-proxy/     proxy de bytes, tickets y HLS
  provider-sdk/    contrato de proveedores
  providers-fixture/ proveedor de prueba con datos inventados
  recsys/          recomendaciones
packaging/         empaquetado Linux/Windows e iconos
scripts/           utilidades de versión, workspaces y ganchos
docs/              plan sin WebView, Docker, proveedores; historial/ archiva la etapa web/Tauri
```

## Estado

- **Linux (Qt)**: funciona y se empaqueta como AppImage; el CI `nativo-linux` compila y pasa las
  pruebas. Pendientes: actualizador nativo, instalador firmado y las funciones que por ahora sólo
  están en Windows (listas personalizadas, Historial y Perfil como pantallas propias).
- **Windows (WinUI 3)**: es el cliente propio de Windows y cubre Inicio, Buscar, Ficha,
  Reproductor, Historial, Descargas, Mis listas, Perfil y Ajustes. Se publica en `release.yml` como
  ZIP portable y como autoextraible `.exe` de un solo archivo. **Ajustes → Actualizaciones** consulta
  la última release en GitHub, descarga el autoextraible oficial, comprueba su SHA-256 contra
  `SHA256SUMS-winui-windows.txt` y reinicia RoNa para instalarla con un solo botón. Al arrancar la
  versión nueva extraída por el autoextraible se borran las carpetas de versiones anteriores, los
  restos `.parcial` de más de un día y los autoextraibles viejos; nunca se tocan datos, listas ni
  descargas. En el primer arranque del autoextraible, una ventana con el icono oficial permite
  **colocar un icono en el escritorio** o abrir RoNa directamente; el acceso directo apunta al
  lanzador estable `Iniciar RoNa.exe` y sigue funcionando después de cada actualización.
  Pendientes: bandeja del sistema, subtítulos externos, selector de servidor remoto,
  pruebas automáticas del cliente, MSIX/instalador y firma. En equipos con Smart App Control, un
  ejecutable recién compilado y sin firmar puede bloquearse (también el que descarga el
  actualizador); la firma es lo que lo evita.
- **Windows (Qt portable)**: compila con MSVC, pasa sus pruebas y se empaqueta como ZIP sin
  WebView2. Pendientes: instalador MSI/NSIS, firma, registro de `rona://`, actualizador y prueba en
  una VM limpia.
- **macOS, Android y TV**: pendientes. El plan y las fases están en
  [`docs/plan-sin-webview.md`](docs/plan-sin-webview.md).
