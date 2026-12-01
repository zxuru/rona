/**
 * Catálogo español de la interfaz.
 *
 * Todo texto visible sale de aquí. Una cadena incrustada en un componente es un
 * error de revisión: impide añadir un idioma sin tocar el componente.
 */

import type { Messages } from '@rona/core/i18n'

export const messages: Messages = {
  'app.name': 'RoNa',
  // La promesa del producto en una línea, al pie de todas las pantallas.
  'app.footer':
    'Todo se queda en tu equipo: tu historial, tus ajustes y tus descargas. Sin cuentas ni telemetría.',
  'nav.skip': 'Saltar al contenido',

  'nav.home': 'Inicio',
  'nav.search': 'Buscar',
  'nav.profile': 'Perfil',
  'nav.library': 'Biblioteca',
  'nav.settings': 'Ajustes',
  // El nombre del grupo de navegación: hay dos —cabecera y barra del móvil— y
  // cada una necesita el suyo para que el lector de pantalla las distinga.
  'nav.primary': 'Navegación principal',

  /*
   * La biblioteca y su zona de descargas.
   *
   * «Biblioteca» y no «Descargas»: la pantalla enseña una colección —lo que ya
   * se puede ver— y la cola es una parte de ella. Los textos de la cola siguen
   * con el prefijo `downloads.*` porque son los del motor y el botón del
   * episodio; aquí sólo vive lo que es de la pantalla nueva.
   */
  'library.title': 'Biblioteca',
  'library.summaryEmpty': 'Lo que descargues se queda aquí, listo para ver sin conexión.',
  'library.unavailable':
    'Esta versión no guarda descargas en el dispositivo. La biblioteca de descargas llegará más adelante.',
  // Las tres cifras de la cabecera. El número va aparte y la etiqueta se esconde
  // en el móvil: el dibujo y la cifra bastan cuando no cabe la palabra.
  'library.stat.titles': 'títulos',
  'library.stat.episodes': 'episodios',
  'library.stat.size': 'en disco',
  'library.delete.title': '¿Eliminar la descarga?',
  'library.delete.body':
    'Se borrará «{episode}» del equipo. Para volver a verlo habrá que descargarlo otra vez.',
  'library.delete.confirm': 'Eliminar',
  'library.delete.cancel': 'Cancelar',
  'library.cleanup.title': '¿Borrar las descargas completadas?',
  'library.cleanup.body':
    'Se borrarán {count} archivos y se liberarán {size}. Las descargas a medias no se tocan.',
  'library.cleanup.confirm': 'Borrar completadas',
  'library.space.label': 'Espacio ocupado por las descargas',
  'library.downloads': 'Descargas',
  // La cola se abre y se cierra. El rótulo dice el gesto y no el estado: con
  // «Ver descargas» se entiende que ahora no se ven; «Ocultar» cuando sí.
  'library.downloads.show': 'Ver descargas',
  'library.downloads.hide': 'Ocultar descargas',
  'library.collection': 'Tu biblioteca',
  'library.activeCount': '{count} en curso',
  'library.titles': '{count} títulos',
  'library.seriesMeta': '{episodes} episodios · {size}',
  'library.progress': 'Llevas {done} de {total}',
  'library.progressUnknown': 'Llevas {done}',
  'library.remaining': 'faltan {left}',
  'library.progressLabel': 'Descarga de {episode}',
  'library.percent': '{percent} %',
  'library.speed': '{speed}/s',
  'library.eta': 'quedan {time}',
  'library.pauseEpisode': 'Pausar {episode}',
  'library.resumeEpisode': 'Reanudar {episode}',
  'library.removeEpisode': 'Borrar {episode}',
  'library.playEpisode': 'Ver {episode}',
  // El audio y las pistas se leen en la fila del episodio descargado, antes de
  // abrirlo: lo que se bajó no se puede cambiar sin volver a bajarlo entero.
  'library.episode.subtitles': 'Con subtítulos ({count})',
  'library.empty.title': 'Tu biblioteca está vacía.',
  'library.empty.body':
    'Descarga un episodio desde el reproductor y aparecerá aquí, listo para ver sin conexión.',
  'library.empty.action': 'Buscar algo que ver',
  'library.empty.pending': 'Cuando termine la descarga, el episodio aparecerá aquí.',
  'library.settings': 'Carpeta y espacio',
  'library.downloaded': 'Descargado',
  'library.playerTitle': 'Reproductor',
  'library.player.back': 'Biblioteca',
  'library.player.loading': 'Leyendo la descarga…',
  'library.player.invalid': 'Esa descarga no existe.',
  'library.player.notReady': 'La descarga todavía no está completa.',
  'library.player.error': 'No se pudo abrir la descarga: {message}',
  'library.player.offline': 'Se reproduce desde el archivo descargado; no hace falta el proveedor.',
  'library.player.segments':
    'Se guardó como segmentos, no como MP4: se ve aquí, pero fuera de la aplicación no hay un archivo que abrir.',
  'library.player.convert': 'Convertir a MP4',
  'library.player.converting': 'Convirtiendo…',
  'library.player.convertError': 'No se pudo convertir: {message}',
  // La serie descargada, en la misma pantalla: la lista de la derecha y las
  // flechas de al lado. El episodio se llama por su etiqueta, que ya trae el
  // número y, cuando la fuente la declara, la temporada.
  'library.player.episodes': 'Episodios descargados',
  'library.player.steps': 'Cambiar de episodio',
  'library.player.previous': 'Anterior',
  'library.player.next': 'Siguiente',
  'library.player.previousLabel': 'Anterior: {episode}',
  'library.player.nextLabel': 'Siguiente: {episode}',
  'library.player.position': '{index} de {total}',

  'downloads.loading': 'Leyendo la cola…',
  'downloads.status.queued': 'En cola',
  'downloads.status.downloading': 'Descargando',
  'downloads.status.paused': 'En pausa',
  'downloads.status.complete': 'Completa',
  'downloads.status.failed': 'Falló',
  'downloads.status.cancelled': 'Cancelada',
  'downloads.pause': 'Pausar',
  'downloads.resume': 'Reanudar',
  'downloads.download': 'Descargar',
  'downloads.queued': 'En cola',
  'downloads.saving': 'Enviando…',
  'downloads.space': 'Libre: {free} de {total}. Las descargas ocupan {used}.',
  'downloads.chooseFolder': 'Elegir carpeta…',
  'downloads.folder.title': 'Carpeta de descargas',
  'downloads.folder.label': 'Se guardan en',
  'downloads.folder.hint': 'Ruta absoluta del equipo. Si la carpeta no existe, se crea.',
  'downloads.folder.save': 'Guardar carpeta',
  'downloads.folder.saved': 'Carpeta cambiada.',
  'downloads.folder.copy': 'Copiar la ruta',
  'downloads.folder.copied': 'Ruta copiada al portapapeles.',
  'downloads.folder.error': 'No se pudo cambiar la carpeta: {message}',
  'downloads.picker.title': 'Elegir carpeta',
  'downloads.picker.close': 'Cerrar',
  'downloads.picker.up': 'Subir',
  'downloads.picker.loading': 'Leyendo carpetas…',
  'downloads.picker.empty': 'No hay carpetas dentro.',
  'downloads.picker.choose': 'Usar esta carpeta',
  'downloads.picker.error': 'No se pudo leer la carpeta: {message}',
  'downloads.cleanup': 'Borrar completadas ({count})',
  'downloads.notifyTitle': 'Descarga completa',
  'downloads.notifyBody': '{title} ya está descargado.',

  /*
   * El Perfil y su Historial.
   *
   * Cada vacío dice **dónde** se marca o se reproduce, y va en dos frases: la primera
   * es el titular de la pieza fantasma y el resto su cuerpo, que es como el resto de
   * la vitrina explica un hueco. Un «no hay nada» a secas deja al usuario buscando el
   * botón por toda la aplicación.
   */
  'profile.title': 'Perfil',
  'profile.loading': 'Cargando tu perfil…',
  'profile.favorites': 'Favoritos',
  'profile.favorites.meta': 'Lo que has guardado',
  'profile.favorites.empty.title': 'Todavía no has marcado ninguno',
  'profile.favorites.empty': 'Pulsa la estrella de la ficha de cada título y aparecerá aquí.',
  'profile.watched': 'Ya vistos',
  'profile.watched.meta': 'Lo que has marcado como visto',
  'profile.watched.empty.title': 'Todavía no has marcado nada',
  'profile.watched.empty': 'El botón «Marcar como visto» está en la ficha.',
  'profile.planToWatch': 'Quiero ver',
  'profile.planToWatch.meta': 'Lo que has dejado pendiente',
  'profile.planToWatch.empty.title': 'Todavía no has dejado nada pendiente',
  'profile.planToWatch.empty': 'El botón «Quiero verla» está en la ficha.',
  'profile.history': 'Historial',
  'profile.history.meta': 'Lo que has reproducido',
  'profile.history.empty.title': 'Todavía no has reproducido nada',
  'profile.history.empty': 'Lo que veas aparecerá aquí, con el punto en el que lo dejaste.',
  'profile.history.all': 'Ver todo el historial',
  // En una pantalla estrecha la cabecera no cabe entera: el enlace se acorta.
  'profile.history.allShort': 'Ver todo',

  'history.title': 'Historial',
  'history.loading': 'Cargando el historial…',
  'history.section': 'Reproducido',
  'history.meta': 'De lo más reciente a lo más antiguo',
  'history.empty': 'Todavía no has reproducido nada. Lo que veas aparecerá aquí.',
  // Una página más allá del final no es «no hay historial»: es que esa página no
  // tiene nada, y decirlo distinto evita mandar al usuario a marcar lo que ya hizo.
  'history.emptyPage': 'Esta página está vacía. El historial no llega hasta aquí.',
  'history.back': 'Volver al perfil',
  'history.pages': 'Páginas del historial',
  'history.page': 'Página {page}',
  'history.previous': 'Anterior',
  'history.next': 'Siguiente',
  'history.finished': 'Terminado',
  'history.watched': '{percent} % visto',
  // El mando de quitar una tarjeta. El nombre accesible dice qué se quita y de
  // dónde: sin el título, veinte botones iguales en la rejilla no se distinguen.
  'history.remove': 'Quitar del historial',
  'history.remove.aria': 'Quitar del historial: {title}, {episode}',
  'history.remove.title': '¿Quitar del historial?',
  'history.remove.body':
    'Se quitará «{title}» ({episode}) del historial. La obra y sus otros episodios se quedan.',
  'history.remove.confirm': 'Quitar',
  'history.remove.error': 'No se pudo quitar del historial.',

  // Lo que va en el título de la pestaña mientras no hay dato que poner.
  'title.loading': 'Cargando…',
  'title.error': 'No se pudo cargar',

  /*
   * Cómo se cuenta un fallo de red.
   *
   * La clase la decide `api/fallo.ts` —sin conexión, el proveedor no responde, la
   * sesión no vale— y el texto vive aquí, con el resto de la interfaz. Antes esto
   * era una sola línea con el mensaje del cliente —«GET /api/anime/… respondió
   * 502»—, que nombra el método, la ruta y el código, y ninguna de las tres cosas
   * explica qué pasó ni qué hacer.
   *
   * Cada clase tiene **título** —qué pasó— y **cuerpo** —qué hacer—. El resumen es
   * la frase corta para los sitios donde no cabe un aviso entero, como la línea
   * del anuncio de la búsqueda.
   */
  'error.retry': 'Reintentar',
  'error.technical': 'Detalles técnicos',
  'error.title.sinConexion': 'Sin conexión con RoNa',
  'error.body.sinConexion':
    'El navegador no pudo hablar con el servidor. Comprueba que RoNa siga abierto y vuelve a intentarlo.',
  'error.summary.sinConexion': 'sin conexión con el servidor',
  'error.title.lento': 'El servidor tardó demasiado',
  'error.body.lento':
    'La petición pasó del tiempo límite. Puede ser la red o el proveedor, que va lento. Reintentar suele bastar.',
  'error.summary.lento': 'el servidor tardó demasiado',
  'error.title.sesion': 'La sesión de este navegador no vale',
  'error.body.sesion':
    'Entra por la dirección de arranque que imprime el CLI. La sesión viaja en una cookie que no se hereda entre navegadores.',
  'error.summary.sesion': 'la sesión de este navegador no vale',
  'error.title.noExiste': 'Ese título no está',
  'error.body.noExiste':
    'El proveedor no conoce esta referencia. Puede que la haya retirado o que le haya cambiado el nombre.',
  'error.summary.noExiste': 'el proveedor no conoce esa referencia',
  'error.title.proveedor': 'El proveedor no responde',
  'error.body.proveedor':
    'RoNa está bien: es el sitio de origen el que falló o no contestó. Reintenta en un momento.',
  'error.summary.proveedor': 'el proveedor no respondió',
  'error.title.servidor': 'Fallo del servidor',
  'error.body.servidor':
    'RoNa no pudo completar la operación. Reintenta; si sigue igual, los detalles técnicos dicen dónde mirar.',
  'error.summary.servidor': 'el servidor falló',
  'error.title.peticion': 'La petición no valía',
  'error.body.peticion':
    'El servidor la rechazó. Si el mensaje de abajo no lo explica, es un fallo de la aplicación.',
  'error.summary.peticion': 'la petición no valía',
  'error.title.forma': 'Respuesta inesperada',
  'error.body.forma':
    'El servidor contestó algo que la interfaz no entiende. Suele pasar cuando un proveedor cambia su web.',
  'error.summary.forma': 'la respuesta no tenía la forma esperada',
  'error.title.desconocido': 'Algo falló',
  'error.body.desconocido':
    'No se pudo completar la operación. Reintenta; si vuelve a pasar, los detalles técnicos ayudan a mirarlo.',
  'error.summary.desconocido': 'algo falló',

  /*
   * El fallo de render: un componente lanzó y la red de `main.tsx` recogió el
   * árbol. No es un fallo de una petición —eso es `error.*`—, así que no se
   * explica de quién es la culpa: se dice qué pasó y cómo volver.
   */
  'renderError.title': 'La pantalla se detuvo',
  'renderError.body':
    'Un componente falló al pintarse y la aplicación se paró para no enseñar algo a medias. Tus datos están a salvo: recarga para volver a empezar.',
  'renderError.reload': 'Recargar',
  'renderError.details': 'Detalles técnicos',

  'home.title': 'Inicio',

  // El filtro de formato: el único eje que queda desde T372. El rótulo visible
  // dice qué filtra la píldora que tiene al lado.
  'media.format.label': 'Formato',
  'media.format.all': 'Todo',
  'media.format.series': 'Series',
  'media.format.movie': 'Películas',

  /*
   * El primer arranque.
   *
   * No hay ningún proveedor de fábrica, así que la primera pantalla explica qué
   * falta y cuál es el repositorio recomendado. El aviso no instala nada: el
   * flujo de dos pasos de Ajustes sigue siendo el que ejecuta código.
   */
  'home.firstRun.title': 'Todavía no hay ningún proveedor',
  'home.firstRun.body':
    'RoNa no incluye scrapers. Añade un repositorio de proveedores en Ajustes: se descarga, se miran sus archivos y eliges cuáles se activan.',
  'home.firstRun.repo': 'Añade el repositorio recomendado:',
  'home.firstRun.warning':
    'Añadirlo no ejecuta nada. Activar un proveedor sí, y sin sandbox: revisa lo que marcas.',
  'home.firstRun.step3':
    'Marca los proveedores que quieras activar y guarda. A partir de ahí la vitrina, la búsqueda y las fichas se llenan con lo que publiquen.',
  'home.firstRun.action': 'Abrir Ajustes en Fuentes',
  'home.firstRun.tutorialsOff':
    'Tutoriales desactivados. Puedes volver a verlos cuando quieras desde Ajustes.',

  'search.title': 'Buscar',
  'search.field': 'Buscar por título',
  'search.placeholder': 'Escribe un título…',
  'search.results': 'Resultados',
  'search.empty': 'Nada coincide con «{query}». Prueba con menos palabras.',
  'search.emptyNoQuery': 'Escribe un título para empezar. Los resultados salen de cada proveedor.',
  'search.year': '{year}',
  'search.loading': 'Buscando…',
  'search.resultsCount': '{count} resultados en {sources}.',
  'search.resultsCountOne': '1 resultado en {sources}.',
  'search.status.resultOne': '1 resultado',
  'search.status.results': '{count} resultados',
  'search.status.sourceOne': '1 fuente',
  'search.status.sources': '{count} fuentes',
  'search.status.searching': 'Buscando en {sources}…',
  'search.status.partial': '{results} · esperando a {sources}…',
  'search.status.done': '{results} en {sources}.',
  'search.noProviders': 'No hay ningún proveedor activo para esta búsqueda.',
  // Una lista que no se pudo leer no es una lista vacía: decirlo así evita
  // mandar a instalar un plugin cuando lo que falló fue la lectura.
  'search.providersUnreadable': 'No se pudo leer la lista de proveedores.',
  'search.providerFailed': '{provider}: {message}',
  // El anuncio de la región viva: los avisos ya visibles, dichos también en voz.
  'search.providerWarnings': 'Avisos de los proveedores: {errors}',
  'search.failed': 'No se pudo buscar: {message}',
  // La mitad que las fuentes no pueden contestar: lo que AniList tiene de ese
  // estudio o de ese género. El sello dice cuál de esas obras ya está en una fuente.
  'search.anilist': 'En AniList',
  'search.anilist.meta': 'De «{query}», como estudio o como género.',
  'search.anilist.inSources': 'En tus fuentes',
  'search.anilist.announce': 'Y {count} en AniList.',

  /*
   * La búsqueda con género: no la contesta ninguna fuente —buscan el texto literal, y
   * `#aventura` no es un título—, así que la lista del catálogo ocupa el sitio de los
   * resultados y éstos son sus textos.
   */
  'search.catalogue.count': '{count} títulos en el catálogo.',
  'search.catalogue.countOne': '1 título en el catálogo.',
  'search.catalogue.empty': 'Nada en el catálogo coincide con «{query}».',

  'home.loading': 'Cargando Inicio…',
  'home.refreshing': 'Actualizando…',
  'home.refreshedNow': 'Actualizado ahora mismo',
  'home.refreshed': 'Actualizado hace {minutes} min',
  'home.ticker': 'Tendencias de la fuente',
  'home.featured.play': 'Reproducir el episodio {number}',
  // La versión corta del mando, la que cabe junto al dibujo en un teléfono. Dice
  // la acción y no el objeto: «Ep. 1» dejaba el mando sin verbo justo en la acción
  // principal. El número sigue en el nombre largo, que es el accesible.
  'home.featured.playShort': 'Reproducir',
  'home.featured.episodes': '{count} ep.',
  'home.top': 'Top',
  'home.top.meta': 'El orden de la fuente',
  'home.top.meta.anilist': 'El ranking de AniList',
  'home.top.more': 'Mostrar más',
  'home.top.empty': 'Ningún proveedor activo publica un top.',
  'home.continue.meta': 'Retoma donde lo dejaste',
  'home.episode': 'Ep. {number}',
  'home.remaining': 'Quedan {time}',
  'home.favorites.meta': 'Lo que guardaste',
  'home.genres': 'Explorar por género',
  'home.genres.meta': 'Del catálogo que tienes',
  'home.genres.empty': 'Todavía no hay géneros: aparecen cuando abres alguna ficha.',
  'home.genres.loading': 'Cargando los géneros.',
  'home.recommended': 'Recomendado para ti',
  'home.recommended.meta': 'Elegido por lo que buscas y ves',
  // Los tres renglones de la nota de un tramo: el titular, la etiqueta y la cuenta.
  'home.count': '{count} títulos',
  /*
   * El año de una pieza, sin rótulo.
   *
   * En la vitrina el año es un dato de la línea corta —«Aventura, Fantasía · 2023»—
   * y el titular del hero ya lo dice sin prefijo. «Año 2023» en la misma pantalla
   * era el mismo dato en dos registros. En la ficha se sigue leyendo «Año 2023»
   * (`detail.related.year`), que ahí sí es una etiqueta de ficha.
   */
  'home.year': '{year}',
  'home.countOne': '1 título',
  'home.countMore': '{count} títulos · y {more} más',
  'home.genres.count': '{count} géneros',
  'home.genres.countOne': '1 género',
  // La pieza: el mando que abre su panel y lo que ofrece el asomo.
  'home.pieza.abrir': 'Ver más de {title}',
  'home.pieza.ficha': 'Ver ficha',
  'home.pieza.reproducir': 'Reproducir',
  'home.panel.cerrar': 'Cerrar',
  'home.panel.asa': 'Cerrar el panel',
  'home.continue': 'Continuar viendo',
  'home.continue.empty': 'Nada a medias todavía. Lo que dejes sin terminar aparecerá aquí.',
  'home.favorites': 'Tus favoritos',
  'home.favorites.empty':
    'Todavía no has guardado ningún título. La estrella está en la ficha de cada uno.',
  'home.feed': 'Novedades',
  'home.feed.meta': 'Lo último que publica la fuente',
  'home.feed.meta.anilist': 'Episodios recién emitidos',
  'home.feed.empty': 'Ningún proveedor activo publica novedades.',
  'home.feed.empty.anilist': 'AniList no anuncia episodios recién emitidos ahora mismo.',
  'home.feed.meta.offline': 'Lo último que se sabe; AniList no ha contestado',
  'home.feed.empty.offline': 'AniList no ha contestado; las novedades volverán solas.',
  // La insignia de una entrada que el servidor cruzó con «Quiero ver». Es texto y
  // va en la línea de datos, así que no depende de un color.
  'home.feed.newInWatchlist': 'Nuevo en tu lista',
  'home.parrilla': 'Parrilla',
  'home.parrilla.meta': 'Lo que se emite estos días, según AniList',
  'home.parrilla.meta.offline': 'Lo que se emite estos días; AniList no ha contestado',
  'home.parrilla.empty': 'AniList no anuncia capítulos en los próximos días.',
  'home.parrilla.empty.offline': 'AniList no ha contestado; la parrilla volverá sola.',
  'home.parrilla.hoy': 'Hoy',
  'home.parrilla.manana': 'Mañana',
  'home.more': 'y {count} más',
  // El nombre accesible de la barra de progreso. Era «Seguir en 14:30», que al
  // oído puede ser «vuelve dentro de catorce minutos»: dice el progreso y el
  // minuto en el que está, no una cita.
  'home.resume': 'Progreso del episodio: {time}',
  'settings.title': 'Ajustes',
  'settings.loading': 'Cargando los ajustes…',
  // El índice de la página. «Secciones» es la etiqueta visible; el `aria-label`
  // dice de qué son, porque el índice no es una navegación de la aplicación.
  'settings.index': 'Secciones de los ajustes',
  'settings.index.title': 'Secciones',
  'settings.section.fuentes': 'Fuentes',
  'settings.section.reproduccion': 'Reproducción',
  'settings.section.avisos': 'Avisos',
  'settings.section.descargas': 'Descargas',
  'settings.section.apariencia': 'Apariencia',
  'settings.section.privacidad': 'Privacidad y contenido',
  'settings.section.sistema': 'Sistema',
  'settings.section.soporte': 'Soporte',
  'settings.section.guia': 'Guía',
  /*
   * El reporte de un problema.
   *
   * La aplicación no manda nada: el enlace deja el borrador escrito en GitHub y
   * quien reporta lo revisa allí. Los textos lo dicen para que nadie crea que el
   * reporte ya salió al pulsar el botón.
   */
  'settings.support.repo': 'El repositorio',
  'settings.support.repo.body': 'El código, las incidencias y las versiones de RoNa.',
  'settings.support.issues': 'Ver las incidencias abiertas',
  'settings.support.report': 'Reportar un problema',
  'settings.support.report.body':
    'Cuéntanos qué falla y qué esperabas que pasara. El reporte se abre en GitHub con el texto ya escrito; allí lo revisas y lo envías.',
  'settings.support.subject': 'Asunto',
  'settings.support.description': 'Qué ha pasado',
  'settings.support.description.hint':
    'Pasos para reproducirlo, qué esperabas y qué viste. Cuanto más concreto, mejor.',
  'settings.support.context': 'Adjuntar datos de la instalación',
  'settings.support.context.help':
    'Versión de RoNa, ruta, navegador y tamaño de la ventana. No se envía nada hasta que pulses el botón, y puedes revisar el borrador en GitHub antes de publicarlo.',
  'settings.support.context.header': 'Contexto de la instalación',
  'settings.support.context.version': 'Versión de RoNa',
  'settings.support.context.path': 'Pantalla',
  'settings.support.context.browser': 'Navegador',
  'settings.support.context.window': 'Ventana',
  'settings.support.version.unknown': 'no disponible',
  'settings.support.required': 'Escribe un asunto y cuéntanos qué ha pasado para abrir el reporte.',
  'settings.support.open': 'Abrir el reporte en GitHub',
  'settings.support.open.help':
    'Necesitas una cuenta de GitHub. Se abre una pestaña nueva con el borrador; nada se envía solo.',
  // La entrada del pie: el repositorio y el reporte rápido, en un diálogo.
  'soporte.footer.github': 'Abrir el repositorio en GitHub',
  'soporte.footer.report': 'Reportar un problema',
  'soporte.footer.reportShort': 'Reportar',
  'soporte.dialog.close': 'Cerrar',
  'settings.security.title': 'Antes de copiar un plugin, lee esto',
  'settings.security.body':
    'Los plugins se ejecutan sin sandbox, con tus permisos. Un plugin puede leer y escribir lo mismo que tú. Cópialos sólo si sabes de dónde vienen.',
  'settings.security.open': 'Leer el aviso de seguridad',
  'settings.security.close': 'Cerrar',
  'settings.security.raw': 'Ver SECURITY.md entero',
  'settings.security.loading': 'Cargando el aviso de seguridad…',
  'settings.locked.title': 'Servidor en modo restringido',
  'settings.locked.body':
    'Esta instalación no añade plugins desde la interfaz. Los proveedores incluidos sí se pueden encender o apagar aquí abajo; para añadir otros hay que recompilar la aplicación.',
  'settings.providers': 'Proveedores',
  'settings.providers.empty': 'No hay ningún proveedor instalado.',
  'settings.providers.toggleBody':
    'Apagar un proveedor lo quita de la búsqueda y de la home sin desinstalarlo. Puedes volver a encenderlo cuando quieras.',
  'settings.provider.active': 'activo',
  'settings.provider.disabled': 'apagado',
  'settings.provider.enable': 'Encender',
  'settings.provider.disable': 'Apagar',
  'settings.provider.enableLabel': 'Encender {provider}',
  'settings.provider.disableLabel': 'Apagar {provider}',
  'settings.provider.rejected': 'rechazado',
  'settings.provider.preferred': 'preferido',
  'settings.provider.lastError': 'Último error: {message}',
  'settings.provider.warning': 'Aviso de compatibilidad: {message}',
  'settings.provider.probe': 'Probar',
  'settings.provider.probeLabel': 'Probar {provider}',
  'settings.provider.probeRunning': 'Probando…',
  'settings.provider.probeOk': 'Responde en {ms} ms.',
  'settings.provider.probeFailed': 'No responde: {message}',
  'settings.provider.probeUnreachable': 'No se pudo probar: {message}',
  'settings.priority.body':
    'Cuando la misma obra está en varios, la tarjeta de la búsqueda lleva al primero de la lista. El orden se guarda solo.',
  'settings.speed.title': 'Orden de proveedores',
  'settings.speed.auto': 'Automático por velocidad',
  'settings.speed.manual': 'Orden manual',
  'settings.speed.help.auto':
    'Se pregunta y se abre primero el proveedor que responde antes. La medida sale de las llamadas reales y del primer byte del video: el que mejor sirve los segmentos va delante.',
  'settings.speed.help.manual':
    'El orden de las flechas decide quién va primero. La velocidad medida se sigue enseñando, pero no cambia el orden.',
  'settings.provider.speed': '{ms} ms',
  'settings.provider.speedLabel': 'Velocidad media: {ms} ms',
  'settings.priority.up': 'Subir {provider}',
  'settings.priority.down': 'Bajar {provider}',
  'settings.cap.search': 'búsqueda',
  'settings.cap.sub': 'subtitulado',
  'settings.cap.dub': 'doblado',
  'settings.cap.trending': 'tendencias',
  'settings.cap.feed': 'novedades',
  'settings.cap.none': 'sin capacidades',
  'settings.register.manual': 'Avanzado: registrar un proveedor a mano',
  'settings.register.body':
    'Rellena la dirección del sitio y sus rutas. RoNa escribe el plugin, lo carga y lo deja activo al guardar, sin reiniciar.',
  'settings.register.identity': 'Quién es',
  'settings.register.id': 'Identificador',
  'settings.register.idHint': 'minúsculas y guiones; será el nombre del archivo',
  'settings.register.name': 'Nombre visible',
  'settings.register.baseUrl': 'Dirección base',
  'settings.register.endpoints': 'Rutas del sitio',
  'settings.register.endpointsHint':
    'Relativas a la dirección base. {query} es lo que se busca y {ref} el título o el episodio.',
  'settings.register.endpoint.search': 'Búsqueda',
  'settings.register.endpoint.anime': 'Detalle',
  'settings.register.endpoint.episodes': 'Episodios',
  'settings.register.endpoint.stream': 'Reproducción',
  'settings.register.endpoint.trending': 'Tendencias (opcional)',
  'settings.register.capabilities': 'Qué sabe hacer',
  'settings.register.cap.sub': 'Subtitulado',
  'settings.register.cap.dub': 'Doblado',
  'settings.register.advanced': 'Dónde está cada dato (avanzado)',
  'settings.register.advancedHint':
    'Rutas con puntos dentro del JSON de la respuesta. Se dejan como están si el sitio usa los nombres habituales.',
  'settings.register.field.searchItems': 'Lista de resultados',
  'settings.register.field.searchId': 'Identificador del título',
  'settings.register.field.searchTitle': 'Título',
  'settings.register.field.animeTitle': 'Título, en el detalle',
  'settings.register.field.animeGenres': 'Géneros',
  'settings.register.field.animeStudios': 'Estudios',
  'settings.register.field.episodeItems': 'Lista de episodios',
  'settings.register.field.episodeNumber': 'Número de episodio',
  'settings.register.field.episodeTitle': 'Título del episodio',
  'settings.register.field.streamUrl': 'URL del vídeo',
  'settings.register.submit': 'Guardar proveedor',
  'settings.register.saving': 'Guardando…',
  'settings.register.ok': '«{name}» guardado y activo.',
  'settings.register.failed': 'No se pudo guardar: {message}',
  'settings.repos': 'Proveedores de un repositorio',
  'settings.repos.body':
    'Pega la dirección de un repositorio público de GitHub. Se descarga, se miran sus archivos y eliges cuáles se activan: hasta que no marques uno, no se ejecuta nada.',
  'settings.repos.url': 'Dirección del repositorio',
  'settings.repos.urlHint': 'github.com/usuario/repo, con rama y carpeta si hacen falta',
  'settings.repos.useDefault': 'Usar proveedor predeterminado',
  'settings.repos.install': 'Añadir o actualizar',
  'settings.repos.installing': 'Descargando…',
  'settings.repos.installed': 'Repositorio descargado: marca qué proveedores se activan.',
  'settings.repos.warning':
    'Activar un proveedor ejecuta el código del repositorio sin sandbox, con tus permisos: es el mismo aviso de arriba, y aquí es donde se toma la decisión.',
  'settings.repos.loading': 'Mirando qué repositorios hay…',
  'settings.repos.failed': 'No se pudo leer la lista: {message}',
  'settings.repos.empty': 'No hay ningún repositorio instalado.',
  'settings.repos.missing': 'Falta el contenido descargado: vuelve a añadir el repositorio.',
  'settings.repos.none': 'El escáner no reconoció ningún proveedor en este repositorio.',
  'settings.repos.detected':
    'El identificador y el nombre salen de leer el texto, sin ejecutarlo: el que vale es el que diga el plugin al cargarse.',
  'settings.repos.ref': 'rama {ref}',
  'settings.repos.files': '{files} archivos descargados',
  'settings.repos.selected': '{selected} de {total} activos',
  'settings.repos.candidate': 'Activar {path}',
  'settings.repos.save': 'Guardar selección',
  'settings.repos.saving': 'Guardando…',
  'settings.repos.saved': 'Selección guardada: {count} activos.',
  'settings.repos.unchanged': 'No hay cambios que guardar.',
  'settings.repos.update': 'Actualizar',
  'settings.repos.remove': 'Quitar',
  'settings.repos.removeConfirm':
    'Quitar {repo} borra la copia descargada y desactiva sus proveedores. ¿Seguir?',
  'settings.paths': 'Dónde vive cada cosa',
  'settings.paths.data': 'Datos',
  'settings.paths.config': 'Configuración',
  'settings.paths.cache': 'Caché',
  /*
   * El icono del escritorio y las versiones.
   *
   * Nada de esto ocurre solo: el acceso directo se crea al pulsar y la
   * comprobación de versión se pide al pulsar. La pantalla lo dice para que
   * nadie crea que instaló algo sin querer.
   */
  'settings.app.version.title': 'Versión y actualizaciones',
  'settings.app.version.unknown': 'No se pudo leer la versión de esta instalación.',
  'settings.app.version.current': 'Estás usando la versión {version}.',
  'settings.app.update.check': 'Buscar actualización',
  'settings.app.update.unknown':
    'No se pudo comprobar: revisa la conexión y vuelve a intentarlo. No significa que estés al día.',
  'settings.app.update.available': 'Hay una versión nueva: {version}.',
  'settings.app.update.how':
    'Descarga el archivo nuevo y sustituye al anterior. Si usas el repositorio, actualiza el código y vuelve a arrancar.',
  'settings.app.update.open': 'Abrir la página de descarga',
  'settings.app.update.how.mobile':
    'Descarga el APK y ábrelo: se instala encima de la aplicación del teléfono y conservas el historial y los ajustes. No hace falta desinstalar nada.',
  'settings.app.update.apk': 'Descargar el APK',
  'settings.app.update.downloading': 'Descargando…',
  'settings.app.update.current': 'Estás al día ({version}).',
  'settings.app.shortcut.title': 'Acceso directo en el escritorio',
  'settings.app.shortcut.body':
    'Crea un icono para abrir RoNa sin pasar por la terminal. Sólo se crea si lo pides.',
  'settings.app.shortcut.unsupported': 'Esta instalación todavía no sabe crear el acceso directo.',
  'settings.app.shortcut.exists': 'Ya hay un acceso directo en {path}.',
  'settings.app.shortcut.create': 'Crear acceso directo',
  'settings.app.shortcut.failed': 'No se pudo crear: {message}',
  /*
   * El aviso de versión nueva en el teléfono.
   *
   * En escritorio la actualización la avisa la propia app; en Android no hay
   * tienda ni actualizador, así que la home lo dice con el enlace al APK y
   * deja posponerlo. Se puede cerrar: no vuelve a salir para esa versión.
   */
  'home.update.title': 'Hay una versión nueva: {version}',
  'home.update.body':
    'Actualiza RoNa en este teléfono para tener la última versión. Se instala encima y conservas tu historial.',
  'home.update.action': 'Descargar e instalar',
  'home.update.downloading': 'Descargando…',
  'home.update.later': 'Ahora no',
  /*
   * La sección «Descargas» de Ajustes.
   *
   * La carpeta se cambia en la Biblioteca, con la cola delante. Aquí se dice
   * dónde está y cuánto queda, y se enlaza: un segundo formulario para la misma
   * ruta sería dos sitios que se pueden desincronizar.
   */
  'settings.downloads.title': 'Carpeta y espacio',
  'settings.downloads.body':
    'Lo descargado se guarda en esta carpeta. Se cambia en la Biblioteca, junto a la cola y al espacio libre.',
  'settings.downloads.folder': 'Carpeta',
  'settings.downloads.space': 'Espacio',
  'settings.downloads.loading': 'Leyendo el espacio de la carpeta…',
  'settings.downloads.error': 'No se pudo leer el espacio de las descargas.',
  'settings.downloads.action': 'Abrir la Biblioteca',
  /*
   * La copia portátil del perfil.
   *
   * El texto promete lo que el archivo **no** lleva tanto como lo que lleva: es
   * la pregunta que se hace cualquiera antes de guardarlo fuera de la aplicación.
   * La importación dice «fusiona» porque no borra lo que ya estaba.
   */
  'settings.section.perfil': 'Perfil',
  'settings.profile.title': 'Copia del perfil',
  'settings.profile.body':
    'Exporta tus favoritos, vistos y «quiero ver» a un archivo, o tráelos desde otra instalación. La copia no lleva la clave de TMDB, la sesión ni las rutas del disco.',
  'settings.profile.export': 'Exportar el perfil',
  'settings.profile.exportHint':
    'El archivo incluye las tres listas y su versión. No lleva la clave de TMDB, la sesión, las rutas del disco ni el historial de búsquedas.',
  'settings.profile.import': 'Importar un perfil',
  'settings.profile.importHint':
    'Elige el JSON que exportaste de RoNa. Las marcas se fusionan: lo que ya estaba sigue y no se duplica. Las fichas que no estén en esta instalación se cuentan como omitidas.',
  'settings.profile.importing': 'Leyendo el perfil…',
  'settings.profile.importDone':
    'Favoritos añadidos: {favorites}. Vistos añadidos: {watched}. Pendientes añadidos: {planToWatch}. Sin ficha local: {skipped}.',
  'settings.profile.importInvalid': 'el archivo no es JSON válido',
  'settings.profile.importFailed': 'No se pudo importar: {message}',
  'settings.mpv': 'Reproductor externo',
  'settings.mpv.yes': 'mpv disponible, versión {version}.',
  'settings.mpv.no': 'No se encontró mpv: se reproduce en el navegador.',
  /*
   * Los avisos de «Quiero ver». La marca la calcula el servidor al servir la
   * fila; aquí sólo se decide si la insignia se pinta. Es una preferencia del
   * navegador y apagarla no cambia la fila ni la lista.
   */
  'settings.avisos.title': 'Novedades de «Quiero ver»',
  'settings.avisos.quieroVer': 'Marcar los episodios nuevos de tu lista',
  'settings.avisos.hint':
    'La insignia «Nuevo en tu lista» aparece en Novedades cuando la obra está en «Quiero ver» y se publicó en los últimos 14 días. Se guarda en este navegador; apagarla no quita la fila ni cambia la lista.',
  // Los saltos de intro y ending: una preferencia de quien mira, guardada en el
  // navegador como la reproducción automática. El automático nace apagado.
  'settings.skip.title': 'Saltos de intro y ending',
  'settings.skip.body':
    'Cuando el episodio tiene los datos, en el reproductor aparece un botón para saltar la intro, el ending o el resumen. Apagado por defecto: el salto automático decide por ti, y además sólo ocurre una vez por intervalo y episodio.',
  'settings.skip.auto': 'Saltar automáticamente la intro y el ending',
  /*
   * AniSkip es el único tercero al que se pregunta por los saltos. El texto
   * declara la llamada y el valor de fábrica —encendido, como antes— y dice lo
   * que pasa al apagarlo, que es lo que hace que el ajuste sirva.
   */
  'settings.skip.aniskip': 'Consultar AniSkip para los intervalos',
  'settings.skip.aniskipHint':
    'AniSkip es un servicio de terceros (api.aniskip.com): al reproducir un episodio se le pregunta por su intro y su ending. Viene encendido porque es lo que hacía la aplicación; apágalo y no se hará ninguna petición: sin datos no habrá botón de saltar.',
  'settings.skip.margin': 'Margen antes del final',
  'settings.skip.marginOption': '{seconds} s',
  'settings.skip.marginHint':
    'Cuántos segundos antes del final se deja el salto. Con 0 se salta justo al terminar el intervalo.',
  /*
   * La calidad preferida. Se pide en la resolución del stream y el catálogo la
   * respeta si la fuente la publica; si no, se queda la primera. No es una
   * preferencia del servidor: vive en este navegador.
   */
  'settings.quality.title': 'Calidad preferida',
  'settings.quality.body':
    'Se pide al resolver el episodio. Si la fuente no ofrece esa calidad, se usa la primera que publique.',
  'settings.quality.label': 'Calidad',
  'settings.quality.auto': 'La que dé la fuente',
  'settings.quality.option': '{quality}',
  'settings.quality.hint':
    'Se guarda en este navegador y se aplica a la siguiente reproducción. No cambia la descarga ni el reproductor externo.',
  'settings.theme': 'Tema',
  'settings.theme.system': 'El del sistema',
  'settings.theme.dark': 'Oscuro',
  'settings.theme.light': 'Claro',
  // El idioma de la interfaz. Los nombres se escriben en su propia lengua —un
  // hablante de inglés busca «English», no «Inglés»— para que el selector se
  // reconozca sin depender del idioma en el que esté la aplicación.
  'settings.language': 'Idioma',
  'settings.language.help':
    'Cambia el idioma de la interfaz. Se guarda con el resto de los ajustes.',
  'settings.language.es': 'Español',
  'settings.language.en': 'English',
  // El idioma de una pista de audio o de subtítulos, en la ficha y en Ajustes.
  'lang.es': 'español',
  'lang.en': 'inglés',
  'settings.adult': 'Contenido para adultos',
  'settings.adult.hide': 'Esconderlo',
  'settings.adult.show': 'Enseñarlo',
  /**
   * Lo que hace y lo que no.
   *
   * El aviso dice las dos cosas porque un interruptor sin consecuencia declarada se
   * enciende por curiosidad y se queda encendido: no comprueba la edad de nadie y no
   * alcanza a lo que las fuentes no publican.
   */
  'settings.adult.help':
    'Enseña también lo que AniList marca para adultos. No comprueba la edad de nadie, y sólo alcanza a lo que las fuentes publican: lo que no se puede comprobar se enseña igual.',
  /**
   * La presencia de Discord.
   *
   * El aviso dice qué sale y qué no: la discreta publica que hay algo en marcha
   * —sin título ni episodio— y la completa añade el título. Un título marcado
   * para adultos no sale en ninguna de las dos, y el ajuste nace apagado.
   */
  'settings.discord': 'Presencia en Discord',
  'settings.discord.off': 'Apagada',
  'settings.discord.discreto': 'Discreta',
  'settings.discord.completo': 'Completa',
  'settings.discord.help':
    'Publica en tu perfil de Discord que estás viendo algo en RoNa. La discreta no enseña el título ni el episodio; la completa sí. Un título marcado para adultos no se publica nunca.',
  'settings.discord.connected': 'Conectado a Discord.',
  'settings.discord.disconnected':
    'Se conectará al reproducir; Discord tiene que estar abierto en esta máquina.',
  /**
   * El modo extendido del reproductor.
   *
   * Es una preferencia del navegador y no del servidor, como la reproducción
   * automática: no viaja a ninguna parte. El texto dice qué hace y qué no
   * —llena la ventana, no entra en pantalla completa— porque las dos cosas se
   * confunden y la diferencia importa en el escritorio.
   */
  'settings.extended': 'Modo extendido',
  'settings.extended.body':
    'El reproductor ocupa toda la ventana, sin pedir la pantalla completa ni cambiar el tamaño de la ventana de la aplicación. Se enciende con el mando del reproductor o con la tecla T.',
  'settings.extended.off': 'Ventana normal',
  'settings.extended.on': 'Abrir extendido',
  'reco.empty': 'Todavía no hay nada que recomendar. Busca algo y vuelve.',
  'player.label': 'Reproductor de video',
  'player.tracks': 'Subtítulos disponibles: {count}.',
  // El nombre del grupo de los dos modos de audio. Antes era «Modo», que no decía
  // de qué se estaba hablando: el modo compatible también es un modo.
  'player.audio': 'Audio',
  'player.episodes': 'Episodios',
  // El regreso a la ficha: la pantalla de reproducción es un callejón sin salida
  // sin este enlace, porque la cabecera lleva a la home y no al título.
  'player.backToDetail': 'Volver a la ficha',
  'player.previousEpisode': 'Episodio anterior',
  'player.nextEpisode': 'Episodio siguiente',
  // Cuando la fuente activa no resuelve: otras fuentes con el mismo episodio y la
  // posición en el enlace, para no empezar de cero.
  'player.fallback.title': 'Otras fuentes',
  'player.fallback.body':
    'Esta fuente no ha dado el episodio. Puedes probar con otra; se abre en el mismo punto.',
  'player.fallback.source': 'Ver en {name}',
  // El rótulo corto de las flechas, que ahora van en una fila compacta bajo el
  // video. El nombre largo sigue existiendo como `title` y como nombre accesible:
  // «Anterior» a secas depende de un contexto que el ojo tiene delante.
  'player.previous': 'Anterior',
  'player.next': 'Siguiente',
  'player.firstEpisode': 'Este es el primer episodio: no hay anterior.',
  'player.lastEpisode': 'Este es el último episodio: no hay siguiente.',
  // El episodio en una sola línea, con el número una sola vez: el episodio, de
  // cuántos es —si el proveedor lo dijo— y, si lo trae, su título. Antes eran dos
  // textos, «Episodio 3» encima y «Episodio 3 de 12» en medio de las flechas.
  'player.episodeOf': 'Episodio {number} de {total}',
  // La lista de la columna: se pide de cien en cien, así que tiene estados.
  'player.episodes.more': 'Ver más episodios',
  'player.episodes.loading': 'Cargando los episodios…',
  'player.episodes.error': 'No se pudieron cargar los episodios.',
  // El episodio, para el título de la pestaña y para el encabezado de la pantalla.
  'player.episode': 'Episodio {number}',
  'player.episode.watched': 'Visto',
  'player.episode.progress': '{percent} %',
  'player.episode.marked': '{episode}, {mark}',
  'player.episodeNamed': 'Episodio {number} · {title}',
  'player.mode.sub': 'Subtitulado',
  'player.mode.dub': 'Doblado',
  // Los mandos de la barra. Con iconos, estos textos son el **nombre accesible**
  // y el `title`: lo que se ve es el dibujo, así que el nombre tiene que decir el
  // estado entero —«Pausar», no «Pausa»— y no depender del contexto.
  'player.play': 'Reproducir',
  'player.pause': 'Pausar',
  'player.back': 'Retroceder 10 segundos',
  'player.forward': 'Adelantar 10 segundos',
  // Lo que se ve dentro de los dos botones de salto, al lado de la flecha.
  'player.seek.step': '10',
  'player.mute': 'Silenciar',
  // El mando de volumen. La barra no lleva rótulo a la vista, así que este es su
  // nombre accesible: sin él, un lector de pantalla lee un «deslizador» y nada más.
  'player.volume': 'Volumen',
  'player.unmute': 'Activar sonido',
  'player.fullscreen': 'Pantalla completa',
  'player.fullscreen.exit': 'Salir de pantalla completa',
  /*
   * La velocidad y el picture-in-picture.
   *
   * La velocidad es una lista cerrada con `aria-pressed`; el número lo compone
   * `etiquetaVelocidad` con coma decimal y la `×` la pone el catálogo. El
   * picture-in-picture sólo existe si el navegador lo ofrece, y su nombre dice
   * el estado actual para que el mando se lea como un interruptor.
   */
  'player.speed': 'Velocidad',
  'player.speed.option': '{rate}×',
  'player.pip': 'Ventana flotante',
  'player.pip.exit': 'Salir de la ventana flotante',
  // El cast a la TV. El mando y el aviso que dice dónde se está viendo; el
  // dispositivo lo pone el receptor y, si no lo dice, se lee «la TV».
  'player.cast': 'Transmitir a un dispositivo',
  'player.cast.stop': 'Dejar de transmitir',
  'player.cast.connecting': 'Conectando con la TV…',
  'player.cast.connected': 'Se está viendo en {device}',
  'player.cast.device': 'la TV',
  'player.cast.error': 'No se pudo transmitir: {message}',
  'player.cast.noDevices': 'No hay ningún dispositivo disponible para transmitir.',
  'player.cast.speed': 'La velocidad no se cambia desde aquí mientras se ve en la TV.',
  'player.airplay': 'Transmitir por AirPlay',
  'player.airplay.connecting': 'Conectando con AirPlay…',
  'player.airplay.connected': 'Se está viendo por AirPlay',
  // El modo extendido: llena la ventana de la aplicación sin pedir la pantalla
  // completa del sistema. El nombre lo dice tal cual porque «maximizar» ya
  // significa otra cosa en la ventana de escritorio.
  'player.extended': 'Modo extendido',
  'player.extended.exit': 'Salir del modo extendido',
  'player.seek': 'Posición del video',
  'player.seek.spoken': '{position} de {duration}',
  'player.resume': 'Continúa en {time}',
  'player.resume.restart': 'Empezar de cero',
  'player.spoken.hour': '1 hora',
  'player.spoken.hours': '{count} horas',
  'player.spoken.minute': '1 minuto',
  'player.spoken.minutes': '{count} minutos',
  'player.spoken.second': '1 segundo',
  'player.spoken.seconds': '{count} segundos',
  'player.announce.playing': 'Reproduciendo',
  'player.announce.paused': 'En pausa',
  'player.announce.time': '{state}, {position} de {duration}',
  'player.announce.error': 'Error: {message}',
  'player.mpv': 'Ver en mpv',
  'player.mpv.opened': 'Se abrió en el reproductor externo.',
  'player.mpv.error': 'No se pudo abrir mpv: {message}',
  'player.sinImagen':
    'El audio suena y la imagen no llega: el navegador no está decodificando el video. Prueba con «Ver en mpv».',
  // El modo compatible: cuando el navegador decodifica pero su GPU no pinta el
  // cuadro de video —Wayland con NVIDIA, con el VA-API descartado por el propio
  // Chromium—, el reproductor pinta los fotogramas él mismo. El texto dice qué
  // se está haciendo, porque el precio es CPU.
  'player.compat': 'Modo compatible',
  'player.compat.on':
    'Modo compatible: los fotogramas los pinta la CPU, porque tu navegador no los pinta con la GPU.',
  'player.loading': 'Cargando el video…',
  // El aviso de que el elemento ya reprodujo y se ha quedado sin datos. Va
  // aparte de `player.loading` porque son dos esperas distintas: una al
  // principio y otra a mitad, y decir «cargando» en la segunda parece que se
  // perdió lo visto.
  'player.buffering': 'Cargando en búfer…',
  // La misma espera, con lo que queda por delante: sin cifra, sesenta segundos
  // de búfer y ninguno se ven iguales. Los segundos, no el porcentaje del
  // episodio: un 100 % con el vídeo parado parece atascado.
  'player.bufferingAhead': 'Cargando en búfer… Quedan {s} s.',
  // No es una espera: el navegador ya sabe que no hay red y esperar no la trae.
  'player.offline': 'Sin conexión.',
  'player.error': 'No se pudo reproducir: {message}',
  // El gesto que vuelve a intentarlo desde el segundo donde se quedó. No se
  // llama «Recargar»: recargar la página perdería la posición y el episodio
  // empezaría otra vez.
  'player.retry': 'Reintentar',
  // El proveedor contestó, pero sin ninguna fuente para ese episodio. No es un
  // fallo de red y no se cuenta como tal: es que ese sitio no tiene el episodio.
  'player.noSource': 'el proveedor no dio ninguna fuente para este episodio',
  // Los atajos, en dos piezas: la tecla —que se pinta como una tecla— y lo que
  // hace. Antes eran una sola frase en la parte de abajo y no se leía como lo
  // que es: teclas que se pueden pulsar. Ahora viven en un diálogo, y se abre
  // desde los ajustes o con la tecla `?`.
  'player.keys': 'Teclado',
  'player.keys.open': 'Atajos de teclado',
  'player.keys.close': 'Cerrar la ayuda',
  // El menú de ajustes: el mando y lo que hay dentro.
  'player.settings': 'Ajustes',
  // La elección de subtítulos del propio reproductor. Va aparte de los modos de
  // audio: son dos cosas distintas y se eligen por separado.
  'player.tracks.pick': 'Subtítulos',
  'player.tracks.none': 'Ninguno',
  // El respaldo de una pista que trae el manifiesto sin nombre ni idioma: el
  // botón tiene que decir algo, porque un mando sin texto no se puede pulsar con
  // un lector de pantalla.
  'player.tracks.sinNombre': 'Subtítulos del video',
  // El episodio siguiente, que empieza solo si nadie lo para.
  'player.autoplay': 'Reproducción automática',
  // El botón de saltar, uno por tipo de intervalo. Son acciones y no estados:
  // el que se ofrece es el que toca en ese momento del episodio.
  'player.skip.op': 'Saltar intro',
  'player.skip.ed': 'Saltar ending',
  'player.skip.recap': 'Saltar resumen',
  'player.next.in': 'Siguiente episodio en {seconds} s',
  'player.next.ended': 'Episodio terminado.',
  'player.next.ready': 'El episodio terminó. Siguiente: {episode}.',
  'player.next.unknown': 'el siguiente episodio',
  'player.next.now': 'Reproducir ahora',
  'player.next.cancel': 'Cancelar',
  'player.key.toggle': 'Pausa y reanudar',
  'player.key.seek': 'Retroceder o avanzar 10 s',
  'player.key.volume': 'Bajar o subir el volumen',
  'player.key.mute': 'Silenciar',
  'player.key.fullscreen': 'Pantalla completa',
  'player.key.skip': 'Saltar intro u ending',
  'player.key.extended': 'Modo extendido',
  'player.key.space': 'Espacio',
  'player.key.enter': 'Enter',
  'player.key.k': 'K',
  'player.key.s': 'S',
  'player.key.left': '←',
  'player.key.right': '→',
  'player.key.up': '↑',
  'player.key.down': '↓',
  'player.key.m': 'M',
  'player.key.f': 'F',
  'player.key.t': 'T',
  'player.attribution': 'Reproducción HLS con hls.js (licencia Apache 2.0).',
  /**
   * La marca del contenido para adultos.
   *
   * Es texto y no un color: un borde o un tinte no lo lee un lector de pantalla, y la
   * marca existe para que quien enciende el contenido sepa cuál de las piezas es la que
   * el filtro estaría escondiendo.
   */
  'adult.mark': '+18',
  'detail.synopsis': 'Sinopsis',
  // La sinopsis larga se recorta en el móvil; sin esta salida, el resto del
  // texto no se podría leer desde la ficha.
  'detail.synopsis.more': 'Leer más',
  'detail.synopsis.less': 'Leer menos',
  'detail.meta': 'Año {year} · {status}',
  'detail.status.airing': 'en emisión',
  'detail.status.finished': 'terminado',
  'detail.status.upcoming': 'próximamente',
  'detail.status.unknown': 'estado desconocido',
  'detail.enrichment': 'De AniList',
  'detail.enrichment.score': 'Nota {score}/100',
  'detail.enrichment.next': 'Próximo capítulo: {episode} · {when}',
  'detail.enrichment.site': 'Ver la ficha en AniList',
  'detail.genres': 'Géneros',
  // Atribución del dato cuando la sinopsis, los géneros o el año vienen de TMDB.

  'detail.studios': 'Estudios',
  // A dónde lleva pulsar una etiqueta de la ficha: el nombre solo no lo dice, y
  // sin decirlo el enlace pide un clic a ciegas.
  'detail.genreLink': 'Ver los títulos del género {name}',
  // Dos frases porque son dos destinos: la de arriba mira el catálogo local y
  // ésta, con el `#`, todo lo que AniList tiene de ese género. Un lector de
  // pantalla tiene que poder distinguirlas.
  'detail.genreLinkAnilist': 'Ver todo lo que AniList tiene de {name}',
  'detail.studioLink': 'Ver los títulos de {name}',
  'detail.episodes': 'Episodios',
  'detail.episode': 'Episodio {number}',
  // Con total y sin él, porque el proveedor no siempre dice de cuántos: un «de 26»
  // inventado es peor que sólo el número.
  'detail.episodeOf': 'Episodio {number} de {total}',
  'detail.episode.watched': 'visto',
  'detail.episode.progress': 'Visto al {percent} %',
  'detail.episodes.loading': 'Cargando los episodios…',
  'detail.episodes.error': 'No se pudieron cargar los episodios.',
  // Los mandos de la lista por páginas. El rótulo de las flechas es también su
  // nombre accesible: son botones con texto, no iconos.
  'detail.page.previous': 'Página anterior',
  'detail.page.next': 'Página siguiente',
  // El botón enseña la palabra corta y se anuncia con la larga: «Anterior» solo
  // cabe en un renglón con los demás mandos, y «Página anterior» sigue siendo lo
  // que oye quien no ve el botón.
  'detail.page.previousShort': 'Anterior',
  'detail.page.nextShort': 'Siguiente',
  'detail.page.label': 'Página {page}',
  'detail.latest': 'Último episodio',
  'detail.latest.error': 'No se pudo abrir el último episodio.',
  'detail.latest.failed': 'No se pudo abrir el último episodio: {message}',
  // El salto por número pregunta al servidor: si contesta que no está, se dice
  // eso y no un error, porque no hay ningún fallo. Cuando sí falla —el plugin real
  // contesta 502 con el motivo, porque no puede construir un 404—, el texto del
  // servidor se enseña dentro del aviso: es lo único que explica qué pasó.
  'detail.jump.notFound': 'El episodio {number} no está en este título.',
  'detail.jump.failed': 'No se pudo buscar el episodio: {message}',
  'detail.window.previous': 'Anteriores',
  'detail.window.next': 'Siguientes',
  'detail.window.range': 'Episodios {from}–{to}',
  // «Episodio» y no «Ir al episodio»: el campo va en la barra de mandos y el
  // rótulo largo empujaba el último episodio a un segundo renglón. El botón de
  // al lado ya dice «Ir», así que el gesto se lee igual.
  'detail.window.jump': 'Episodio',
  'detail.window.go': 'Ir',
  'detail.window.watched': '{seen} de {total} vistos',
  'detail.mode.sub': 'subtitulado',
  'detail.mode.dub': 'doblado',
  'detail.mode.raw': 'original',
  'detail.modes': 'Modos disponibles',
  'detail.modeUnavailable': 'Este proveedor no ofrece {mode}.',
  // La serie entera como objetivo de descarga. La respuesta cuenta capítulos
  // sobre la lista que el proveedor dio ahora; el texto no promete el futuro.
  'detail.download.title': 'Descargas',
  'detail.download.series': 'Descargar la serie',
  'detail.download.movie': 'Descargar la película',
  'detail.download.audio': 'Audio de la descarga',
  'detail.download.sending': 'Apuntando los capítulos…',
  'detail.download.queued': '{pending} de {episodes} capítulos en cola. Se descargan en orden.',
  'detail.download.done': 'Ya está descargada.',
  'detail.download.empty': 'Este título no tiene capítulos que descargar.',
  'detail.download.partial': '{complete} de {episodes} capítulos descargados.',
  'detail.download.failed': 'No se pudo apuntar la serie: {message}',
  'detail.download.library': 'Ver la biblioteca',
  'detail.sources': 'También en',
  'detail.sourcesItem': '{title} en {provider}',
  'detail.noEpisodes': 'Este título no tiene episodios todavía.',
  // Una película no tiene capítulos: su bloque se titula por lo que es —no
  // «Episodios»— y ofrece verla en vez de numerar un «Episodio 1» que nadie puede
  // elegir. Los textos de carga y error van aparte por lo mismo: decir que se
  // están cargando episodios es anunciar algo que no existe.
  'detail.movie': 'Película',
  'detail.movie.watch': 'Ver película',
  'detail.movie.loading': 'Cargando la película…',
  'detail.movie.error': 'No se pudo cargar la película.',
  'detail.movie.missing': 'Esta película no tiene nada que reproducir todavía.',
  'detail.favorite.add': 'Añadir a favoritos',
  'detail.favorite.remove': 'Quitar de favoritos',
  // La marca es de la **obra**, no del episodio: el rótulo no menciona capítulos
  // porque vale igual para una película, y «ya visto» es lo que el botón deja dicho.
  'detail.watched.add': 'Marcar como visto',
  'detail.watched.remove': 'Quitar de vistos',
  // Y la tercera marca, con el mismo criterio: es de la obra y no menciona
  // episodios. «Quiero verla» es lo que el botón deja dicho, y el rótulo dice el
  // estado en el que está para que un lector de pantalla lo oiga igual que se ve.
  'detail.planToWatch.add': 'Quiero verla',
  'detail.planToWatch.remove': 'Quitar de quiero ver',
  'detail.loading': 'Cargando la ficha…',
  'detail.notFound': 'Ese título no está en el proveedor.',
  /*
   * La carga de la ficha: el aviso de lentitud y la tarjeta de error.
   *
   * Son textos de estado, no de la obra: el título del error sólo dice qué pasó y
   * el cuerpo qué se puede hacer. El nombre del proveedor va aparte porque es el
   * dato que dice de quién es la culpa —y a quién hay que probar—.
   */
  'detail.slow': 'Está tardando más de lo normal…',
  'detail.error.title': 'No se pudo cargar la ficha',
  'detail.error.body': 'El proveedor no respondió a tiempo. Puedes reintentar o volver atrás.',
  'detail.error.provider': 'Proveedor: {provider}',
  'detail.error.back': 'Volver',
  /*
   * El botón que sale cuando la obra no está en el proveedor que se pidió, pero
   * sí en otro. El nombre del proveedor va dentro porque el botón **es** la
   * elección de la fuente: «Probar con jkanime» no dice nada, «Probar con
   * AnimeAV1» sí.
   */
  'detail.error.tryOther': 'Probar con {provider}',
  'detail.notFound.title': 'No se encontró la ficha',
  'detail.related.year': 'Año {year}',
  // El rail mezcla lo que la base conoce con lo que declara AniList, así que el
  // vacío lo dice de las dos procedencias: «no hay más en el catálogo local» a
  // secas sería mentira desde que la sección también mira fuera.
  'detail.related.none': 'No hay más entregas de esta saga: ni en el catálogo local ni en AniList.',
  'detail.related.seasons': 'Temporadas',
  // Tres grupos por tipo de entrega y no dos: el OVA y el especial no son una
  // película, y mezclarlos en «Películas y especiales» es lo que hacía que una
  // franquicia con dos OVA pareciera tener dos películas.
  'detail.related.movies': 'Películas',
  'detail.related.ova': 'OVA',
  'detail.related.franchise': 'Más de esta franquicia',
  'detail.related.current': 'viendo',
  // La atribución de las filas que no son de la base: el rail las mezcla y quien
  // lo lee tiene que poder saber de quién es el dato.
  'detail.related.anilist': 'Incluye lo que AniList relaciona con esta obra.',
  // El motivo de cada relación. Los ocho tipos son los que la frontera deja pasar
  // (`ANILIST_RELATIONS`, en core) y el mapa de `relacion.ts` está atado a ellos:
  // uno nuevo sin texto aquí no compila.
  'detail.relation.sequel': 'Secuela',
  'detail.relation.prequel': 'Precuela',
  'detail.relation.parent': 'Obra principal',
  'detail.relation.sideStory': 'Historia paralela',
  'detail.relation.spinOff': 'Spin-off',
  'detail.relation.alternative': 'Versión alternativa',
  'detail.relation.summary': 'Resumen',
  'detail.relation.special': 'Especial',
  'detail.season': 'Temporada {number}',
  'detail.season.count': '{count} episodios',
  'detail.seasons': 'Temporadas',

  /*
    La guía: un recorrido por pantalla y los avisos de novedad. Los textos viven
    aquí y no en `guia.ts` para que el catálogo siga siendo la única lista de lo
    que se lee en pantalla. El progreso usa las marcas de driver.js —dobles
    llaves— porque las sustituye él; `translate` sin parámetros las deja
    intactas.
  */
  'guia.abrirPantalla': 'Ver el tutorial de {pantalla}',
  'guia.cerrar': 'Cerrar la guía',
  'guia.siguiente': 'Siguiente',
  'guia.anterior': 'Anterior',
  'guia.listo': 'Listo',
  // El mando que corta el recorrido sin recorrer los pasos que quedan. Dice
  // «tutorial» y no «guía» porque lo que se omite es este recorrido, no la guía
  // entera: para eso está «Omitir todos los tutoriales» en Ajustes.
  'guia.omitir': 'Omitir tutorial',
  // La otra salida: no este recorrido, todos. Va en el primer paso y en el aviso
  // de primer arranque, con las mismas palabras en los dos sitios.
  'guia.omitirTodos': 'Ya conozco cómo funciona',
  'guia.omitirTodos.ayuda':
    'Omite todos los tutoriales, también los de las pantallas que aún no has abierto.',
  'guia.entendido': 'Entendido',
  'guia.progreso': '{{current}} de {{total}}',

  // El nombre de cada sección, para el «?» y para la lista de Ajustes.
  'guia.recorrido.inicio': 'Inicio',
  'guia.recorrido.buscar': 'Buscar',
  'guia.recorrido.biblioteca': 'Biblioteca',
  'guia.recorrido.perfil': 'Perfil',
  'guia.recorrido.historial': 'Historial',
  'guia.recorrido.ajustes': 'Ajustes',
  'guia.recorrido.ficha': 'Ficha',
  'guia.recorrido.reproductor': 'Reproductor',

  'guia.inicio.bienvenida.titulo': 'Bienvenido a RoNa',
  'guia.inicio.bienvenida.cuerpo':
    'Cada pantalla tiene su tutorial; éste es el de Inicio. El «?» de la cabecera repite el de donde estés.',
  'guia.inicio.cabecera.titulo': 'Aquí te mueves',
  'guia.inicio.cabecera.cuerpo':
    'Inicio, Buscar, Perfil, Biblioteca y Ajustes. Cada destino tiene su propio tutorial.',
  'guia.inicio.tipo.titulo': 'Series o películas',
  'guia.inicio.tipo.cuerpo':
    'El filtro de formato cambia la lista: la vitrina, la búsqueda y el motor lo respetan.',
  'guia.inicio.destacado.titulo': 'La vitrina',
  'guia.inicio.destacado.cuerpo': 'El motor elige el destacado con lo que buscas y ves.',
  'guia.inicio.continuar.titulo': 'Retoma donde lo dejaste',
  'guia.inicio.continuar.cuerpo':
    '«Continuar viendo» guarda el minuto de cada episodio. Aparece cuando hay algo a medias.',
  'guia.inicio.recomendado.titulo': 'Recomendado para ti',
  'guia.inicio.recomendado.cuerpo':
    'Cada pieza lleva su nota y su motivo: la razón se lee sin abrir la ficha.',

  'guia.buscar.bienvenida.titulo': 'Buscar',
  'guia.buscar.bienvenida.cuerpo':
    'Una consulta, todos tus proveedores y AniList. Los resultados llegan según contestan.',
  'guia.buscar.campo.titulo': 'El campo',
  'guia.buscar.campo.cuerpo':
    'Escribe un título. El filtro de formato de arriba decide si buscas series, películas o todo.',
  'guia.buscar.estado.titulo': 'Qué llegó',
  'guia.buscar.estado.cuerpo':
    'Esta línea dice cuántos resultados hay y de cuántos proveedores, sin contar dos veces el mismo título.',

  'guia.biblioteca.bienvenida.titulo': 'Tu biblioteca',
  'guia.biblioteca.bienvenida.cuerpo':
    'Lo que descargas vive aquí, en tu equipo, y se reproduce sin red.',
  'guia.biblioteca.resumen.titulo': 'El resumen',
  'guia.biblioteca.resumen.cuerpo':
    'Cuántos títulos, cuántos episodios y cuánto ocupan. Se cuenta de la base, no de una copia.',
  'guia.biblioteca.coleccion.titulo': 'La estantería',
  'guia.biblioteca.coleccion.cuerpo':
    'Cada serie con sus episodios. Elige una para ver el detalle y borrar lo que ya no quieras.',
  'guia.biblioteca.ajustes.titulo': 'El espacio y la carpeta',
  'guia.biblioteca.ajustes.cuerpo':
    'Aquí se ve el disco libre y se cambia la carpeta de descargas.',

  'guia.perfil.bienvenida.titulo': 'Tu perfil',
  'guia.perfil.bienvenida.cuerpo':
    'Tus listas y tu historial. No hay cuentas: es lo que este equipo guarda de ti.',
  'guia.perfil.listas.titulo': 'Tus listas',
  'guia.perfil.listas.cuerpo':
    'Favoritos, ya vistos y lo que quieres ver. Se marcan desde la ficha de cada título.',
  'guia.perfil.historial.titulo': 'El historial',
  'guia.perfil.historial.cuerpo':
    'Lo último que reprodujiste, en orden. «Ver todo» abre el historial completo por páginas.',

  'guia.historial.bienvenida.titulo': 'El historial',
  'guia.historial.bienvenida.cuerpo':
    'Cada visionado, con su episodio y su minuto. Es la materia con la que el motor recomienda.',
  'guia.historial.lista.titulo': 'Lo que viste',
  'guia.historial.lista.cuerpo': 'Una fila por visionado, la más reciente primero.',
  'guia.historial.paginas.titulo': 'Las páginas',
  'guia.historial.paginas.cuerpo': 'El historial se pagina: cada página pide sólo lo que enseña.',

  'guia.ajustesRecorrido.bienvenida.titulo': 'Ajustes',
  'guia.ajustesRecorrido.bienvenida.cuerpo':
    'Lo que hace funcionar la aplicación: proveedores, tema y esta guía.',
  'guia.ajustesRecorrido.proveedores.titulo': 'Los proveedores',
  'guia.ajustesRecorrido.proveedores.cuerpo':
    'Sin un proveedor no hay nada que ver. Aquí se registran, se activan y se ordenan.',
  'guia.ajustesRecorrido.tema.titulo': 'El tema',
  'guia.ajustesRecorrido.tema.cuerpo':
    'Oscuro, claro o el del sistema. El cambio se aplica a toda la aplicación.',
  'guia.ajustesRecorrido.guia.titulo': 'La guía',
  'guia.ajustesRecorrido.guia.cuerpo':
    'Desde aquí se repite cualquier tutorial y se devuelven a la lista los avisos descartados.',

  'guia.ficha.bienvenida.titulo': 'La ficha',
  'guia.ficha.bienvenida.cuerpo':
    'Todo lo de una obra en una pantalla: qué es, dónde verla y cómo.',
  'guia.ficha.acciones.titulo': 'Guarda, marca, apunta',
  'guia.ficha.acciones.cuerpo':
    'Favorito, ya visto y quiero ver. Tres listas independientes, con estado inmediato.',
  'guia.ficha.modos.titulo': 'Sub o doblado',
  'guia.ficha.modos.cuerpo':
    'El modo con el que se reproduce. Si una fuente no lo tiene, se dice en el botón.',
  'guia.ficha.episodios.titulo': 'Los episodios',
  'guia.ficha.episodios.cuerpo':
    'La lista completa, por temporadas. Al elegir uno se abre el reproductor.',

  'guia.reproductor.bienvenida.titulo': 'El reproductor',
  'guia.reproductor.bienvenida.cuerpo':
    'El video manda. Los mandos están debajo y la lista de episodios al lado.',
  'guia.reproductor.video.titulo': 'El video',
  'guia.reproductor.video.cuerpo':
    'Se reproduce en la página o en mpv, si está instalado. El progreso se guarda solo.',
  'guia.reproductor.mandos.titulo': 'El episodio de al lado',
  'guia.reproductor.mandos.cuerpo':
    'Las flechas saltan al anterior o al siguiente sin volver a la ficha; a la derecha se cambia el audio.',
  'guia.reproductor.episodios.titulo': 'La lista, al lado',
  'guia.reproductor.episodios.cuerpo':
    'Cambia de episodio sin salir de la reproducción. La lista pide sus páginas sola.',

  'guia.aviso.biblioteca.titulo': 'Nuevo: descargas',
  'guia.aviso.biblioteca.cuerpo':
    'Manda un episodio a la biblioteca y se queda en tu equipo. Se reproduce desde ahí, sin red.',

  'guia.ajustes.titulo': 'Guía',
  'guia.ajustes.cuerpo':
    'Cada pantalla tiene su tutorial y sale solo la primera vez. Repítelo aquí o con el «?» de la cabecera.',
  'guia.ajustes.secciones': 'Repetir un tutorial',
  // El interruptor global. «Tutoriales» nombra el grupo; los dos botones son el
  // estado, con `aria-pressed`, como el tema y el contenido para adultos.
  'guia.ajustes.interruptor': 'Tutoriales',
  'guia.ajustes.mostrar': 'Mostrar tutoriales',
  'guia.ajustes.ocultar': 'Ocultar tutoriales',
  'guia.ajustes.interruptor.ayuda':
    'Con los tutoriales ocultos no sale ninguno, tampoco en una pantalla nueva. Los que ya viste no se pierden: se repiten desde la lista de arriba.',
  'guia.ajustes.omitirTodos': 'Omitir todos los tutoriales',
  'guia.ajustes.reiniciar': 'Reiniciar tutoriales',
  'guia.ajustes.omitir.ayuda':
    'Los da todos por vistos sin preguntar: no se borra nada y se pueden repetir desde esta misma lista.',
  'guia.ajustes.reiniciar.ayuda':
    'Vuelven a salir todos, como en la primera visita. Los avisos ya descartados no vuelven: para ésos está el botón de abajo.',
  'guia.ajustes.avisos': 'Mostrar los avisos otra vez',

  /*
   * La sala de visionado.
   *
   * Sólo se comparte estado: qué se ve y por dónde va. Los textos no prometen
   * vídeo compartido y lo dejan dicho en el aviso de privacidad, que es la
   * promesa que la sala no puede romper. El tono es el del resto: directo, sin
   * vender nada.
   */
  'party.open': 'Ver juntos',
  'party.bar.title': 'En sala',
  'party.bar.movie': 'Película',
  'party.bar.episode': 'Episodio {episode}',
  'party.bar.episodeSeason': 'Temporada {season} · Episodio {episode}',
  'party.bar.hostControls': 'El anfitrión controla la reproducción.',
  'party.bar.sync.ok': 'Sincronizado',
  'party.bar.sync.adjusting': 'Ajustando',
  'party.bar.sync.drift': 'Desincronizado',
  'party.bar.sync.unknown': 'Midiendo…',
  'party.bar.drift': '{seconds} s de desfase',
  'party.bar.connecting': 'Conectando con la sala…',
  'party.bar.hostReady': 'Coordinando la sala.',
  'party.bar.guestReady': 'Conectado a la sala.',
  'party.bar.error': 'Sin conexión con la sala.',
  'party.bar.closed': 'Sala cerrada.',
  'party.panel.title': 'Sala de visionado',
  'party.panel.close': 'Cerrar',
  'party.panel.tab.host': 'Crear sala',
  'party.panel.tab.guest': 'Unirse',
  'party.panel.hostIntro':
    'Abre una sala en esta instancia y pasa el código a quien vaya a verla contigo.',
  'party.panel.hostWarning':
    'Esto abre un puerto en tu red local mientras dure la sala. Sin TLS, el código viaja sin cifrar. Cierra la sala al terminar.',
  'party.panel.privacy':
    'Sólo se comparte qué se está viendo y por dónde va: nunca el vídeo, el ticket ni la dirección de la fuente. Cada uno reproduce desde su instancia.',
  'party.panel.noMedia':
    'Para abrir una sala hay que estar viendo un episodio. Espera a que cargue y vuelve a abrir este panel.',
  'party.panel.create': 'Crear sala',
  'party.panel.creating': 'Creando…',
  'party.panel.joinIntro': 'Escribe la dirección del anfitrión y el código que te dio.',
  'party.panel.address': 'Dirección del anfitrión',
  'party.panel.addressHint': '192.168.1.5:7717',
  'party.panel.code': 'Código de la sala',
  'party.panel.codeHint': 'XXXX-XXXX-XXXX-XXXX',
  'party.panel.name': 'Tu nombre',
  'party.panel.nameHint': 'Cómo te verán en la sala',
  'party.panel.join': 'Unirse',
  'party.panel.joining': 'Entrando…',
  'party.panel.roomCode': 'Código',
  'party.panel.copy': 'Copiar',
  'party.panel.copyCode': 'Copiar el código',
  'party.panel.copyUrl': 'Copiar la dirección {url}',
  'party.panel.copied': 'Copiado.',
  'party.panel.copyFailed': 'No se pudo copiar. Selecciona el texto a mano.',
  'party.panel.addresses': 'Direcciones para invitar',
  'party.panel.noUrls':
    'No se pudieron leer las direcciones de esta instancia. Usa la que aparece en la barra del navegador.',
  'party.panel.roster': 'En la sala',
  'party.panel.leave': 'Salir de la sala',
  'party.panel.closeRoom': 'Cerrar la sala',
  'party.roster.host': 'Anfitrión',
  'party.roster.you': 'tú',
  'party.roster.ready': 'listo',
  'party.roster.buffering': 'almacenando',
  'party.roster.waiting': 'conectando',
  'party.error.address': 'La dirección del anfitrión no vale. Escribe algo como 192.168.1.5:7717.',
  'party.error.code': 'El código no vale: son dieciséis caracteres, en grupos de cuatro.',
  'party.error.name': 'Escribe un nombre para que te vean en la sala.',
  'party.error.unauthorized':
    'La sesión de este navegador no vale. Entra por la dirección de arranque.',
  'party.error.notFound': 'Esa sala no existe o el código no es el suyo.',
  'party.error.full': 'La sala está llena.',
  'party.error.rateLimited': 'Demasiados intentos. Espera un minuto y vuelve a probar.',
  'party.error.hostUnreachable':
    'No se pudo hablar con el anfitrión. Comprueba que siga abierto y en la misma red.',
  'party.error.network': 'No se pudo hablar con el servidor local.',
  'party.error.shape': 'El servidor contestó algo que la interfaz no entiende.',
  'party.error.server': 'El servidor no pudo completar la operación.',
  'party.error.roomClosed': 'La sala se cerró.',
  'party.error.generic': 'Algo falló en la sala.',

  /*
   * La encuesta de gustos.
   *
   * Es opcional y se puede omitir en cualquier paso, así que el texto no puede
   * venderla como un trámite. Los pasos se numeran y la barra dice el porcentaje
   * en palabras para quien no ve la barra.
   */
  'taste.eyebrow': 'Tus gustos',
  'taste.title': '¿Qué te gusta ver?',
  'taste.lead':
    'Cinco pasos cortos para que el motor sepa por dónde empezar. Puedes omitirlo cuando quieras y cambiarlo luego desde tu perfil.',
  'taste.step': 'Paso {current} de {total}',
  'taste.progress': 'Llevas el {percent} % de la encuesta',
  'taste.back': 'Atrás',
  'taste.next': 'Siguiente',
  'taste.finish': 'Guardar mis gustos',
  'taste.saving': 'Guardando…',
  'taste.skip': 'Omitir',
  'taste.loading': 'Cargando tus gustos…',
  'taste.error': 'No se pudieron guardar tus gustos. Inténtalo otra vez.',
  'taste.step.genres.title': 'Géneros que te gustan',
  'taste.step.genres.hint':
    'Marca los que te llamen. Con el botón de prohibido de cada tarjeta dices cuáles no quieres ver.',
  'taste.genres.likedTag': 'Te gusta',
  'taste.genres.excludedTag': 'No quieres verlo',
  'taste.genres.noneTag': 'Sin marcar',
  'taste.genres.excludeOne': 'No quiero ver {genre}',
  'taste.step.titles.title': 'Animes que ya te gustaron',
  'taste.step.titles.hint':
    'Es la señal más fuerte: con uno o dos que marques ya se pueden recomendar cosas parecidas.',
  'taste.titles.loading': 'Buscando títulos en tu catálogo…',
  'taste.titles.empty':
    'Todavía no hay títulos en tu catálogo. Puedes seguir y marcar este paso más adelante desde tu perfil.',
  'taste.titles.selectOne': 'Marcar «{title}» como favorito',
  'taste.titles.selectedOne': 'Quitar «{title}» de tus favoritos',
  'taste.step.format.title': '¿Cómo prefieres verlo?',
  'taste.step.format.hint': 'No oculta nada: ordena lo que ya hay.',
  'taste.format.long': 'Series largas',
  'taste.format.long.hint': 'Muchos episodios para acompañar durante semanas.',
  'taste.format.short': 'Temporadas cortas',
  'taste.format.short.hint': 'Una historia que se cierra en pocos capítulos.',
  'taste.format.movies': 'Películas',
  'taste.format.movies.hint': 'Una sola sesión, principio y final.',
  'taste.step.tone.title': '¿Qué tono buscas?',
  'taste.step.tone.hint': 'El tono se deduce de los géneros de cada título.',
  'taste.tone.dark': 'Oscuro y serio',
  'taste.tone.dark.hint': 'Tensión, misterio, decisiones difíciles.',
  'taste.tone.light': 'Ligero y divertido',
  'taste.tone.light.hint': 'Comedia, cotidianeidad, algo que se ve sin pesar.',
  'taste.tone.emotional': 'Emotivo',
  'taste.tone.emotional.hint': 'Drama, romance, música; historias que se sienten.',
  'taste.step.extras.title': 'Los últimos detalles',
  'taste.step.extras.hint': 'Los dos son opcionales. Si te da igual, déjalos sin marcar.',
  'taste.extras.audio': 'Idioma',
  'taste.audio.sub': 'Subtitulado',
  'taste.audio.dub': 'Doblado',
  'taste.audio.either': 'Me da igual',
  'taste.extras.catalog': 'Catálogo',
  'taste.catalog.airing': 'Emisión actual',
  'taste.catalog.classic': 'Clásicos',
  'taste.catalog.either': 'Me da igual',
  'taste.invite.title': '¿Quieres recomendaciones a tu gusto?',
  'taste.invite.body': 'Son 30 segundos y puedes omitirlo cuando quieras.',
  'taste.invite.open': 'Empezar la encuesta',
  'taste.invite.later': 'Ahora no',
  'taste.profile.title': 'Tus gustos',
  'taste.profile.meta': 'Lo que el motor usa para empezar',
  'taste.profile.body':
    'Puedes cambiar los géneros que te gustan, los que no quieres ver y los títulos que marcaste. La encuesta se reabre con lo que ya habías contestado.',
  'taste.profile.open': 'Ajustar mis gustos',
  'taste.profile.openShort': 'Ajustar',
  'home.tasteRow.title': 'Porque te gusta {genre}',
  'home.tasteRow.meta': 'Elegido por tus gustos',
  'home.tasteRow.reason': 'Coincide con {genre}, un género que elegiste.',

  'notFound.title': 'Esa ruta no existe',
  'notFound.body': 'La dirección {path} no corresponde a ninguna pantalla.',
  'notFound.back': 'Volver al inicio',
}
