# Seguridad de RoNa

RoNa ejecuta **plugins de terceros** y habla con **sitios que no controla**. Este documento dice
qué se mitiga, qué no, y por qué, para la rama `feat/sin-webview`: cliente de escritorio nativo Qt 6
en `nativo/` y servidor Bun/TypeScript en `packages/`.

El modelo de amenaza de la etapa web/Tauri anterior se conserva en
[`docs/historial/SECURITY-etapa-web.md`](docs/historial/SECURITY-etapa-web.md). Las referencias
`S*` de aquel documento remiten a [`docs/historial/seguridad-mejoras.md`](docs/historial/seguridad-mejoras.md).

## Cómo reportar una vulnerabilidad

**No abras un issue público.** Usa los **avisos privados de seguridad de GitHub**:
<https://github.com/zxuru/rona/security/advisories/new>. Incluye la versión, el sistema, los
pasos para reproducirlo y qué esperabas que pasara; si el fallo está en un plugin y no en este
repositorio, dilo, porque el contrato y el cargador viven aquí pero el plugin no.

La revisión es privada hasta que haya un arreglo publicado. Este documento y el aviso dirán qué
queda mitigado y qué se declara como riesgo residual, con el mismo listón que el resto del
repositorio: lo que no se mide no se da por hecho.

## Modelo de amenaza

| Amenaza | Mitigación | Dónde |
|---|---|---|
| Un sitio cualquiera abre el servidor local o llama a su API | Servidor atado a `127.0.0.1`; cookie `HttpOnly; SameSite=Strict` obtenida canjeando un token de arranque de un solo uso; guard de `Host` y guard de `Origin` en métodos mutantes | `packages/server/src/auth.ts`, `bootstrap.ts`, `middleware/` |
| Un sitio cualquiera usa el servidor desde otro nombre | El guard de `Host` se aplica a **todas** las rutas y en modo local sólo admite `127.0.0.1:PUERTO` (`localhost` no) | `middleware/host-guard.ts` |
| Un cuerpo de petición agota la memoria | Tope de 256 KiB por petición antes de que ningún manejador lo lea | `packages/server/src/index.ts` |
| Un plugin hace peticiones a la red local | Lista blanca de destinos: sólo `http`/`https`, sin loopback, sin redes privadas, sin metadata de nube, sin IPv4 embebida en IPv6 y sólo unicast global; revalidada en cada salto de redirección | `packages/media-proxy/src/destination-guard.ts` |
| Un DNS hostil cambia la respuesta entre la comprobación y la conexión | El nombre se resuelve **una vez**, se juzgan todas sus direcciones y la conexión va a una validada, con el nombre en el SNI y el certificado validado contra él | `pinned-fetch.ts`, `plugin-fetch.ts` |
| Un plugin lee o escribe fuera de su sitio | El plugin sólo devuelve datos; nunca recibe rutas ni la base | `docs/specs/SPEC-provider-core.md` |
| Una cookie del upstream contamina `127.0.0.1` | `Set-Cookie` se elimina siempre; sólo pasa una lista blanca de cabeceras | `media-proxy` |
| Un dato de proveedor se ejecuta como código en la interfaz | El cliente nativo no tiene WebView ni intérprete de HTML: títulos y sinopsis se pintan como texto en QML; las portadas pasan por `/api/cover` con lista blanca de tipos ráster; los subtítulos se analizan y se pintan como texto plano | `nativo/src/`, `packages/server/src/routes/cover.ts` |
| Una URL de `stream/resolve` lleva al reproductor a un sitio ajeno | El cliente sólo acepta fuentes y pistas que apunten a `/stream/` y `/api/subtitles/` del servidor local; el vídeo y los subtítulos se piden con la cookie al proxy | `nativo/src/api.cpp` |
| Una URL de vídeo se filtra al cliente | Tickets opacos en memoria: el cliente nunca ve la dirección del upstream | `SPEC-media-proxy.md` |
| Una petición sin cookie lee el vídeo | Sólo bajo `/stream/:ticket`, con ticket vivo: 192 bits de CSPRNG, 600 s y tope de 500; no abre `/api/*` ni otra ruta | `media-proxy` |
| Un upstream entrega una lista HLS con segmentos ejecutables o miles de segmentos | Los segmentos se guardan sólo con extensión de medios (lista blanca; lo demás, `.ts`); tope de 5000 segmentos, 100 inicializadores y 8 GiB por descarga, con comprobación de espacio antes de cada segmento y durante la bajada | `packages/media-proxy/src/download/` |
| Un upstream entrega una respuesta enorme o sin fin y agota la memoria | Listas HLS, inicializadores fMP4, subtítulos, segmentos que se inspeccionan o reempaquetan, AniList, AniSkip, GitHub y la sala remota se leen por trozos con tope y se cancela el resto; nunca `text()` ni `arrayBuffer()` enteros sobre el upstream | `packages/media-proxy/src/capped.ts`, `packages/server/src/routes/stream.ts` |
| Una redirección del CDN se lleva la cookie o el token del proveedor a otro dominio | Al cambiar de origen se quitan `Cookie`, `Authorization` y `Proxy-Authorization` antes del siguiente salto | `destination-guard.ts` |
| Una etiqueta HLS con `URI` desconocida o un enlace de AniList impostor saltan el proxy o la validación | Las etiquetas con `URI` que no se reescriben se descartan; `siteUrl` sólo acepta `anilist.co` o un subdominio suyo con punto | `hls.ts`, `anilist/entries.ts` |
| Un valor de cabecera inyecta argumentos en `mpv` | Nombre validado, valor sin caracteres de control, argumentos en array y `--no-config` | `media-proxy` |
| Un alta de proveedor pisa un archivo que ya existe | La escritura lleva `flag: 'wx'`; decide el sistema de archivos, no una comprobación previa | `packages/server/src/routes/register-provider.ts` |
| Un repositorio enorme llena el disco o escribe fuera de su carpeta | Rutas confinadas segmento a segmento; 400 archivos, 512 KiB por archivo y 8 MiB en total; descarga a temporal y movimiento al final | `packages/server/src/github.ts`, `repo-store.ts` |
| Una dirección de repositorio lleva al servidor a la red local o a un host ajeno | Lista blanca de **hosts de GitHub** comprobada en cada salto | `github.ts` |
| La consulta a AniList lleva al servidor a otro sitio o satura a un tercero | Lista blanca de hosts de AniList en cada salto y presupuesto de una petición cada dos segundos con `Retry-After` obedecido; las imágenes se piden por referencia | `anilist/` |
| La consulta a AniSkip sale sin que el usuario lo sepa o lleva datos de más | Es un tercero (`api.aniskip.com`); sólo se pide si el ajuste está encendido, con identificador de AniList, temporada y episodio, y se cachea con TTL | `aniskip/` |
| El cliente nativo deja el servidor huérfano al morir | En Linux el hijo recibe `PR_SET_PDEATHSIG(SIGTERM)`; al cerrar la ventana se pide el cierre ordenado por `shutdown` en la entrada estándar | `nativo/src/servidor.cpp` |
| Un proceso de otro usuario habla con el socket de instancia única | Socket local por usuario y configuración en `$XDG_RUNTIME_DIR`, con `QLocalServer::UserAccessOption` | `nativo/src/instancia.cpp` |
| Un enlace `rona://` ejecuta algo que no es navegar | El manejador sólo interpreta búsqueda o ficha y las resuelve contra la API local; no ejecuta comandos ni abre orígenes externos | `nativo/src/argumentos.cpp` |
| Un cliente autenticado usa el servidor para lanzar un reproductor | En modo restringido no se registran `/api/play/mpv*` y Ajustes informa `mpv.available: false` | `SPEC-cli-launcher.md` |
| Un cliente autenticado añade o activa plugins en un servidor | `RONA_LOCKED=1` no registra `POST /api/providers` ni las mutaciones de repositorios | `packages/server/src/app.ts` |
| `RONA_ALLOW_LOOPBACK` se queda puesta en un servidor | El arranque se niega si el host no es loopback | `packages/cli/src/server-env.ts` |
| Un log guarda una credencial o una URL de vídeo | Claves sensibles redactadas, `ticket` incluido; la línea `RONA_BOOT` no se escribe en disco | `packages/core`, `packages/cli` |
| Un cliente remoto entra sin credencial en modo servidor | `RONA_TOKEN` fijo, cookie `HttpOnly; SameSite=Strict` —y `Secure` con origen https—, comparación en tiempo constante; fuera de loopback sin token el arranque se niega | `server-env.ts`, `auth.ts` |
| El token de servidor acaba en una URL, un `Referer` o un log | No viaja en la URL: se pide una vez en `/login` (formulario HTML mínimo para el modo servidor) y se guarda en la cookie | `auth.ts` |
| La salud pública cuenta algo | `/healthz` devuelve sólo `{"status":"ok"}`: ni versión, ni rutas, ni proveedores | `app.ts` |
| Un `Origin` ajeno muta datos en modo servidor | Guard de `Origin` por origen público exacto o mismo `Host`; en local sólo `http://127.0.0.1:PUERTO` | `middleware/origin-guard.ts` |
| Un invitado de watch party lee la biblioteca del anfitrión | La sala tiene su propio guard: el anfitrión usa su cookie y el invitado un token de sala de 256 bits; un token de sala no abre `/api/*` | `docs/specs/SPEC-watch-party.md` |
| El servidor del invitado conecta con una dirección hostil | Origen HTTP sin credenciales ni ruta, rutas fijas de la sala, sin redirecciones, plazo de 5 s y respuestas JSON acotadas | `packages/server/src/party/remote.ts` |
| Un invitado inunda la sala o prueba códigos por fuerza bruta | Código de 80 bits, 20 intentos/min por instancia, 8 participantes, 10 mensajes/s por participante, 4 KiB por mensaje y caducidad | `party/` |
| El emisor de cast o sus tickets abren de más | El ticket de emisión es independiente, de 192 bits, 4 h, 16 por instancia, revocable y sólo abre `/stream/*`; requiere `RONA_CAST=1`, host no loopback y `RONA_TOKEN` | `packages/server/src/routes/cast.ts` |
| Activar un archivo ejecuta otro que el usuario no marcó | **No se mitiga, se declara.** Ver el riesgo residual 6 | `provider-sdk` |
| El filtro de adultos no es verificación de edad | **No lo es y la interfaz lo dice.** Sólo alcanza lo que las fuentes publican y la ventana que el servidor consulta; con el ajuste apagado no se pide, guarda ni sirve nada marcado | `adultos.ts`, `SPEC-provider-core.md` |

## Riesgo residual, en texto claro

1. **Un plugin se ejecuta sin sandbox, con los permisos del usuario.** No hay aislamiento: el proceso
   que carga el plugin es el mismo que sirve la aplicación. Un plugin hostil puede leer lo que el
   usuario pueda leer. Por eso sólo se cargan plugins que el usuario copia a mano en su directorio de
   configuración. El aviso en la interfaz nativa está pendiente; hoy vive en el README y aquí.
2. **DNS rebinding: cerrado en las rutas que salen a la red, con un límite.** La resolución se fija
   una vez y se conecta a una dirección validada. Lo que el código no puede impedir es que un plugin
   llame al `fetch` global y se salte la lista blanca: el motor inyecta la capacidad en cada llamada
   y el repositorio de plugins tiene una prueba estática que lo impide.
3. **Los sitios de terceros pueden cambiar.** Un proveedor puede servir otra cosa o dejar de
   servir: la aplicación lo dice con un error claro, no lo esconde.
4. **No hay limitador de tasa global.** La aplicación local es de un solo usuario y un contador en
   memoria no protege de nada que el guard de `Host` y la cookie no cierren antes. La sala de watch
   party sí tiene topes porque abre una credencial a la LAN.
5. **La excepción de loopback del proxy, si alguien la pone.** `RONA_ALLOW_LOOPBACK=1` abre
   loopback y redes privadas en la lista blanca de destinos. Existe para pruebas, se anuncia en el
   registro al arrancar y **desactiva la mitigación de SSRF** mientras esté puesta. La metadata de
   nube se sigue rechazando.
6. **Activar un proveedor de un repositorio es confiar en el repositorio entero.** La aplicación
   ejecuta el archivo que el usuario marca y éste puede importar cualquier otro del repositorio. La
   descarga y el escaneo no ejecutan nada y la selección se limita a los archivos reconocidos, pero
   eso acota la puerta de entrada, no lo que hay detrás: no hay sandbox.
7. **El filtro de contenido para adultos no es una verificación de edad.** Decide qué se pide a
   AniList, qué se guarda y qué se sirve; no comprueba quién mira, no alcanza lo que ninguna fuente
   publica y no verifica la búsqueda. Con el ajuste apagado no pide, no guarda y no sirve nada
   marcado; de lo marcado conserva un booleano por referencia, nunca la portada ni la sinopsis.
8. **Un token, un usuario.** El modo servidor no tiene cuentas: todos los clientes que conozcan el
   token comparten historial, favoritos, plan y ajustes. Revocar a una persona es cambiar el token a
   todas. Es una instalación doméstica, no un servicio multiusuario.
9. **La salud es pública a propósito.** `/healthz` no pide token porque un contenedor tiene que poder
   comprobarse a sí mismo, y devuelve sólo que el proceso responde.
10. **Sin `RONA_PUBLIC_ORIGIN`, el guard de `Host` acepta cualquier nombre.** En una LAN no se puede
    saber con qué nombre llegarán los clientes; la credencial que protege los datos es la cookie,
    no el nombre. Fijar el origen público cierra esa puerta a los otros nombres.
11. **El token vive en el entorno del contenedor.** `docker inspect` lo enseña a quien pueda hablar
    con el demonio y un `docker run -e` lo deja en el historial del shell. Usa un `.env` con
    permisos o el secreto del orquestador; no hay `RONA_TOKEN_FILE`.
12. **HTTP en la LAN no cifra el token ni la cookie.** El formulario de `/login` manda el token en el
    cuerpo y sin TLS lo ve cualquiera en el camino. Para servir fuera de la máquina, pon un reverse
    proxy con HTTPS y define `RONA_PUBLIC_ORIGIN=https://…`: además marca la cookie `Secure`.
13. **SQLite es un solo escritor.** Una réplica por volumen. Dos contenedores sobre el mismo `/data`
    acaban en `SQLITE_BUSY`.
14. **El contenedor no es un sandbox para los plugins.** Acota el sistema de archivos a lo que el
    contenedor ve, pero el plugin sigue en el mismo proceso que el servidor. `RONA_LOCKED=1` no
    cambia eso.
15. **El modo restringido no aísla lo que ya está cargado.** Quita las superficies para añadir,
    activar o descargar plugins y para lanzar `mpv`; los plugins que ya estaban en el directorio se
    siguen ejecutando con los mismos permisos.
16. **El cliente nativo todavía no tiene una auditoría de seguridad propia cerrada.** El modelo de
    arriba describe el servidor y las garantías que el cliente usa (cookie en memoria, mismos
    guards, proxy para portadas, subtítulos y vídeo). Queda por revisar y medir con la misma
    profundidad el manejo de argumentos, enlaces `rona://`, socket de instancia única y el
    empaquetado. Windows y Android están pendientes: el seguro de muerte del servidor hijo con
    `PR_SET_PDEATHSIG` se probó sólo en Linux y el Job Object de Windows no está implementado.
17. **No hay actualizador automático ni firma de código en esta rama.** El flujo `release.yml`
    publica el AppImage de Linux (sin firmar) con su `SHA256SUMS.txt` y la imagen Docker del
    servidor; el SHA-256 permite comprobar la descarga, pero no hay firma criptográfica ni
    actualización dentro de la aplicación. El AppImage con Qt 6.8.3 se probó en CachyOS con Wayland
    y en arranque offscreen; no se ha probado en otra distribución ni en una máquina sin Qt. No
    instales una copia que no provenga de la release oficial o de una construcción que controles.
18. **Descargas: el guard SSRF del motor no tiene la excepción de loopback.** Una descarga cuyo
    upstream esté en loopback acaba en `failed` con «destino no permitido: loopback»; por eso la
    bajada completa y la pausa a mitad de transferencia no se han verificado en local con el
    servidor de prueba. La pantalla de Descargas y sus acciones sí están probadas contra la API real.
19. **Watch party, cast, presencia de Discord y `mpv` siguen en el servidor, pero el cliente nativo
    aún no los maneja.** Sus rutas conservan los guards y tickets descritos arriba; no hay pantalla
    nativa que los invoque. Las guías de la etapa web están en
    [`docs/historial/watch-party.md`](docs/historial/watch-party.md) y
    [`docs/historial/cast.md`](docs/historial/cast.md); el contrato de la sala, en
    [`docs/specs/SPEC-watch-party.md`](docs/specs/SPEC-watch-party.md).
20. **El formulario `/login` del modo servidor sigue existiendo.** Es una página HTML mínima sin
    JavaScript para canjear `RONA_TOKEN` por la cookie cuando el despliegue no tiene delante un
    proxy que lo haga. No es una interfaz de la aplicación: en modo local no se registra y el
    cliente nativo canjea su enlace de arranque directamente.

## Modo servidor

El despliegue en contenedor no relaja el modelo de amenaza: lo cambia de sitio. Las decisiones que
lo sostienen son cuatro:

- **Sin token no hay servidor.** `RONA_HOST` fuera de loopback —o un `RONA_PUBLIC_ORIGIN` que no sea
  loopback— exige `RONA_TOKEN`. El arranque se niega con un mensaje que dice qué falta, y un token
  de menos de 16 caracteres tampoco pasa.
- **La cookie es la puerta.** La API, `/SECURITY.md` si se sirve y el ticket de `/stream/:ticket`
  siguen las mismas reglas que antes; el servidor ya no sirve la interfaz ni estáticos. `/healthz`
  y `/login` son las dos únicas rutas públicas, y el ticket sigue siendo la credencial de `mpv` y
  de la TV.
- **El `Origin` se comprueba contra el host real.** En local sigue siendo sólo
  `http://127.0.0.1:PUERTO`; en un servidor, el origen público declarado o el mismo `Host` de la
  petición. Un `Origin` ausente o `null` en un método que muta se rechaza.
- **`RONA_LOCKED=1` es para quien decide los plugins en el servidor.** Desaparecen el alta de
  proveedores, la descarga y selección de repositorios y las rutas de `mpv`; los plugins ya montados
  se cargan. No es un sandbox y no sustituye a revisar lo que se instala.

La guía de despliegue está en [docs/docker.md](docs/docker.md).

## Qué no hace esta aplicación

- No descarga torrents ni usa protocolos de pares.
- No aloja, replica ni redistribuye contenido.
- No incluye scrapers de sitios: sólo un contrato de plugin y un plugin de prueba con datos inventados.
