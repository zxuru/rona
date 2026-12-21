# AGENTS.md

Reglas de trabajo de este repositorio. Se aplican a cualquier agente que escriba código aquí.

## Cerrar cada cambio con un commit

**Todo cambio se commitea antes de pasar al siguiente.** Ningún paso se da por terminado con
archivos modificados fuera del índice: un árbol sucio al empezar el paso siguiente es trabajo que se
pierde o que se mezcla.

- Un commit por tarea, atómico, con el asunto en imperativo y el id del task: `feat(server): la
  ruta del feed (T50)`.
- Se commitea **con la lista de rutas**: `git commit -m "…" -- <rutas>`. El índice lo comparte todo
  el que trabaje en el repositorio a la vez, y un `git commit` sin rutas se lleva lo que otra sesión
  tuviera preparado. Pasó una vez y el mensaje lo tuvo que declarar.
- El commit incluye **sólo** los archivos de esa tarea. Si el árbol ya venía sucio, se commitea
  primero lo pendiente como su propio commit, y lo dice el mensaje.
- Antes de commitear: `bun run typecheck`, `bun run lint` y `bun test` en verde en los paquetes
  tocados; si se toca `nativo/`, también `bun run nativo:test` en Linux y
  `bun run nativo:test:windows` en Windows. Si algo está en rojo, se arregla o se declara en el
  mensaje del commit; no se calla.
- El autor es `RoNa <RoNa@localhost>` (configuración local del repositorio).

El detalle del listón, con sus ocho puntos, está en el **Definition of Done** de
`tasks/plan.md`; esta sección es la parte que se olvida cuando nadie la repite.

## Tablero de tareas local

Cada tarea deja su tarjeta en el tablero `tareas/Tablero.md`, un vault de Obsidian **local** (en
`.gitignore`). **Al empezar, la tarjeta va a *En desarrollo*; al terminar, a *Completado*; lo que
aparezca por el camino, a *Pendiente*.** Ninguna tarea se da por terminada sin su tarjeta en
*Completado*.

La skill `tablero-kanban` (`.agents/skills/tablero-kanban/SKILL.md`, la descubre DSH sola) fija el
formato de la tarjeta y de la nota de detalle. El tablero es un espejo para ver cómo va todo, no la
fuente de verdad —esa sigue siendo `tasks/`— y no se commitea nada de `tareas/`.

## Varios agentes a la vez

Un solo directorio es un solo índice y un solo `tasks/todo.md`. Dos agentes trabajando ahí se
llevan el *stage* del otro y se borran las líneas mutuamente. Cada agente trabaja en su worktree:

```
bun run scripts/agente.ts abrir T60            # worktree, rama tarea/T60 y reclamo
bun run scripts/agente.ts estado               # quién tiene qué
bun run scripts/agente.ts cerrar T60           # rebasa sobre main, integra y limpia
bun run scripts/agente.ts abandonar T60 --si   # destructivo: tira la rama sin integrarla
```

- El worktree vive en `.worktrees/T60`, dentro del repo y en `.gitignore`: el sandbox de escritura
  de un agente se limita al workspace, así que un directorio hermano no se puede crear. Anidado no
  estorba: `bun test` y biome respetan lo ignorado (medido con una sonda que no se ejecutó).
- Cada worktree necesita su `bun install`, su base de datos (`RONA_DATA_DIR=<worktree>/.data/`)
  y su puerto (`--port`, 9000 más el número del task). Sin eso, dos agentes comparten el SQLite y
  aparece un `SQLITE_BUSY` que no es un fallo del código.
- **La caché de bun, dentro del workspace y bajo un directorio ignorado.** En un worktree,
  `bun install` falla con `EROFS accessing temporary directory` si el temporal está fuera del
  workspace: se le da con `TMPDIR`, `BUN_TMPDIR` y `BUN_INSTALL_CACHE_DIR` apuntando a `.tmp/`. Y la
  caché **no** puede quedar en un directorio sin ignorar: los archivos de `node_modules` son enlaces
  duros a ella, así que `bun run lint:fix` la reescribe y rompe `node_modules` —dejó
  `typescript/lib/lib.es5.d.ts` sin puntos y coma y `tsc` empezó a fallar con «Global type
  'ThisType' must have 1 type parameter(s)»—. Con la caché en `.tmp/`, `biome check --write` sólo
  mira los archivos del repositorio.
- El reclamo es un ref: `update-ref` lo crea sólo si no existe, así que el segundo agente recibe
  error en vez de empezar un task ajeno. Lo libera `cerrar`, no el agente por su cuenta.
- **Con sandbox de escritura (Windows con DSH) hay tres cosas que no funcionan y tienen rodeo**, sin
  pedir aprobaciones: el `ssh` de Git se sustituye por el nativo de Windows, la captura de salida de
  un hijo va por archivos en `.tmp/` (ya lo hacen `scripts/agente.ts` y `scripts/git-hooks.ts`) y el
  `bun install` del worktree no termina, así que se trabaja en una rama de la raíz y se integra con
  `--no-ff`. Está en la skill `agente-worktree`, sección «Sandbox de escritura».
- **Un solo escritor por archivo compartido.** `tasks/todo.md` y `tasks/plan.md` los toca el
  integrador. El agente deja `tasks/done/T60.md` —el formato está en `tasks/done/README.md`— y el
  integrador lo pega.
- **Un solo editor por spec.** Mientras un task toca un `docs/specs/SPEC-*.md`, ese spec queda
  congelado. Las demás propuestas van a `docs/specs/proposals/` y las integra su dueño.
- Partición por paquete, no por task: dos agentes sobre `packages/server/src/routes/` chocan
  aunque estén aislados, y el merge lo revela tarde.
- En un worktree el índice es propio, así que commitear con `-- <rutas>` deja de ser una defensa y
  sigue siendo la regla: el árbol de integración sí es compartido.

### Los dos mecanismos que no dependen de que alguien lea esto

1. **La skill de proyecto, `.agents/skills/agente-worktree/SKILL.md`.** DSH la descubre sola en cada
   sesión de este repositorio y aparece en el catálogo de skills, así que el agente la ve antes de
   empezar. Cualquier herramienta que soporte skills lee la misma ruta.
2. **El gancho `pre-commit`, en `.githooks/pre-commit`.** No se lee: se ejecuta. Frena el commit
   directo en `main` y nombra el archivo compartido o el spec que se está tocando. El merge de
   `cerrar` pasa, porque lleva `MERGE_HEAD`. El integrador pasa con `RONA_INTEGRADOR=1`.
   Se instala una vez por clon con `bun run hooks:instalar`; sin eso el gancho existe y no corre.

## Windows, Android y TV

El plan vive en `docs/plan-sin-webview.md`. Cada plataforma tiene su cliente nativo optimizado para
su sistema (Linux con Qt 6 Quick/QML en `nativo/`; Windows con WinUI 3 en C# en `nativo-win/`,
además del portable Qt; Android y TV pendientes) y todas comparten el progreso de visualización a
través del servidor Bun. Nada se declara probado sin compilar y ejecutar en su plataforma.

- **Sin WebView en ninguna plataforma.** No se reintroducen Tauri, React, WebKitGTK, WebView2,
  Android WebView, `hls.js`, Vite ni Playwright como atajo.
- **Un solo núcleo, un solo contrato y un solo progreso.** La lógica de producto y el historial
  viven en `packages/*` y su base de datos; los clientes de cualquier plataforma consumen la misma
  API HTTP y no copian reglas de negocio, esquemas ni guardan un historial propio.
- **Android (pendiente).** App Kotlin + Jetpack Compose + Media3/ExoPlayer, sin WebView. La lógica
  que antes corría dentro del WebView (`packages/mobile-runtime`, ya retirado) tiene que vivir en
  Kotlin con SQLite nativo o en un núcleo Rust/JS embebido; no hay atajo WebView.
- **Windows (base hecha).** Cliente Qt compilado con MSVC 2022 y Qt 6.8.3, servidor `.exe` sin
  consola y atado a un Job Object, instancia única por named pipe, portable ZIP sin WebView2 y
  `nativo-windows` en CI. Pendiente: instalador MSI/NSIS firmado, registro de `rona://`,
  actualizador, publicación Windows en `release.yml` y prueba en una VM sin Qt ni Visual Studio.
  Los scripts y pasos están en `nativo/README.md`; no se vuelve a Tauri ni a WebView2.
- **Windows propio (WinUI 3).** `nativo-win/` es el cliente WinUI 3 en C#/.NET 10: arranca el
  servidor con Job Object, canjea la sesión, habla la API HTTP/SSE y tiene Inicio (Continuar viendo,
  Quiero ver, Mis listas, Novedades, Top 100 de AniList, Popular ahora y Películas más vistas),
  Buscar (una tarjeta por obra agrupando proveedores, desde la barra de título), Historial, Descargas,
  Mis listas, Perfil, Ficha con cambio de proveedor, marcas, listas, miniaturas y descargas,
  Reproductor (pantalla completa F11/Esc, cambio de fuente, salto de atascos y `?mf=1`) y Ajustes
  (tema, idioma, proveedores activos y orden manual). `openDb` comprueba que la base escribe de
  verdad y reintenta si SQLite la abrió en sólo lectura, y un fallo al guardar en caché ya no tumba
  la respuesta (`readThrough`). Se compila con `bun run nativo-win:build`; el detalle está en
  `nativo-win/README.md`. Pendiente bandeja, subtítulos externos, selector de servidor remoto,
  pruebas automáticas, empaquetado autocontenido/MSIX y firma. Linux no se toca al cambiar
  `nativo-win/`.
- **Cierre de fase.** Criterios medidos, pendientes declarados y commit atómico con sus rutas. Sin
  dispositivo o compilador de la plataforma, una función no se declara medida.

## Fuentes de verdad

| Qué | Dónde | Cuándo se toca |
|---|---|---|
| Decisiones y DoD | `tasks/plan.md` | Al abrir una fase o cambiar el listón |
| Tareas en curso | `tasks/todo.md`, `tasks/discovery.md` | Al cerrar un task (marcar y anotar la verificación) |
| Cierre desde un worktree | `tasks/done/T<id>.md` | Al terminar el task; lo integra el integrador |
| Plan y fases sin WebView | `docs/plan-sin-webview.md` | Al cerrar una fase o cambiar el alcance de plataformas |
| Arquitectura y producto | `AGENTS.md`, `DESIGN.md`, `PRODUCT.md`, `docs/specs/SPEC-web-ui.md` | Al cambiar el cliente o sus reglas |
| Propuesta de contrato | `docs/specs/proposals/SPEC-<módulo>.<task>.md` | Al proponer un cambio de spec sin ser su dueño |
| Contrato de cada módulo | `docs/specs/SPEC-*.md` | Al cambiar una interfaz pública: es evento de versión mayor y requiere aprobación |
| Comandos y arranque | `README.md` | Al añadir o renombrar un script de `package.json` |
| Riesgo residual | `SECURITY.md` | Al añadir una superficie que no se mitiga |

`README.md`, `nativo/README.md` y los scripts de `package.json` son un **caché** de la
configuración: si divergen, el comando manda. No hay hoy una prueba automática que vigile las citas
de la documentación.

## Verificación

Cada criterio de aceptación se marca **con la medición que lo sostiene**, no con un «hecho».

- Una prueba nueva se mide **mutando la implementación**: se rompe el comportamiento a propósito y
  la prueba tiene que fallar. Un test que pasa con el código roto no mide nada, y en este
  repositorio ya ha pasado cinco veces (el registro está en `docs/historial/v1-report.md`).
- Sin `any` implícito, sin `@ts-ignore`, sin `as` para silenciar, sin tests saltados.
- Los textos de `recsys` van en su propio i18n. En el cliente nativo los textos están todavía
  incrustados en QML: centralizarlos en un catálogo es trabajo pendiente si se añade i18n.
- Los comentarios explican **por qué**, no qué. En español, como el resto del repositorio.

## Cliente nativo: interfaz Qt

La interfaz de escritorio vive en `nativo/` (Qt 6 Quick/QML, C++20, Qt Multimedia y Qt Network).
No usa WebView, Tauri, React, Vite ni WebKit. El arranque, los requisitos, la estructura y lo que
falta están en `nativo/README.md` y `docs/plan-sin-webview.md`.

- Los tokens visuales (color, radio, tipografía) viven en `nativo/qml/tema.js`; una pantalla nueva
  los reutiliza en vez de escribir colores sueltos.
- Las pantallas están en `nativo/qml/paginas/` y los componentes en `nativo/qml/componentes/`.
- El cliente sólo consume la API del servidor local con la cookie de sesión; no lee la base de
  datos ni copia lógica de servidor.
- Al tocar `nativo/`, compilar y pasar `bun run nativo:test` antes de commitear.
