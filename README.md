# RoNa — rama sin WebView

Cliente de escritorio **nativo** para RoNa sobre el mismo servidor y la misma base de datos.

- **Interfaz**: Qt 6 Quick/QML en [`nativo/`](nativo/README.md). Sin Tauri, sin WebView, sin WebKit.
- **Vídeo**: Qt Multimedia con backend FFmpeg (HLS y archivos progresivos).
- **Motor**: Bun + TypeScript + Hono + SQLite en `packages/` (se conserva tal cual).
- **Origen**: esta rama (`feat/sin-webview`) sale de `main`; el cliente React/Tauri anterior queda
  allí como referencia hasta completar la paridad. La documentación de aquella etapa está archivada
  en [`docs/historial/`](docs/historial/README.md).

El plan completo, los cambios ya hechos y las fases pendientes para Windows y Android están en
[`docs/plan-sin-webview.md`](docs/plan-sin-webview.md).

## Arranque rápido

Requisitos en Linux (Arch/CachyOS):

```bash
sudo pacman -S qt6-declarative qt6-multimedia cmake gcc bun
bun install
bun run nativo          # compila nativo/ y abre la ventana
```

En Windows 10/11 x64 hacen falta Visual Studio con C++ (MSVC x64), Qt 6.8+ para MSVC 2022 x64
con Multimedia y Bun. El script busca Qt en `QT_ROOT_DIR`, `QTDIR` o `C:\Qt\6.8.3\msvc2022_64`:

```powershell
bun install
bun run nativo:windows               # compila y abre la ventana
bun run nativo:test:windows          # compila y ejecuta las 9 suites nativas
bun run nativo:empaquetar:windows    # genera el portable ZIP en dist/
```

Otros comandos:

| Comando | Qué hace |
|---|---|
| `bun run nativo:build` | Configura y compila `nativo/build/rona-nativa` (Linux). |
| `bun run nativo:test` | Compila y ejecuta las pruebas nativas en Linux contra el servidor real. |
| `bun run nativo:build:windows` | Configura con MSVC y compila `nativo/build/rona-nativa.exe`. |
| `bun run nativo:test:windows` | Compila y ejecuta las pruebas nativas en Windows. |
| `bun run nativo:empaquetar:windows` | Genera `dist/rona-<versión>-windows-x64.zip` y su SHA-256. |
| `bun run start` | Arranca sólo el servidor local sin abrir nada. |
| `bun run typecheck` | Comprueba tipos de TypeScript. |
| `bun run lint` | Biome sobre el código TypeScript. |
| `bun test` | Pruebas del servidor, paquetes y scripts. |

Al abrir, la ventana nativa lanza el servidor local, lee la línea `RONA_BOOT` y canjea el enlace de
arranque por la cookie de sesión. No hace falta abrir un navegador.

## Qué hay en el repositorio

```
nativo/            cliente de escritorio Qt 6 (C++ + QML) y sus pruebas
packages/          motor y servidor Bun/TypeScript
  server/          API HTTP, proxy de medios y reescritura HLS
  core/            modelos, esquemas y contratos
  catalog-store/   SQLite y migraciones
  cli/             arranque local del servidor
  media-proxy/     proxy de bytes, tickets y HLS
  provider-sdk/    contrato de proveedores
  providers-fixture/ proveedor de prueba con datos inventados
  recsys/          recomendaciones
scripts/           utilidades de versión, workspaces y ganchos
docs/              plan sin WebView, contratos vivos; historial/ archiva la etapa web/Tauri
```

## Estado

Funciona en Linux y Windows: Inicio, Buscar, Ficha, Reproductor, Descargas y Ajustes. En Windows
el cliente Qt se compila con MSVC, pasa sus pruebas y se empaqueta como portable ZIP sin WebView2.
Quedan pendientes el instalador y la firma de Windows, Android/TV y lo listado en el plan. Las
pruebas del servidor pasan (`bun test`) y las nativas también (`bun run nativo:test` en Linux,
`bun run nativo:test:windows` en Windows).
