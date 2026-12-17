# Product

<!-- impeccable:product-schema 1 -->

## Platform

desktop

## Users

Una sola persona, en su equipo, con su propio historial. Hay un **Perfil** —favoritos, ya vistos e
historial— en el servidor, pero no cuentas ni perfiles de varias personas. Dos maneras de llegar,
que casi siempre son la misma persona en momentos distintos:

- **Quien viene de `ani-cli`.** Ya ve anime desde la terminal y quiere lo mismo con una ventana
  propia: un comando levanta el servidor y abre el cliente nativo.
- **Quien quiere ver sin cuentas ni telemetría.** Le importa que nada salga del equipo y que la
  aplicación no dependa de un navegador ni de su motor WebKit.

El despliegue en Docker, NAS o LAN **no es un público de primera clase**: existe para quien ya sabe
administrarlo y no arrastra decisiones de producto (sin sesiones, sin perfiles de varias personas,
sin «quién ve qué»). En esta rama el contenedor sólo sirve la API, no una interfaz.

Situación de uso: sentado en su máquina Linux, lanza `bun run nativo`, mira la ventana de RoNa,
busca o elige lo que Inicio ya le enseña, abre la ficha, pulsa un episodio y lo reproduce en la
ventana. Al volver al día siguiente, «Continuar viendo» está donde lo dejó.

## Product Purpose

Ver anime —y películas de anime— en una **ventana nativa de escritorio**, sobre un servidor local
que se lanza con ella y que recomienda a partir de lo que se busca y se ve, guardando todo en el
equipo. **No hay servidor central, ni cuentas, ni telemetría.** De lo que se reproduce no se guarda
el vídeo, sólo metadatos, historial, favoritos y ajustes; lo único que se escribe en disco es lo que
el usuario manda descargar.

Éxito, en los términos de esta rama:

1. `bun run nativo` compila `nativo/`, abre la ventana Qt y muestra contenido útil sin pedir nada.
2. Se busca un anime, se ve la ficha, se elige episodio y modo sub o dub, y se reproduce dentro de
   la ventana, con selector de fuentes y calidades, subtítulos y saltos de opening/ending.
3. Las recomendaciones se explican por sí mismas **en el motor**; la pantalla nativa que las
   muestra está pendiente.
4. La interfaz no usa WebView, Tauri, React ni WebKit en ninguna plataforma.
5. Al reabrir la aplicación, el progreso y el historial siguen ahí porque viven en SQLite.

## Positioning

Lo que un vecino no puede copiar sin mentir:

- **El núcleo no trae fuentes.** Este repositorio no incluye ni un scraper: publica el contrato de
  plugin (`packages/provider-sdk`), su cargador y un fixture con datos inventados. Los proveedores
  de sitios reales viven fuera, en `nn-anime-plugins`. Es lo que permite que el repositorio sea
  publicable y la separación es deliberada, no un pendiente.
- **Todo ocurre en el equipo.** En uso local el servidor escucha en `127.0.0.1` y exige token de
  arranque; no hay cuentas ni telemetría, y los datos viven en un SQLite del usuario.
- **La ventana es nativa.** Qt 6 Quick/QML dibuja la interfaz y Qt Multimedia reproduce el vídeo;
  no hay navegador incrustado ni página web.
- **Se comporta como `ani-cli` en el arranque.** Un comando levanta servidor y ventana. La
  diferencia con `ani-cli` es que hay interfaz gráfica, catálogo y motor propio.

## Operating Context

- **Cómo se usa.** `bun run nativo` desde el repositorio, con Qt 6.8 o posterior, CMake, compilador
  C++20, pkg-config y Bun. El cliente lanza el servidor local (`packages/cli/src/index.ts
  --no-open`), lee la línea `RONA_BOOT` y canjea el token por la cookie de sesión. También acepta
  `--url` o `RONA_NATIVA_URL` para conectarse a un servidor ya arrancado. `bun run start` levanta
  sólo el servidor. No hay instaladores empaquetados todavía; Windows y Android están pendientes.
- **Las fuentes se instalan a mano.** La aplicación no trae ningún proveedor de fábrica. Los
  plugins se colocan en el directorio de proveedores del usuario o se añaden desde un repositorio
  de GitHub; el alta y la edición desde el cliente nativo están pendientes. Marcar una casilla es
  el momento en que ese código se ejecuta.
- **Qué hay instalado, si hay algo.** `mpv` se detecta en el servidor y es opcional; lanzarlo desde
  una pantalla nativa está pendiente. La parrilla y los episodios recién emitidos salen de la API
  pública de AniList, la única fuente con fecha por episodio.
- **Dónde viven los datos.** Rutas XDG en Linux, que Ajustes muestra (datos, configuración, caché).
  En Windows el cliente de escritorio aún no está compilado; el servidor conserva sus rutas
  propias.
- **Cómo se trabaja el repositorio.** Una tarea por worktree y por rama; `AGENTS.md`, `tasks/` y
  `docs/plan-sin-webview.md` como fuentes de verdad. `typecheck`, `lint`, `bun test` y, si se toca
  `nativo/`, `bun run nativo:test` en verde antes de cerrar.

## Capabilities and Constraints

**Lo que hace hoy (rama `feat/sin-webview`, 0.15.2), en Linux:**

- **Inicio:** Continuar viendo, Novedades, Tendencias y Favoritos, en filas horizontales de piezas.
- **Buscar:** búsqueda incremental por SSE contra los proveedores activos, con resultados que se
  añaden según llegan.
- **Ficha:** portada real, sinopsis, géneros, estado y lista de episodios. Hoy carga sólo la
  primera página de episodios que devuelve el servidor; la paginación está pendiente.
- **Reproductor:** Qt Multimedia con backend FFmpeg; pausa, barra de avance y guardado del
  progreso cada 10 s. Selector de fuentes y calidades; si una fuente falla pasa a la siguiente y
  «Reintentar» vuelve a resolver. Subtítulos externos VTT y SRT pintados como texto sobre el vídeo;
  las pistas ASS no se ofrecen. Saltos de opening, ending y resumen si el servidor los conoce.
- **Ajustes:** proveedores activos, rutas de datos y botón para recargar la lista.
- **Servidor:** conserva la API completa (catálogo, búsqueda, recomendaciones, descargas, watch
  party, cast, mpv, proveedores) en Bun + Hono + SQLite.

**Pendiente en el cliente nativo** (detalle en `docs/plan-sin-webview.md`): recomendaciones en
pantalla, favoritos y «Quiero ver» desde la ficha, quitar del historial, paginación de episodios,
descargas, gestión de proveedores, ajustes de tema e idioma, banda sonora y bandeja, instancia
única, actualizador, compilación y empaquetado en Windows, y app Android con Jetpack Compose.

**Restricciones que no se negocian** (si una tarea las contradice, se replantea la tarea):

- **Local primero:** sin servidor central, sin cuentas, sin telemetría. En uso local el servidor
  escucha sólo en `127.0.0.1` y exige token de arranque; el contenedor es la excepción declarada y
  exige `RONA_TOKEN`.
- **Sin WebView, Tauri, React ni WebKit.** La interfaz de escritorio es Qt 6 Quick/QML en
  `nativo/`; Android será Kotlin + Jetpack Compose + Media3. No se reintroducen como atajo.
- **Sin scrapers, torrents, protocolos de pares ni alojamiento de contenido aquí.** El núcleo sólo
  define contratos y motores genéricos.
- **Los plugins se ejecutan sin sandbox**, con los permisos del usuario. El aviso va en la
  interfaz y en el README; simular aislamiento está prohibido.
- **Una conexión SQLite, escrituras serializadas**; una sola réplica por volumen. WAL y migraciones
  se prueban con archivo temporal, nunca en memoria.
- **Bun y TypeScript en el proyecto**, Hono, `bun:sqlite` y Zod en el servidor; Qt 6 Quick, Qt
  Multimedia y Qt Network en el cliente. Cualquier dependencia nueva pasa por revisión.
- **AniList se respeta:** lista blanca de hosts, una petición cada dos segundos, caché con TTL y
  `RONA_ANILIST_OFFLINE=1` para las pruebas.
- **Compatibilidad del contrato de plugin:** `capabilities.media` y `capabilities.families` están
  retirados desde T372; se aceptan, se ignoran y el loader avisa. Un plugin nuevo no los declara.
- **Idioma:** la interfaz nativa está sólo en español y sus textos viven hoy incrustados en QML;
  el inglés y un catálogo de textos están pendientes. Los identificadores y los comentarios de
  código van en inglés y en español respectivamente; los documentos y la interfaz, en español.

**Decisiones tomadas:** D1, la aplicación sirve sólo anime y películas de anime: TMDB se retira y no
hay clave de metadatos externa. D2, descarga en MP4 primero (copia directa para `file`, remux con
`ffmpeg` para HLS, segmentos locales si no hay `ffmpeg`), para que lo descargado se pueda abrir
fuera de RoNa. El motor de descargas sigue en el servidor; su interfaz nativa está pendiente.

**Sin decidir, y por eso no se implementa sin preguntar:** el lector de manga (fase 2A; el tipo
`manga` ya está en el modelo, el spec está escrito y **pendiente de aprobación humana**, y la
propuesta es CBZ para lo descargado) y el transporte remoto del watch party (fase 3; la
recomendación es WebRTC con señalización manual, por respetar «sin servidor central»). El **modo LAN
del watch party sí está hecho** en el servidor: se publicó en la 0.8.0, está **apagado por defecto**
(`RONA_PARTY=1` lo enciende) y no abre ninguna ruta sin esa variable.

## Brand Commitments

- **Nombre:** RoNa, `zxuru/rona`, paquetes `@rona/*`, binario nativo `rona-nativa`.
- **Voz:** español directo, sin superlativos ni lenguaje de marketing. Los documentos dicen lo que
  falla, lo que no se midió y lo que se retiró, con el motivo. Un cambio que se descarta se explica
  en vez de borrarse en silencio.
- **La promesa pública se dice en la interfaz, no sólo en el README:** todo local, sin cuentas, sin
  telemetría, y plugins sin sandbox. Hoy la tarjeta «Cliente nativo» de Ajustes sólo dice que no
  hay WebView; llevar a la interfaz nativa el aviso de local, sin cuentas ni telemetría y de
  plugins sin sandbox está pendiente.
- **Nada de cifras inventadas.** No hay clientes, ni testimonios, ni prensa, ni usuarios contados; no
  se fabrican. Las capturas que se publiquen salen de las pruebas y se declaran como tales.

## Evidence on Hand

- `nativo/README.md`: requisitos, comandos y lo que el cliente hace hoy, con sus límites.
- `docs/plan-sin-webview.md`: decisiones, cambios hechos y fases pendientes.
- `nativo/pruebas/`: prueba de integración contra el servidor Bun real, con proveedor de fixture,
  HLS y subtítulos locales.
- `packages/providers-fixture`: doce títulos inventados. No hay contenido, ni proveedores reales, ni
  datos de terceros en el repositorio.
- `README.md`, `SECURITY.md`, `docs/*.md`, `docs/specs/*` y `tasks/*`: comportamiento, riesgo
  residual, decisiones y verificación medida.
- `docs/historial/v1-report.md`: el informe de v1 con lo que se probó y los cinco fallos de medición que
  aparecieron por el camino.
- **Ausencias que no se rellenan:** no hay testimonios, clientes, métricas de uso, prensa, precios
  ni certificaciones. No hay todavía instaladores firmados ni capturas del cliente nativo en la
  documentación.

## Product Principles

1. **Lo local es el contrato, no una opción.** Nada sale del equipo sin que el usuario lo pida; una
   función que abre la red nace opt-in, avisada y con su modelo de amenaza.
2. **El núcleo no trae fuentes.** El contrato de plugin y el fixture sostienen el repositorio; las
   fuentes son de quien las escribe y las ejecuta.
3. **La recomendación se explica.** Toda sugerencia lleva su motivo; un motor que no puede decir por
   qué recomienda no se muestra. En el cliente nativo aún no hay pantalla que las muestre.
4. **Ningún estado se queda en blanco.** Vacío, cargando y fallo son parte del producto: si no hay
   fuente para esa mitad del catálogo, la pantalla lo dice.
5. **El riesgo residual se declara.** Lo que no se mitiga se documenta como tal, en `SECURITY.md` y
   en la interfaz; esconderlo sería cambiar el producto.
6. **Lo que no se midió no está hecho.** Cada criterio se marca con la medición que lo sostiene, y
   una prueba que pasa con el código roto no mide nada.

## Accessibility & Inclusion

Estado actual del cliente nativo, sin adornos:

- **Medido:** nada todavía. No hay prueba automática de contraste ni de recorrido por teclado en
  `nativo/`. Queda pendiente medir los pares de color y el foco.
- **Pendiente:** la navegación por teclado y los nombres accesibles. Los botones son `MouseArea`
  sobre `Rectangle`; el campo de búsqueda sí es un `TextField` de Qt con foco.
- **Tema:** sólo oscuro por ahora; el tema claro que tenía la interfaz web anterior no está
  portado.
- **Movimiento:** no hay animaciones ni transiciones declaradas en QML, así que no hay nada que
  apagar con «reducir movimiento».
- **Tamaños:** los botones pequeños miden 32 px y los normales 42 px; la barra lateral y las piezas
  tienen medidas fijas para ventana de escritorio. La adaptación a pantallas táctiles está
  pendiente con Android.
