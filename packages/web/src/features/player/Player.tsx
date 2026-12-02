/**
 * Reproductor de la página.
 *
 * Usa el `<video>` del navegador y `hls.js` sólo cuando la fuente es HLS. Los
 * controles son propios porque los del navegador no se pueden atar a los atajos
 * del spec ni anunciarse por `aria-live`, pero **el elemento sigue siendo un
 * `<video>`**: sin `controls`, con controles nuestros, y con el teclado como
 * camino principal.
 *
 * La región `aria-live` es `polite` y no `assertive`: el estado del reproductor
 * cambia constantemente, y una región que interrumpe cada segundo hace que la
 * página sea inservible con un lector de pantalla.
 *
 * **Aquí no se guarda estado**: cada pieza con nombre tiene el suyo. El medio y
 * los avisos están en `usePlayer`; los gestos y la referencia del elemento en
 * `usePlayerGestos`; el menú, la ayuda y la pantalla completa en
 * `usePlayerAjustes`; el modo extendido en `usePlayerExtendido`; los mandos y el
 * ancho de la ventana en `usePlayerMandos`; el aparato —puntero y postura— en
 * `useDispositivo`; el arrastre de la barra en `usePlayerBarra`; los subtítulos en
 * `usePlayerSubtitulos`; los controles del sistema en `useMediaSession`; y el teclado
 * en `usePlayerTeclado`, con sus
 * decisiones puras en `player-teclas` y `controls`.
 * Lo que se salta —el intervalo, el destino y el margen— lo decide la pantalla;
 * aquí sólo se ejecuta y se recuerda qué intervalos ya se saltaron, que es
 * memoria de la visita y no estado que se pinte. El marcado se reparte entre
 * `PlayerFrame` —el video y sus capas—, `PlayerSkip` —el botón de saltar—,
 * `PlayerSeekBar` —el carril con sus marcas— y `PlayerButtons` —la fila de
 * mandos—, y este archivo compone y elige qué se ve, igual que `WatchPage`.
 */

import { DEFAULT_LOCALE } from '@rona/core/i18n'
import { Airplay, Cast, PictureInPicture2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../i18n'
import { segundosPorDelante } from './buffering'
import { useCastControl } from './cast/useCastControl'
import { useRemotePlayback } from './cast/useRemotePlayback'
import {
  etiquetaVelocidad,
  needsHls,
  type PlayerAction,
  volumeFromPercent,
  volumePercent,
} from './controls'
import {
  IconoAjustes,
  IconoAtras,
  IconoAutoplay,
  IconoPausar,
  IconoReproducir,
  IconoSilencio,
  IconoVolumen,
} from './icons'
import { PlayerButtons } from './PlayerButtons'
import { PlayerErrorNotice } from './PlayerErrorNotice'
import { PlayerFrame } from './PlayerFrame'
import { PlayerSeekBar } from './PlayerSeekBar'
import { PlayerShortcuts } from './PlayerShortcuts'
import { PlayerSkipButton } from './PlayerSkip'
import { raizDeLaAplicacion, sigueEnPantallaDeReproduccion } from './pantalla-completa'
import type { PlayerProps } from './player-props'
import {
  almacenLocal,
  guardarVelocidad,
  leerVelocidad,
  VELOCIDADES,
  type Velocidad,
} from './storage'
import { useCompatPaint } from './useCompatPaint'
import { useConexion } from './useConexion'
import { usePaisaje, usePunteroGrueso } from './useDispositivo'
import { useMediaSession } from './useMediaSession'
import { usePictureInPicture } from './usePictureInPicture'
import { usePlayer } from './usePlayer'
import { usePlayerAjustes } from './usePlayerAjustes'
import { usePlayerBarra } from './usePlayerBarra'
import { usePlayerExtendido } from './usePlayerExtendido'
import { usePlayerGestos } from './usePlayerGestos'
import { usePlayerMandos } from './usePlayerMandos'
import { usePlayerSubtitulos } from './usePlayerSubtitulos'
import { usePlayerTeclado } from './usePlayerTeclado'
import { useResolvedTracks } from './useResolvedTracks'

export type { PlayerProps, PlayerSkip } from './player-props'

export function Player(props: PlayerProps): ReactNode {
  /**
   * El escenario del reproductor.
   *
   * Contiene el marco —el video con sus capas y el botón de saltar— **y** la
   * banda de mandos. El navegador no pinta nada que quede fuera del elemento a
   * pantalla completa, así que pedirla sobre el marco dejaba fuera la barra, los
   * botones y el propio mando de salir.
   *
   * La pantalla completa no la ocupa él, sino la raíz de la aplicación: el
   * escenario se desmonta con cada episodio y el navegador quitaría la pantalla
   * completa al pasar al siguiente. La raíz no se desmonta nunca, así que la
   * conserva; aquí sólo se enciende el atributo que deja el video a pantalla
   * completa mientras dura.
   */
  const escenario = useRef<HTMLDivElement | null>(null)
  const objetivoPantalla = useCallback(() => escenario.current, [])

  /**
   * La pantalla completa del reproductor.
   *
   * Se pide sobre la raíz —que sobrevive al episodio— y no sobre el escenario.
   * El atributo `data-pantalla` es lo que la hoja lee para esconder el resto de
   * la página: se enciende antes de pedirla, para que el primer fotograma a
   * pantalla completa ya sea el del reproductor, y se apaga si el navegador la
   * rechaza o se sale con `Esc`.
   */
  const marcarPantalla = useCallback((activa: boolean) => {
    const raiz = raizDeLaAplicacion()
    if (raiz === null) return

    if (activa) raiz.dataset.pantalla = 'true'
    else delete raiz.dataset.pantalla
  }, [])

  const alternarPantalla = useCallback(() => {
    if (typeof document === 'undefined') return

    if (document.fullscreenElement !== null) {
      void document.exitFullscreen?.()

      return
    }

    // Sin raíz —un montaje que no es la aplicación— se pide sobre el escenario,
    // que es lo que se hacía antes.
    const objetivo = raizDeLaAplicacion() ?? escenario.current
    if (objetivo === null) return

    marcarPantalla(true)
    const peticion = objetivo.requestFullscreen?.()

    if (peticion === undefined) {
      marcarPantalla(false)

      return
    }

    void peticion.catch(() => marcarPantalla(false))
  }, [marcarPantalla])

  /**
   * El marco: la caja que mide el video.
   *
   * Su ancho decide qué mandos existen —el volumen se muda al menú cuando la
   * fila no cabe—, así que se observa aparte del escenario. Aquí viven también
   * las capas que se ven sobre la imagen.
   */
  const marco = useRef<HTMLDivElement | null>(null)

  /**
   * El aparato, que decide qué mandos existen.
   *
   * En táctil sobran los mandos de escritorio —mpv, el teclado, el volumen del
   * elemento, el modo extendido manual— porque el aparato ya trae su volumen y no
   * tiene teclado. Y tumbado, el reproductor ocupa la pantalla solo: pedirle la
   * pantalla completa al navegador en un giro no se puede —exige un gesto—, así
   * que lo resuelve el mismo modo extendido que ya era CSS.
   */
  const tactil = usePunteroGrueso()
  const paisaje = usePaisaje()
  const enLinea = useConexion()

  /**
   * La velocidad, en estado y en el almacén del navegador.
   *
   * El estado es lo que pinta qué opción está marcada; el almacén es lo que
   * hace que siga elegida al volver. El elemento lo toca `usePlayer`, que
   * vuelve a aplicarla al montar cada fuente.
   */
  const [velocidad, setVelocidad] = useState<Velocidad>(() => leerVelocidad(almacenLocal()))

  // Los avisos de reproducción, pausa y avance salen de los eventos del propio
  // elemento, no del render: llamarlos al pintar los dispararía en cada vuelta.
  const { state, videoRef, act, seekTo, setVolume, setRate, hlsTracks, pickHlsTrack, retry } =
    usePlayer({
      url: props.url,
      kind: props.kind,
      ...(props.onPlay === undefined ? {} : { onPlay: props.onPlay }),
      ...(props.onPause === undefined ? {} : { onPause: props.onPause }),
      ...(props.onProgress === undefined ? {} : { onProgress: props.onProgress }),
      ...(props.onDuration === undefined ? {} : { onDuration: props.onDuration }),
      ...(props.onEnded === undefined ? {} : { onEnded: props.onEnded }),
      ...(props.startAtS === undefined ? {} : { startAtS: props.startAtS }),
      ...(props.renovarFuente === undefined ? {} : { renovarFuente: props.renovarFuente }),
      ...(props.autoStart === undefined ? {} : { autoStart: props.autoStart }),
      rate: velocidad,
      fullscreenTarget: objetivoPantalla,
    })
  const pistas = props.tracks ?? []
  const pistasResueltas = useResolvedTracks(pistas)
  const intervalos = props.intervals ?? []

  /**
   * La emisión, cuando la hay.
   *
   * El reproductor local sigue montado —es quien tiene el `<video>` y el
   * historial—, pero mientras hay cast los valores que se pintan y los mandos
   * salen del receptor. El ticket que se manda es el que el reproductor ya está
   * usando, no una URL nueva.
   */
  const cast = useCastControl({
    url: props.url,
    kind: props.kind === 'hls' ? 'hls' : 'file',
    ...(props.title === undefined ? {} : { title: props.title }),
    ...(props.poster === undefined ? {} : { poster: props.poster }),
    positionS: state.positionS,
    tracks: pistas,
  })

  /**
   * AirPlay: el mismo contrato que el cast, por la puerta de Safari.
   *
   * No pide `chrome.cast`: crea un `<video>` oculto con la URL absoluta de la
   * sesión y le pide al sistema que lo saque. El mando sólo existe si el
   * navegador tiene `remote` o la puerta de WebKit **y** el servidor puede
   * emitir; con una de las dos en falta, no hay nada que ofrecer.
   */
  const airplay = useRemotePlayback({
    url: props.url,
    kind: props.kind === 'hls' ? 'hls' : 'file',
    ...(props.title === undefined ? {} : { title: props.title }),
    ...(props.poster === undefined ? {} : { poster: props.poster }),
    positionS: state.positionS,
    tracks: pistas,
  })

  // Una sola salida manda: si hay emisión por Cast, el mando de AirPlay no se
  // pinta, y al revés. Dos avisos a la vez serían dos verdades sobre la misma
  // pantalla.
  const emisor =
    cast.conectado && cast.sesion !== undefined
      ? cast
      : airplay.conectado && airplay.sesion !== undefined
        ? airplay
        : undefined
  const enCast = emisor !== undefined
  const estadoEmisor = emisor?.estado
  const sesionEmisora = emisor?.sesion
  const reproduciendo = estadoEmisor?.playing ?? state.playing
  const posicionActual = estadoEmisor?.positionS ?? state.positionS
  const duracionActual = estadoEmisor?.durationS ?? state.durationS
  const volumenActual = estadoEmisor?.volume ?? state.volume
  const silenciadoActual = estadoEmisor?.muted ?? state.muted

  const seekToConCast = useCallback(
    (destino: number) => {
      if (sesionEmisora !== undefined) sesionEmisora.seekTo(destino)
      else seekTo(destino)
    },
    [seekTo, sesionEmisora],
  )

  const setVolumeConCast = useCallback(
    (valor: number) => {
      if (sesionEmisora !== undefined) sesionEmisora.setVolume(valor)
      else setVolume(valor)
    },
    [setVolume, sesionEmisora],
  )

  /**
   * Los gestos y las teclas del reproductor, con el mismo destino que los
   * mandos. Cuando hay cast, el video local no se toca: se manda al receptor.
   */
  const actConCast = useCallback(
    (accion: PlayerAction) => {
      // La pantalla completa no es del elemento: se pide sobre el contenedor que
      // sobrevive a los episodios, y eso se resuelve antes de tocar el medio.
      if (accion === 'fullscreen') {
        alternarPantalla()

        return
      }

      if (sesionEmisora === undefined || estadoEmisor === undefined) {
        act(accion)

        return
      }

      switch (accion) {
        case 'toggle':
          sesionEmisora.toggle()
          break
        case 'forward':
          sesionEmisora.seekTo(estadoEmisor.positionS + 10)
          break
        case 'back':
          sesionEmisora.seekTo(Math.max(0, estadoEmisor.positionS - 10))
          break
        case 'volume-up':
          sesionEmisora.setVolume(estadoEmisor.volume + 0.1)
          break
        case 'volume-down':
          sesionEmisora.setVolume(estadoEmisor.volume - 0.1)
          break
        case 'mute':
          sesionEmisora.setMuted(!estadoEmisor.muted)
          break
      }
    },
    [act, alternarPantalla, estadoEmisor, sesionEmisora],
  )

  /**
   * El progreso del receptor, para el historial y la presencia.
   *
   * La TV no habla con el servidor: lo hace el emisor. Se reporta cada quince
   * segundos de posición y al cambiar la duración; el salto de intro y el
   * siguiente episodio siguen usando los callbacks de la pantalla, que ya saben
   * qué hacer con la posición.
   */
  const ultimoProgreso = useRef(0)
  const ultimaDuracion = useRef(0)
  const estabaCast = useRef(false)
  const terminadoCast = useRef(false)

  useEffect(() => {
    if (estadoEmisor === undefined) {
      estabaCast.current = false
      terminadoCast.current = false

      return
    }

    if (estadoEmisor.durationS > 0 && estadoEmisor.durationS !== ultimaDuracion.current) {
      ultimaDuracion.current = estadoEmisor.durationS
      props.onDuration?.(estadoEmisor.durationS)
    }

    if (Math.abs(estadoEmisor.positionS - ultimoProgreso.current) >= 15) {
      ultimoProgreso.current = estadoEmisor.positionS
      props.onProgress?.(estadoEmisor.positionS, estadoEmisor.durationS)
    }

    if (estadoEmisor.playing && !estabaCast.current) props.onPlay?.()
    if (!estadoEmisor.playing && estabaCast.current) props.onPause?.()
    estabaCast.current = estadoEmisor.playing

    if (estadoEmisor.terminado && !terminadoCast.current) {
      terminadoCast.current = true
      props.onEnded?.()
    }
  }, [estadoEmisor, props.onDuration, props.onEnded, props.onPause, props.onPlay, props.onProgress])

  /**
   * Empezar y parar la emisión desde el marco.
   *
   * Al empezar se pausa el video local: la TV es la única salida. Al parar se
   * recupera la posición del receptor y se reanuda si estaba reproduciendo.
   */
  /**
   * El elemento, sus gestos y el aviso a quien monta el reproductor —la sala—.
   */
  const { elemento, refVideo, alClic, alDobleClic } = usePlayerGestos({
    videoRef,
    onVideoElement: props.onVideoElement,
    act: actConCast,
  })

  const parandoEmision = useRef(false)

  const empezarCast = useCallback(async () => {
    if (airplay.conectado) await airplay.detener()

    parandoEmision.current = false
    const ok = await cast.iniciar()

    if (ok) elemento?.pause()
  }, [airplay, cast, elemento])

  const pararCast = useCallback(async () => {
    if (emisor === undefined || estadoEmisor === undefined) return

    const estaba = estadoEmisor.playing
    parandoEmision.current = true
    props.onProgress?.(estadoEmisor.positionS, estadoEmisor.durationS)
    const posicion = await emisor.detener()
    seekTo(posicion)
    if (estaba) act('toggle')
  }, [act, emisor, estadoEmisor, props.onProgress, seekTo])

  const empezarAirPlay = useCallback(async () => {
    if (cast.conectado) await cast.detener()

    parandoEmision.current = false
    const ok = await airplay.activar()

    if (ok) elemento?.pause()
  }, [airplay, cast, elemento])

  // Si el receptor se desconecta solo —el usuario cambia de destino o lo apaga—
  // el reproductor local vuelve donde estaba la TV. Parar a mano ya hace ese
  // regreso, así que la marca `parandoEmision` evita repetirlo.
  const estabaAirPlay = useRef(false)

  useEffect(() => {
    if (airplay.estado.conectado) {
      estabaAirPlay.current = true

      return
    }

    if (!estabaAirPlay.current) return

    estabaAirPlay.current = false

    if (parandoEmision.current) {
      parandoEmision.current = false

      return
    }

    seekTo(airplay.estado.positionS)
    if (!state.playing) act('toggle')
  }, [act, airplay.estado.conectado, airplay.estado.positionS, seekTo, state.playing])

  // Lo mismo para Cast: el SDK avisa de `SESSION_ENDED` y el estado deja de
  // estar conectado. La posición la conserva el estado de la sesión.
  const estabaCastConectado = useRef(false)

  useEffect(() => {
    if (cast.estado.conectado) {
      estabaCastConectado.current = true

      return
    }

    if (!estabaCastConectado.current) return

    estabaCastConectado.current = false

    if (parandoEmision.current) {
      parandoEmision.current = false

      return
    }

    seekTo(cast.estado.positionS)
    if (!state.playing) act('toggle')
  }, [act, cast.estado.conectado, cast.estado.positionS, seekTo, state.playing])

  // El modo compatible necesita el elemento en estado: el pintado arranca cuando
  // el `<canvas>` ya está montado, y eso pasa por un render.
  const { pintando, alternar, canvasRef } = useCompatPaint({
    video: elemento,
    url: props.url,
  })

  const {
    menu,
    alternarMenu,
    cerrarMenu,
    abrirAyuda,
    cerrarAyuda,
    ayudaAbierta,
    botonAjustes,
    cajaAjustes,
    dialogoAtajos,
    completa,
  } = usePlayerAjustes(escenario)
  const extendido = usePlayerExtendido(tactil && paisaje, tactil)
  const mandos = usePlayerMandos(reproduciendo, marco, tactil)

  /*
    Al montar, si la pantalla completa ya estaba puesta —el salto automático de
    capítulo—, se vuelve a encender el atributo que el reproductor anterior apagó
    al desmontarse. Es en disposición y no en efecto para que no se vea un
    fotograma de la página normal dentro de la pantalla completa.
  */
  useLayoutEffect(() => {
    const raiz = raizDeLaAplicacion()
    if (raiz === null) return

    if (document.fullscreenElement === raiz) raiz.dataset.pantalla = 'true'
  }, [])

  // La salida —el botón, `Esc`, el gesto del sistema— también la decide el
  // navegador: se escucha el cambio para apagar el atributo.
  useEffect(() => {
    const alCambiar = (): void =>
      marcarPantalla(document.fullscreenElement === raizDeLaAplicacion())

    document.addEventListener('fullscreenchange', alCambiar)

    return () => document.removeEventListener('fullscreenchange', alCambiar)
  }, [marcarPantalla])

  /*
    Al desmontar sin otro reproductor detrás —volver a la ficha, a la home— la
    raíz se quedaría a pantalla completa mostrando otra pantalla. El atributo se
    apaga siempre (el reproductor siguiente lo vuelve a encender en el mismo
    commit) y se sale de la pantalla completa sólo si la ruta ya no es de
    reproducción.
  */
  useEffect(() => {
    const raiz = raizDeLaAplicacion()
    if (raiz === null) return undefined

    return () => {
      delete raiz.dataset.pantalla

      setTimeout(() => {
        if (document.fullscreenElement !== raiz) return
        if (sigueEnPantallaDeReproduccion()) return

        void document.exitFullscreen?.()
      }, 0)
    }
  }, [])

  const barra = usePlayerBarra({
    positionS: posicionActual,
    durationS: duracionActual,
    seekTo: seekToConCast,
  })
  const subtitulos = usePlayerSubtitulos({
    declaradas: pistasResueltas,
    manifiesto: hlsTracks,
    pickHlsTrack,
    elemento,
    ninguna: t(DEFAULT_LOCALE, 'player.tracks.none'),
    sinNombre: t(DEFAULT_LOCALE, 'player.tracks.sinNombre'),
  })

  /**
   * El gesto de la velocidad: estado, almacén y elemento, en ese orden.
   *
   * Las tres cosas son la misma decisión. Guardar sólo la que se pinta dejaría
   * el video a 1× hasta la próxima visita; tocar sólo el elemento la perdería al
   * cambiar de episodio.
   */
  const cambiarVelocidad = useCallback(
    (valor: Velocidad) => {
      if (enCast) return

      setVelocidad(valor)
      guardarVelocidad(almacenLocal(), valor)
      setRate(valor)
    },
    [enCast, setRate],
  )

  // El picture-in-picture sólo se ofrece donde el navegador lo tiene. El hook
  // escucha el elemento para saber si el video está dentro o fuera.
  const pip = usePictureInPicture(elemento)

  /**
   * Los mandos del sistema —la pantalla de bloqueo, los auriculares—.
   *
   * Son los mismos gestos que los botones de la barra: alternar, mover diez
   * segundos y saltar a una posición. El gancho no guarda estado; lee el del
   * reproductor y lo publica, y sin `navigator.mediaSession` no hace nada.
   */
  useMediaSession({
    title: props.title,
    poster: props.poster,
    positionS: posicionActual,
    durationS: duracionActual,
    playing: reproduciendo,
    play: () => actConCast('toggle'),
    pause: () => actConCast('toggle'),
    seekbackward: () => actConCast('back'),
    seekforward: () => actConCast('forward'),
    seekto: seekToConCast,
  })

  /**
   * Los intervalos que ya se saltaron en esta visita.
   *
   * La clave lleva el episodio y los dos extremos, así que volver a entrar en el
   * intervalo —con la barra o con la flecha— no dispara otro salto automático.
   * Se anota **cualquier** salto, no sólo el automático: si alguien saltó a mano,
   * el automático no tiene por qué volver a decidir por él.
   */
  const saltados = useRef(new Set<string>())

  /**
   * El salto, en una sola función.
   *
   * Es la que comparten el botón, la tecla `S` y el salto automático: el destino
   * lo decide la pantalla —que tiene el margen y los intervalos— y aquí sólo se
   * mueve el elemento y se avisa para que se apunte el progreso. Tener tres
   * caminos distintos sería tener tres formas de saltar que se separan.
   */
  const saltar = useCallback(() => {
    const salto = props.skip
    if (salto === undefined) return

    saltados.current.add(salto.key)
    seekToConCast(salto.destinoS)
    props.onSkip?.(salto.destinoS, salto.key)
  }, [props.skip, props.onSkip, seekToConCast])

  /**
   * El salto automático, una sola vez por intervalo y episodio.
   *
   * El conjunto vive en una referencia porque no se pinta: es memoria de lo ya
   * hecho. El botón sigue ofreciéndose al volver a entrar —eso permite saltar a
   * mano—, pero la reproducción no se mueve sola otra vez.
   */
  useEffect(() => {
    if (props.autoSkip !== true || props.skip === undefined) return
    if (saltados.current.has(props.skip.key)) return

    saltar()
  }, [props.autoSkip, props.skip, saltar])

  usePlayerTeclado({
    act: actConCast,
    saltar,
    alternarExtendido: extendido.alternar,
    extendido: extendido.extendido,
    menu,
    ayudaAbierta,
    abrirAyuda,
    despertarMandos: mandos.despertar,
  })

  /**
   * Suena y no se ve.
   *
   * El audio puede reproducirse con la imagen en negro —un decodificador que no
   * arranca, una GPU que falla— y ni el elemento ni hls.js lo dicen. Se espera a
   * llevar dos segundos reproduciendo para no avisar durante la carga, que es
   * cuando `videoWidth` todavía es cero en cualquier reproducción.
   */
  const sinImagen = state.playing && state.videoWidth === 0 && state.positionS > 2

  /**
   * Lo que se está esperando, si se está esperando algo.
   *
   * Dos esperas distintas y una sola pregunta: al principio no hay ni
   * metadatos, y a mitad se acabaron los datos. Se cuenta encima del video, que
   * es donde está mirando quien la sufre; el texto suelto de antes quedaba
   * debajo de los controles y no se veía.
   */
  const porDelante = segundosPorDelante(state.bufferedS, state.positionS)
  const espera = enCast
    ? undefined
    : // Sin red y con algo que esperar: un «cargando» eterno parece un fallo de
      // la aplicación. Sólo cambia el texto; los reintentos siguen igual. Si el
      // búfer todavía alcanza para seguir viendo, no hay cartel: tapar el vídeo
      // por `navigator.onLine` asusta sin motivo y quita el botón de play.
      !enLinea && (state.loading || state.buffering)
      ? t(DEFAULT_LOCALE, 'player.offline')
      : state.loading
        ? t(DEFAULT_LOCALE, 'player.loading')
        : state.buffering
          ? porDelante === undefined || porDelante <= 0
            ? t(DEFAULT_LOCALE, 'player.buffering')
            : t(DEFAULT_LOCALE, 'player.bufferingAhead', { s: porDelante })
          : undefined

  // El botón grande de reproducir: en pausa y con el medio ya cargado. Durante la
  // carga manda el cartel de la espera, que dice qué se está esperando. Al
  // terminar, la tarjeta del siguiente ocupa ese sitio: un play sobre un video
  // que ya acabó no lleva a ninguna parte y tapaba la decisión.
  const enPausa = !reproduciendo && espera === undefined && props.nextCard === undefined && !enCast

  /**
   * En táctil el botón central es el **único** mando de reproducir, así que no
   * puede desaparecer al arrancar: si sólo se pintara en pausa, no habría forma
   * de volver a pausar. Se ve en pausa y, mientras suena, cuando la banda está
   * fuera por un toque —el gesto que la devuelve—, nunca durante una espera ni
   * un salto al siguiente episodio.
   */
  const mandoCentral =
    enPausa ||
    (tactil && mandos.visibles && espera === undefined && props.nextCard === undefined && !enCast)

  /**
   * La lámina, sólo mientras no hay nada que ver.
   *
   * Se retira al primer play —y también si el medio ya trae un fotograma o si el
   * modo compatible está pintando— porque su sitio es el hueco, no la imagen.
   */
  const placa =
    props.plate !== undefined && !reproduciendo && posicionActual === 0 && !pintando && !enCast
      ? props.plate
      : null

  const rotuloSilencio = silenciadoActual
    ? t(DEFAULT_LOCALE, 'player.unmute')
    : t(DEFAULT_LOCALE, 'player.mute')

  // Sin preferencia guardada, el siguiente empieza solo: es lo que hace la casa
  // y lo que el mando pinta. `undefined` también significa que la pantalla no
  // ofrece el ajuste, y entonces no hay mando.
  const siguienteSolo = props.autoplay ?? true
  const alternarSiguienteSolo = (): void => props.onAutoplay?.(!siguienteSolo)

  /**
   * «Que siga solo», en la fila de mandos.
   *
   * Estuvo en el menú de ajustes, como una casilla más, y ahí sólo se encontraba
   * abriendo el menú: el momento en que se toca es el final del capítulo, con la
   * tarjeta del siguiente delante. Es un interruptor y no una acción, así que se
   * lee con `aria-pressed` y el nombre no cambia con el estado —«Reproducción
   * automática» y no «Encender…»—, igual que el modo compatible.
   *
   * En el teléfono el reloj de la fila se queda con la posición y el mando cabe:
   * a 320 px la página desbordaba 16 px con un mando más, y la banda no puede
   * partirse en dos renglones —de ella cuelga el alto que despeja el botón de
   * saltar—, así que lo que cede es el total del reloj.
   */
  const conmutadorQueSigueSolo =
    props.onAutoplay === undefined ? null : (
      <button
        type="button"
        className="button player__control player__autoplay"
        aria-label={t(DEFAULT_LOCALE, 'player.autoplay')}
        title={t(DEFAULT_LOCALE, 'player.autoplay')}
        aria-pressed={siguienteSolo}
        onClick={alternarSiguienteSolo}
      >
        <IconoAutoplay />
      </button>
    )

  /**
   * El menú de ajustes: el volumen cuando no cabe en la fila, el reproductor
   * externo, el modo compatible, los subtítulos y la ayuda del teclado.
   *
   * En táctil se queda sólo con la velocidad y los subtítulos: el volumen lo
   * lleva el aparato, mpv no existe, y el modo compatible y la ayuda del teclado
   * son mandos de una vez que no se van a tocar en un teléfono. El modo
   * compatible sigue encendiéndose solo si la sonda ve el fallo.
   *
   * El audio no está aquí: el conmutador de subtitulado y doblado vive fuera del
   * reproductor, en la fila de mandos, y repetirlo en el menú daba dos mandos con
   * el mismo nombre accesible y dos formas de elegir lo mismo. La reproducción
   * automática también salió —se toca al terminar un capítulo, no al configurar—
   * y su mando vive en la fila.
   *
   * Se queda en este archivo, y no en un componente propio, porque el menú
   * cerrado sigue en el documento —es lo que permite animar la salida— y su
   * `data-abierto`, su `inert` y su `aria-hidden` son el contrato con la hoja de
   * estilos: la prueba de la hoja los lee aquí.
   */
  const menuDeAjustes = (
    <div className="player__settings">
      <button
        type="button"
        ref={botonAjustes}
        className="button player__control"
        aria-label={t(DEFAULT_LOCALE, 'player.settings')}
        title={t(DEFAULT_LOCALE, 'player.settings')}
        aria-expanded={menu}
        aria-haspopup="true"
        onClick={alternarMenu}
      >
        <IconoAjustes />
      </button>

      <div
        className="player__menu"
        ref={cajaAjustes}
        data-abierto={menu}
        // Un diálogo no modal: se abre encima del video sin dejar de
        // verlo, y por eso no lleva `aria-modal` ni encierra el foco.
        // Cerrado sigue en el documento para poder animar la salida;
        // `inert` y `aria-hidden` lo sacan del foco y del árbol accesible.
        role="dialog"
        aria-label={t(DEFAULT_LOCALE, 'player.settings')}
        aria-hidden={!menu}
        inert={!menu}
      >
        {/*
          La velocidad. Es una lista cerrada y con `aria-pressed`, como las
          pistas: se elige una y las demás quedan apagadas. El texto lleva la
          coma decimal de la casa —`1,25×`— y no el punto que devuelve `String`.
          En fila y con salto: cinco botones apilados no caben en el menú.
        */}
        <div className="player__menu-block">
          <p className="player__menu-title">{t(DEFAULT_LOCALE, 'player.speed')}</p>
          {enCast ? (
            <p className="player__note">{t(DEFAULT_LOCALE, 'player.cast.speed')}</p>
          ) : (
            <ul className="player__menu-list player__menu-list--velocidad">
              {VELOCIDADES.map((opcion) => (
                <li key={opcion}>
                  <button
                    type="button"
                    className="button player__menu-choice"
                    aria-pressed={velocidad === opcion}
                    onClick={() => cambiarVelocidad(opcion)}
                  >
                    {t(DEFAULT_LOCALE, 'player.speed.option', {
                      rate: etiquetaVelocidad(opcion),
                    })}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {cast.sinDispositivos ? (
          <p className="player__note">{t(DEFAULT_LOCALE, 'player.cast.noDevices')}</p>
        ) : null}

        {props.onMpv === undefined || tactil ? null : (
          <button type="button" className="button player__menu-action" onClick={props.onMpv}>
            {t(DEFAULT_LOCALE, 'player.mpv')}
          </button>
        )}

        {/* El volumen, cuando en la fila no cabe.
            Es el mismo grupo de la barra —botón y barra juntos, el
            mismo estado—, pero aquí dentro no hace falta esconder la
            barra tras el puntero: el menú ya es «donde se toca una vez».
            Sólo hay uno de los dos grupos en el documento: dos mandos con
            el mismo nombre accesible son un nombre ambiguo.

            En táctil no se pinta en ninguna parte: el aparato tiene sus
            propios botones de volumen y el reproductor deja el elemento al
            máximo, así que el mando cambiaría una mezcla que nadie oye. */}
        {mandos.estrecho && !tactil ? (
          <div className="player__menu-block">
            <p className="player__menu-title">{t(DEFAULT_LOCALE, 'player.volume')}</p>
            <div className="player__menu-volume">
              <button
                type="button"
                className="button player__control"
                aria-label={rotuloSilencio}
                title={rotuloSilencio}
                aria-keyshortcuts="M"
                onClick={() => actConCast('mute')}
              >
                {silenciadoActual ? <IconoSilencio /> : <IconoVolumen />}
              </button>
              <input
                className="player__range player__slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumePercent(volumenActual)}
                aria-label={t(DEFAULT_LOCALE, 'player.volume')}
                onChange={(evento) =>
                  setVolumeConCast(volumeFromPercent(Number(evento.target.value)))
                }
              />
            </div>
          </div>
        ) : null}

        {/* El modo compatible, como interruptor. La sonda lo enciende
            sola cuando ve el fallo, pero una sonda que mira un
            fotograma puede no verlo: quien está mirando la pantalla en
            negro lo enciende aquí. `aria-pressed` dice si está
            encendido, y el texto no cambia con el estado para que se
            lea como un interruptor y no como una acción.

            En táctil sólo lo enciende la sonda: un mando técnico que se
            toca una vez en la vida no cabe en el menú del teléfono. */}
        {tactil ? null : (
          <button
            type="button"
            className="button player__menu-action"
            aria-pressed={pintando}
            onClick={alternar}
          >
            {t(DEFAULT_LOCALE, 'player.compat')}
          </button>
        )}

        {enCast ? (
          pistasResueltas.length === 0 ? null : (
            <div className="player__menu-block">
              <p className="player__menu-title">{t(DEFAULT_LOCALE, 'player.tracks.pick')}</p>
              <ul className="player__menu-list">
                {pistasResueltas.map((pista, indice) => (
                  <li key={pista.url}>
                    <button
                      type="button"
                      className="button player__menu-choice"
                      aria-pressed={estadoEmisor?.activeTrackId === indice + 1}
                      onClick={() => sesionEmisora?.selectSubtitle(indice + 1)}
                    >
                      {pista.label === '' ? pista.lang : pista.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        ) : subtitulos.opciones.length <= 1 ? null : (
          <div className="player__menu-block">
            <p className="player__menu-title">{t(DEFAULT_LOCALE, 'player.tracks.pick')}</p>
            <ul className="player__menu-list">
              {subtitulos.opciones.map((opcion) => (
                <li key={opcion.key}>
                  <button
                    type="button"
                    className="button player__menu-choice"
                    aria-pressed={opcion.pressed}
                    onClick={() => subtitulos.elegir(opcion.choice)}
                  >
                    {opcion.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* La ayuda del teclado no se ofrece donde no hay teclado. El
            diálogo sigue montado —la tecla `?` de un teclado externo
            funciona—, pero en el menú del teléfono sería una entrada
            que abre una lista de teclas que no existen. */}
        {tactil ? null : (
          <button
            type="button"
            className="button player__menu-action"
            onClick={() => {
              cerrarMenu()
              abrirAyuda()
            }}
          >
            {t(DEFAULT_LOCALE, 'player.keys.open')}
          </button>
        )}
      </div>
    </div>
  )

  /*
    A pantalla completa la hoja esconde el resto de la página y deja el
    reproductor: el escenario y el `<video>` son los mismos nodos, así que la
    reproducción sigue donde iba.
  */
  return (
    <section className="player" data-tour={props.dataTour} data-extendido={extendido.extendido}>
      {/* El escenario: el video con sus capas dentro del marco, y los mandos.
          En una ventana estrecha los mandos van debajo, dentro del escenario, y
          por eso el botón grande, la espera y el lienzo se centran en **la
          imagen** y no en la caja entera. */}
      <div
        className="player__stage"
        ref={escenario}
        onPointerMove={mandos.despertar}
        onPointerDown={mandos.despertar}
      >
        <PlayerFrame
          refVideo={refVideo}
          marco={marco}
          onClick={alClic}
          onDoubleClick={alDobleClic}
          poster={props.poster}
          etiqueta={props.title ?? t(DEFAULT_LOCALE, 'player.label')}
          pistas={pistasResueltas}
          pintando={pintando}
          canvasRef={canvasRef}
          espera={espera}
        >
          {/* La lámina va debajo de todo lo que se pulsa: si no hay póster, es
              lo que se ve en el hueco hasta que el video tiene imagen. */}
          {placa}

          {/* El botón grande del centro. En escritorio es decoración para el ojo
            —quien no ve la pantalla tiene el mando de la barra, que sí se
            anuncia— y por eso va `aria-hidden` y sin recibir el puntero: el clic
            es del video, que es toda la superficie. En táctil es el único mando
            de reproducir y por eso se anuncia, se pulsa, y cambia a «Pausar»
            mientras suena. */}
          {mandoCentral ? (
            tactil ? (
              <div className="player__overlay">
                <button
                  type="button"
                  className="player__play-icon"
                  aria-label={t(DEFAULT_LOCALE, reproduciendo ? 'player.pause' : 'player.play')}
                  title={t(DEFAULT_LOCALE, reproduciendo ? 'player.pause' : 'player.play')}
                  onClick={() => actConCast('toggle')}
                >
                  {reproduciendo ? (
                    <IconoPausar className="player__play-glyph" aria-hidden="true" />
                  ) : (
                    <IconoReproducir className="player__play-glyph" aria-hidden="true" />
                  )}
                </button>
              </div>
            ) : (
              <div className="player__overlay" aria-hidden="true">
                <span className="player__play-icon">
                  <IconoReproducir className="player__play-glyph" />
                </span>
              </div>
            )
          ) : null}

          {/* El botón de saltar, dentro del marco: el marco viaja entero dentro
              del escenario que se pone a pantalla completa, así que aquí también
              se ve ahí. Sin intervalo no se pinta nada y la pantalla queda como
              estaba. */}
          <PlayerSkipButton skip={props.skip} onSaltar={saltar} />

          {/* La cabecera del móvil: volver, el título y —más a la derecha, con
              las demás acciones— PiP. En escritorio no se pinta: la pantalla ya
              tiene su encabezado y aquí sobra una segunda salida. */}
          {tactil ? (
            <div className="player__top" data-oculto={reproduciendo && !mandos.visibles}>
              <button
                type="button"
                className="button player__control player__back"
                aria-label={t(DEFAULT_LOCALE, 'player.backToDetail')}
                title={t(DEFAULT_LOCALE, 'player.backToDetail')}
                onClick={() => window.history.back()}
              >
                <IconoAtras />
              </button>
              <p className="player__title">{props.title ?? ''}</p>
            </div>
          ) : null}

          {/* La ventana flotante, sólo si el navegador la ofrece. Vive en la
              marco y no en el menú: es lo que se busca cuando se quiere seguir
              viendo mientras se hace otra cosa, y esconderla detrás de Ajustes
              la hacía invisible. El estado sale de los eventos del video y no
              de haber pulsado el botón: el navegador puede rechazar la petición
              y el mando no puede mentir. Comparte `data-oculto` con la banda:
              es un mando sobre la imagen, y si el overlay se retira para dejar
              ver el fotograma, este se va con él. */}
          <div className="player__acciones" data-oculto={reproduciendo && !mandos.visibles}>
            {pip.disponible ? (
              <button
                type="button"
                className="button player__control player__pip"
                aria-label={t(DEFAULT_LOCALE, pip.activo ? 'player.pip.exit' : 'player.pip')}
                title={t(DEFAULT_LOCALE, pip.activo ? 'player.pip.exit' : 'player.pip')}
                aria-pressed={pip.activo}
                onClick={() => void pip.alternar()}
              >
                <PictureInPicture2
                  className="player__icon"
                  size={20}
                  strokeWidth={2}
                  aria-hidden="true"
                  focusable="false"
                />
              </button>
            ) : null}

            {cast.conectado || (cast.disponible && !airplay.conectado) ? (
              <button
                type="button"
                className="button player__control player__cast"
                aria-label={t(
                  DEFAULT_LOCALE,
                  cast.cargando
                    ? 'player.cast.connecting'
                    : cast.conectado
                      ? 'player.cast.stop'
                      : 'player.cast',
                )}
                title={t(
                  DEFAULT_LOCALE,
                  cast.cargando
                    ? 'player.cast.connecting'
                    : cast.conectado
                      ? 'player.cast.stop'
                      : 'player.cast',
                )}
                aria-pressed={cast.conectado}
                disabled={cast.cargando}
                onClick={() => {
                  if (cast.conectado) void pararCast()
                  else void empezarCast()
                }}
              >
                <Cast
                  className="player__icon"
                  size={20}
                  strokeWidth={2}
                  aria-hidden="true"
                  focusable="false"
                />
              </button>
            ) : null}

            {airplay.conectado || (airplay.disponible && !cast.conectado) ? (
              <button
                type="button"
                className="button player__control player__airplay"
                aria-label={t(
                  DEFAULT_LOCALE,
                  airplay.cargando
                    ? 'player.airplay.connecting'
                    : airplay.conectado
                      ? 'player.cast.stop'
                      : 'player.airplay',
                )}
                title={t(
                  DEFAULT_LOCALE,
                  airplay.cargando
                    ? 'player.airplay.connecting'
                    : airplay.conectado
                      ? 'player.cast.stop'
                      : 'player.airplay',
                )}
                aria-pressed={airplay.conectado}
                disabled={airplay.cargando}
                onClick={() => {
                  if (airplay.conectado) void pararCast()
                  else void empezarAirPlay()
                }}
              >
                <Airplay
                  className="player__icon"
                  size={20}
                  strokeWidth={2}
                  aria-hidden="true"
                  focusable="false"
                />
              </button>
            ) : null}
          </div>

          {enCast ? (
            <div className="player__cast-notice" role="status" aria-live="polite">
              <p>
                {airplay.conectado
                  ? t(DEFAULT_LOCALE, 'player.airplay.connected')
                  : t(DEFAULT_LOCALE, 'player.cast.connected', {
                      device: estadoEmisor?.dispositivo ?? t(DEFAULT_LOCALE, 'player.cast.device'),
                    })}
              </p>
              <button
                type="button"
                className="button player__menu-action"
                onClick={() => void pararCast()}
              >
                {t(DEFAULT_LOCALE, 'player.cast.stop')}
              </button>
            </div>
          ) : null}

          {/* La tarjeta del siguiente también dentro del marco: al terminar el
              capítulo, la decisión está donde se mira, sigue dentro de la
              pantalla completa y no se queda en el pie de la página, que a
              1366×768 ya no se ve. */}
          {props.nextCard}
        </PlayerFrame>

        {/* Los mandos: la barra de progreso y su fila de botones.
            En escritorio se superponen al borde inferior del video, con un
            degradado que los separa de la imagen sin taparla; en una ventana
            estrecha van **debajo** del video y dentro del escenario, porque una
            barra superpuesta sobre un video de 167 px de alto se come la imagen.
            `data-oculto` los esconde sin sacarlos del documento —`display: none`
            devolvería el foco al `body` en mitad de una reproducción— y sin recibir
            el puntero; en móvil no se esconden, porque no tapan nada. */}
        <div className="player__controls" data-oculto={reproduciendo && !mandos.visibles}>
          <PlayerSeekBar
            posicion={barra.posicion}
            duracion={barra.duracion}
            bufferedS={enCast ? 0 : state.bufferedS}
            sobreBarra={barra.sobreBarra}
            intervalos={intervalos}
            onArrastrar={barra.arrastrar}
            onSoltar={barra.soltar}
            onMoverPuntero={barra.moverPuntero}
            onSalir={barra.salir}
            mostrarRestante={tactil}
          />

          <PlayerButtons
            playing={reproduciendo}
            muted={silenciadoActual}
            volume={volumenActual}
            posicion={barra.posicion}
            duracionS={duracionActual}
            estrecho={mandos.estrecho}
            compacto={mandos.compacto}
            tactil={tactil}
            completa={completa}
            extendida={extendido.extendido}
            act={actConCast}
            onVolumen={setVolumeConCast}
            onAlternarExtendida={extendido.alternar}
          >
            {conmutadorQueSigueSolo}
            {menuDeAjustes}
          </PlayerButtons>
        </div>
      </div>

      {sinImagen ? <p className="search__error">{t(DEFAULT_LOCALE, 'player.sinImagen')}</p> : null}

      {cast.sinDispositivos ? (
        <p className="search__error">{t(DEFAULT_LOCALE, 'player.cast.noDevices')}</p>
      ) : cast.error === undefined ? null : (
        <p className="search__error">
          {t(DEFAULT_LOCALE, 'player.cast.error', { message: cast.error })}
        </p>
      )}

      {airplay.error === undefined ? null : (
        <p className="search__error">
          {t(DEFAULT_LOCALE, 'player.cast.error', { message: airplay.error })}
        </p>
      )}

      {pintando ? <p className="player__note">{t(DEFAULT_LOCALE, 'player.compat.on')}</p> : null}

      {state.error === undefined ? null : (
        <PlayerErrorNotice error={state.error} retryable={state.retryable} onRetry={retry} />
      )}

      {/* El estado, para quien no ve la pantalla: el párrafo está fuera del flujo
          —`solo-lectores`, que es lo que en otros sitios se llama `sr-only`— y su
          texto **no** se rehace con el reloj: `usePlayer` sólo lo cambia cuando
          pasa algo que se cuenta —empezar, parar, buscar, terminar o fallar—.
          Una región `aria-live` que cambia cuatro veces por segundo no deja oír
          nada más. */}
      <p className="solo-lectores" aria-live="polite">
        {enCast
          ? airplay.conectado
            ? t(DEFAULT_LOCALE, 'player.airplay.connected')
            : t(DEFAULT_LOCALE, 'player.cast.connected', {
                device: estadoEmisor?.dispositivo ?? t(DEFAULT_LOCALE, 'player.cast.device'),
              })
          : state.status}
      </p>

      {/* El aviso cuenta las dos clases de pista: para quien lee, «subtítulos
          disponibles» son las que puede elegir, vengan del proveedor o del
          manifiesto. */}
      {pistasResueltas.length + hlsTracks.length === 0 ? null : (
        <p className="player__note">
          {t(DEFAULT_LOCALE, 'player.tracks', { count: pistasResueltas.length + hlsTracks.length })}
        </p>
      )}

      {/* La atribución sólo aparece cuando se usa la biblioteca: hls.js es
          Apache 2.0 y su licencia pide conservar el aviso. Lleva clase propia
          porque el modo extendido la esconde: ahí la pantalla es para el
          contenido, y la nota, fuera del marco, le quitaba alto a la imagen. */}
      {needsHls(props.kind) ? (
        <p className="player__note player__attribution">
          {t(DEFAULT_LOCALE, 'player.attribution')}
        </p>
      ) : null}

      {/* La ayuda del teclado, en un diálogo y no siempre a la vista: el
          navegador se encarga del `Esc` y del encierro del foco. */}
      <PlayerShortcuts dialogRef={dialogoAtajos} onClose={cerrarAyuda} />
    </section>
  )
}
