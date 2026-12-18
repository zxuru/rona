import QtQuick
import QtQuick.Window
import QtQuick.Controls.Basic
import QtQuick.Layouts
import QtMultimedia
import ".."
import "../componentes" as Comp

Item {
    id: pagina
    property var fuentes: []
    property string titulo: ""
    property var animeRef: null
    property var episodeRef: null
    property real episodeNumber: 0
    property string modo: "sub"
    property double inicioS: 0
    property var siguienteEpisodio: null
    property double watchId: 0
    property string errorRepro: ""

    property int indiceFuente: 0
    property var fuentesFallidas: []
    property var etiquetasFuentes: []
    property bool sesionIniciada: false
    property bool saliendo: false
    property double posicionARestaurar: 0
    property double posicionAlCerrar: 0
    property double duracionAlCerrar: 0
    property double watchTardioCerrado: 0
    property int indiceCambioPendiente: -1

    // Estados visibles del episodio y controles sobre el vídeo.
    property bool cargandoEpisodio: true
    property bool enBuffer: false
    property bool atasco: false
    property double sinAvanceMs: 0
    property double ultimaPosicionVigilada: -1
    property bool finDeEpisodio: false
    property bool panelAbierto: false
    property bool controlesVisibles: true
    property string iconoCentral: ""
    property bool iconoCentralVisible: false
    property real volumen: 0.9
    property real volumenAntesDeSilenciar: 0.9
    property bool silenciado: false

    readonly property var ventana: Window.window
    readonly property bool ventanaVisible: ventana ? ventana.visible : true
    readonly property bool pantallaCompleta: ventana !== null && ventana !== undefined
        ? ventana.visibility === Window.FullScreen : false
    readonly property bool haySiguiente: siguienteEpisodio !== null
        && siguienteEpisodio !== undefined && siguienteEpisodio.ref !== undefined
    readonly property bool controlesSiempre: reproductor.playbackState !== MediaPlayer.PlayingState
        || cargandoEpisodio || enBuffer || atasco || errorRepro !== "" || panelAbierto || finDeEpisodio
    readonly property bool enPausa: sesionIniciada && !saliendo && !atasco && !cargandoEpisodio
        && reproductor.playbackState === MediaPlayer.PausedState

    property var pistasSubtitulo: []
    property int indiceSubtitulo: 0
    property var etiquetasSubtitulo: ["Sin subtítulos"]
    property string subtituloActual: ""
    property var cuesSubtitulo: []
    property string errorSubtitulo: ""

    property var saltos: []
    property bool saltosPedidos: false

    readonly property var saltoVisible: {
        var pos = reproductor.position / 1000
        if (saltos.length === 0) return null
        for (var i = 0; i < saltos.length; i++) {
            var salto = saltos[i]
            if (pos >= Number(salto.start) && pos < Number(salto.end)) return salto
        }
        return null
    }

    readonly property string textoSubtitulo: {
        var pos = reproductor.position / 1000
        if (subtituloActual.length === 0 || cuesSubtitulo.length === 0) return ""
        for (var i = 0; i < cuesSubtitulo.length; i++) {
            var cue = cuesSubtitulo[i]
            if (pos >= Number(cue.inicio) && pos < Number(cue.fin)) return String(cue.texto)
        }
        return ""
    }

    signal volver()
    signal siguiente(var episodio)

    focus: visible

    function etiquetaFuente(fuente) {
        if (!fuente) return Textos.t("repro.fuente")
        var tipo = fuente.kind === "hls" ? Textos.t("repro.hls") : Textos.t("repro.archivo")
        return tipo + (fuente.quality ? " · " + fuente.quality : "")
    }

    function actualizarEtiquetasFuentes() {
        var etiquetas = []
        for (var i = 0; i < fuentes.length; i++) etiquetas.push(etiquetaFuente(fuentes[i]))
        etiquetasFuentes = etiquetas
    }

    function prepararSubtitulos(fuente) {
        var lista = (fuente && fuente.subtitles) ? fuente.subtitles : []
        var etiquetas = [Textos.t("repro.sinSubtitulos")]
        for (var i = 0; i < lista.length; i++) {
            var pista = lista[i]
            etiquetas.push(pista.label || pista.lang || Textos.t("repro.subtitulosN", { n: i + 1 }))
        }
        pistasSubtitulo = lista
        etiquetasSubtitulo = etiquetas
        indiceSubtitulo = 0
        subtituloActual = ""
        cuesSubtitulo = []
        errorSubtitulo = ""
        if (lista.length > 0) {
            var elegida = 1
            for (var j = 0; j < lista.length; j++) {
                if (lista[j].default === true) {
                    elegida = j + 1
                    break
                }
            }
            activarSubtitulo(elegida)
        }
    }

    function activarSubtitulo(indice) {
        indiceSubtitulo = indice
        cuesSubtitulo = []
        errorSubtitulo = ""
        if (indice <= 0 || indice > pistasSubtitulo.length) {
            subtituloActual = ""
            return
        }
        var pista = pistasSubtitulo[indice - 1]
        subtituloActual = pista.url || ""
        if (subtituloActual.length > 0) api.cargarSubtitulo(subtituloActual)
    }

    function pedirSaltos() {
        if (saltosPedidos || !sesionIniciada || !animeRef || reproductor.duration <= 0) return
        if (episodeNumber <= 0 || Math.floor(episodeNumber) !== episodeNumber) {
            saltosPedidos = true
            return
        }
        saltosPedidos = true
        api.cargarSaltos(animeRef.providerId, animeRef.value,
                         Math.round(episodeNumber), reproductor.duration / 1000)
    }

    function posicionActual() {
        if (reproductor.position > 0) return reproductor.position / 1000
        return posicionARestaurar
    }

    function esCampoTexto(item) {
        if (!item) return false
        return item.cursorPosition !== undefined || item.echoMode !== undefined
            || item.placeholderText !== undefined
    }

    function mostrarControlesTemporal() {
        controlesVisibles = true
        if (reproductor.playbackState === MediaPlayer.PlayingState && !cargandoEpisodio
                && !enBuffer && !atasco && errorRepro === "" && !panelAbierto
                && !finDeEpisodio) {
            ocultarControles.restart()
        } else {
            ocultarControles.stop()
        }
    }

    function confirmarIcono(nombre) {
        iconoCentral = nombre
        iconoCentralVisible = true
        iconoTimer.restart()
    }

    function actualizarCarga() {
        if (!sesionIniciada || saliendo || !cargandoEpisodio) return
        if (reproductor.position > 0 && reproductor.playbackState !== MediaPlayer.StoppedState) {
            cargandoEpisodio = false
            ultimaPosicionVigilada = reproductor.position
            sinAvanceMs = 0
            enBuffer = false
            atasco = false
            mostrarControlesTemporal()
        }
    }

    function vigilarAvance() {
        if (!sesionIniciada || saliendo
                || reproductor.playbackState !== MediaPlayer.PlayingState) {
            sinAvanceMs = 0
            enBuffer = false
            return
        }
        if (reproductor.position !== ultimaPosicionVigilada) {
            ultimaPosicionVigilada = reproductor.position
            sinAvanceMs = 0
            enBuffer = false
            atasco = false
            return
        }
        sinAvanceMs += 500
        if (sinAvanceMs >= 2000 && !atasco) {
            cargandoEpisodio = false
            enBuffer = true
        }
        if (sinAvanceMs >= 4000) {
            cargandoEpisodio = false
            enBuffer = false
            atasco = true
            controlesVisibles = true
            ocultarControles.stop()
        }
    }

    function alternarPausa() {
        if (!sesionIniciada || cargandoEpisodio || atasco) {
            mostrarControlesTemporal()
            return
        }
        if (finDeEpisodio) {
            finDeEpisodio = false
            reproductor.setPosition(0)
            reproductor.play()
            confirmarIcono("play")
            mostrarControlesTemporal()
            return
        }
        if (reproductor.playbackState === MediaPlayer.PlayingState) {
            // Al pausar queda un indicador central permanente (icono de pausa y
            // texto «Pausa») hasta reanudar, en vez de un destello de 600 ms.
            reproductor.pause()
            iconoTimer.stop()
            iconoCentralVisible = false
            iconoCentral = ""
        } else {
            reproductor.play()
            confirmarIcono("play")
        }
        mostrarControlesTemporal()
    }

    function saltar(segundos) {
        if (!sesionIniciada || reproductor.duration <= 0) return
        var destino = Math.max(0, Math.min(reproductor.duration,
            reproductor.position + segundos * 1000))
        posicionARestaurar = destino / 1000
        ultimaPosicionVigilada = destino
        sinAvanceMs = 0
        enBuffer = false
        atasco = false
        reproductor.setPosition(destino)
        mostrarControlesTemporal()
    }

    function ajustarVolumen(delta) {
        var base = silenciado ? 0 : volumen
        if (delta > 0 && silenciado) base = volumenAntesDeSilenciar
        var nuevo = Math.max(0, Math.min(1, base + delta))
        volumen = nuevo
        silenciado = nuevo <= 0.0001
        if (!silenciado) volumenAntesDeSilenciar = nuevo
        mostrarControlesTemporal()
    }

    function alternarSilencio() {
        if (silenciado) {
            silenciado = false
            volumen = volumenAntesDeSilenciar > 0 ? volumenAntesDeSilenciar : 0.9
        } else {
            volumenAntesDeSilenciar = volumen > 0 ? volumen : 0.9
            silenciado = true
        }
        mostrarControlesTemporal()
    }

    function alternarPantallaCompleta() {
        if (!ventana) return
        if (pantallaCompleta) ventana.showNormal()
        else ventana.showFullScreen()
        mostrarControlesTemporal()
    }

    function alternarPanelAjustes(abierto) {
        panelAbierto = abierto !== undefined ? abierto : !panelAbierto
        mostrarControlesTemporal()
    }

    function elegirOtraFuente() {
        panelAbierto = true
        controlesVisibles = true
        ocultarControles.stop()
    }

    function cargarFuente(indice, posicionS) {
        if (!fuentes || indice < 0 || indice >= fuentes.length) return
        indiceFuente = indice
        indiceCambioPendiente = -1
        posicionARestaurar = Math.max(0, Number(posicionS) || 0)
        errorRepro = ""
        cargandoEpisodio = true
        enBuffer = false
        atasco = false
        finDeEpisodio = false
        sinAvanceMs = 0
        ultimaPosicionVigilada = -1
        controlesVisibles = true
        iconoCentralVisible = false
        iconoTimer.stop()
        reproductor.stop()
        reproductor.source = fuentes[indice].url || ""
        prepararSubtitulos(fuentes[indice])
        reproductor.play()
        actualizarCarga()
        mostrarControlesTemporal()
    }

    function elegirFuente(indice) {
        if (!fuentes || indice < 0 || indice >= fuentes.length) return
        cambioFuenteTimer.stop()
        var pos = posicionActual()
        fuentesFallidas = []
        indiceCambioPendiente = -1
        cargarFuente(indice, pos)
    }

    function manejarFalloFuente(mensaje) {
        if (!sesionIniciada || !fuentes || fuentes.length === 0) return
        if (indiceCambioPendiente >= 0) return
        var actual = indiceFuente
        if (fuentesFallidas.indexOf(actual) === -1) {
            fuentesFallidas = fuentesFallidas.concat([actual])
        }
        posicionARestaurar = Math.max(0, Number(posicionActual()))
        var siguiente = -1
        for (var i = 0; i < fuentes.length; i++) {
            if (fuentesFallidas.indexOf(i) === -1) {
                siguiente = i
                break
            }
        }
        var detalle = mensaje && String(mensaje).length > 0 ? String(mensaje) : Textos.t("repro.fuenteNoResponde")
        if (siguiente >= 0) {
            indiceCambioPendiente = siguiente
            errorRepro = Textos.t("repro.falloProbando", {
                fuente: etiquetaFuente(fuentes[actual]),
                detalle: detalle,
                siguiente: etiquetaFuente(fuentes[siguiente])
            })
            cambioFuenteTimer.restart()
        } else {
            errorRepro = Textos.t("repro.ningunaFuente", { detalle: detalle })
        }
    }

    function reintentar() {
        if (!episodeRef) return
        posicionARestaurar = posicionActual()
        var calidad = (fuentes && fuentes[indiceFuente]) ? fuentes[indiceFuente].quality : ""
        cargandoEpisodio = true
        enBuffer = false
        atasco = false
        sinAvanceMs = 0
        errorRepro = ""
        finDeEpisodio = false
        api.reproducirEpisodio(episodeRef.providerId, episodeRef.value, modo, calidad || "", true)
        mostrarControlesTemporal()
    }

    function textoSalto(salto) {
        if (!salto) return ""
        if (salto.type === "op") return Textos.t("repro.saltarOpening")
        if (salto.type === "ed") return Textos.t("repro.saltarEnding")
        return Textos.t("repro.saltarResumen")
    }

    function detenerSesion() {
        cambioFuenteTimer.stop()
        ocultarControles.stop()
        iconoTimer.stop()
        clicVideo.stop()
        indiceCambioPendiente = -1
        iconoCentralVisible = false
        panelAbierto = false
        // La posición y la duración se leen antes de parar: `stop()` las pone a cero.
        var pos = posicionActual()
        var dur = reproductor.duration > 0 ? reproductor.duration / 1000 : 0
        // Idempotente: si ya no hay sesión ni reproducción, no se pisa la última
        // posición guardada (la pantalla puede ocultarse dos veces seguidas).
        if (!sesionIniciada && watchId <= 0
                && reproductor.playbackState === MediaPlayer.StoppedState) {
            return
        }
        posicionAlCerrar = pos
        duracionAlCerrar = dur
        if (watchId > 0) {
            api.actualizarWatch(watchId, pos, dur)
            watchId = 0
        }
        sesionIniciada = false
        reproductor.stop()
        reproductor.source = ""
        saltos = []
        saltosPedidos = false
        cargandoEpisodio = false
        enBuffer = false
        atasco = false
        finDeEpisodio = false
        sinAvanceMs = 0
    }

    // Salida definitiva de la aplicación: parar sin navegar a la ficha.
    function prepararSalida() {
        saliendo = true
        detenerSesion()
    }

    function cerrarSesion() {
        detenerSesion()
        volver()
    }

    function irASiguiente() {
        if (!haySiguiente) return
        var siguienteEp = siguienteEpisodio
        detenerSesion()
        siguiente(siguienteEp)
    }

    // La ventana se ocultó a la bandeja, se minimizó o se cerró: si el
    // reproductor seguía siendo la pantalla actual, se sale de él como con Volver.
    function alOcultarVentana() {
        if (saliendo || !visible) {
            detenerSesion()
            return
        }
        cerrarSesion()
    }

    Keys.onPressed: function(event) {
        if (!pagina.visible) return
        var foco = pagina.ventana ? pagina.ventana.activeFocusItem : null
        if (pagina.esCampoTexto(foco)) return
        pagina.mostrarControlesTemporal()
        if (event.key === Qt.Key_Escape) {
            // Prioridad: 1) panel abierto, 2) pantalla completa, 3) salir al destino de Volver.
            if (pagina.panelAbierto) {
                pagina.panelAbierto = false
                event.accepted = true
                return
            }
            if (pagina.pantallaCompleta) {
                pagina.alternarPantallaCompleta()
                event.accepted = true
                return
            }
            event.accepted = true
            pagina.cerrarSesion()
            return
        }
        if (pagina.panelAbierto) return
        if (event.key === Qt.Key_Space || event.key === Qt.Key_K) {
            event.accepted = true
            pagina.alternarPausa()
            return
        }
        if (event.key === Qt.Key_Left) {
            event.accepted = true
            pagina.saltar((event.modifiers & Qt.ShiftModifier) ? -30 : -10)
            return
        }
        if (event.key === Qt.Key_Right) {
            event.accepted = true
            pagina.saltar((event.modifiers & Qt.ShiftModifier) ? 30 : 10)
            return
        }
        if (event.key === Qt.Key_Up) {
            event.accepted = true
            pagina.ajustarVolumen(0.05)
            return
        }
        if (event.key === Qt.Key_Down) {
            event.accepted = true
            pagina.ajustarVolumen(-0.05)
            return
        }
        if (event.key === Qt.Key_M) {
            event.accepted = true
            pagina.alternarSilencio()
            return
        }
        if (event.key === Qt.Key_F) {
            event.accepted = true
            pagina.alternarPantallaCompleta()
            return
        }
    }

    onControlesSiempreChanged: {
        if (controlesSiempre) {
            controlesVisibles = true
            ocultarControles.stop()
        } else {
            mostrarControlesTemporal()
        }
    }

    onFuentesChanged: {
        if (!fuentes || fuentes.length === 0) return
        actualizarEtiquetasFuentes()
        if (!sesionIniciada) {
            sesionIniciada = true
            watchId = 0
            posicionAlCerrar = 0
            duracionAlCerrar = 0
            fuentesFallidas = []
            indiceCambioPendiente = -1
            saltos = []
            saltosPedidos = false
            panelAbierto = false
            finDeEpisodio = false
            if (animeRef && episodeRef) {
                api.iniciarWatch(animeRef, episodeRef, modo, inicioS)
            }
            cargarFuente(0, inicioS)
        } else {
            // Una resolución nueva (reintento): conservar la posición y la calidad
            // elegida si sigue existiendo.
            var pos = posicionActual()
            var calidad = fuentes[indiceFuente] ? fuentes[indiceFuente].quality : ""
            var elegida = 0
            for (var i = 0; i < fuentes.length; i++) {
                if (calidad && fuentes[i].quality === calidad) {
                    elegida = i
                    break
                }
            }
            fuentesFallidas = []
            indiceCambioPendiente = -1
            cargarFuente(elegida, pos)
        }
    }

    Connections {
        target: api
        function onWatchIniciado(id) {
            if (id <= 0) return
            if (pagina.visible && pagina.sesionIniciada && !pagina.saliendo) {
                pagina.watchId = id
                return
            }
            // El alta llegó cuando la sesión ya se había cerrado: se guarda una
            // sola vez la última posición conocida para no dejar la fila huérfana.
            if (pagina.watchTardioCerrado === id) return
            pagina.watchTardioCerrado = id
            api.actualizarWatch(id, pagina.posicionAlCerrar, pagina.duracionAlCerrar)
        }
        function onSubtituloListo(url, cues) {
            if (url === pagina.subtituloActual) {
                pagina.cuesSubtitulo = cues
                pagina.errorSubtitulo = ""
            }
        }
        function onSubtituloFallido(url, mensaje) {
            if (url === pagina.subtituloActual) {
                pagina.cuesSubtitulo = []
                pagina.errorSubtitulo = Textos.t("repro.subtitulosFallidos", { mensaje: mensaje })
            }
        }
        function onSaltosListos(intervalos) {
            if (pagina.visible) pagina.saltos = intervalos
        }
    }

    // Capa superior invisible que sólo escucha hover: al estar siempre encima
    // del contenido, ocultar o mostrar barras bajo un cursor quieto no la hace
    // entrar ni salir. Sólo un cambio real de posición del puntero vuelve a
    // enseñar los controles; antes el patrón anterior reaccionaba al cambio de
    // elemento hover y los dejaba siempre visibles en bucle.
    Item {
        id: detectorRaton
        anchors.fill: parent
        z: 100
        HoverHandler {
            id: hoverRaton
            property point ultimoPunto: Qt.point(-100000, -100000)
            onHoveredChanged: {
                if (hovered) {
                    ultimoPunto = point.position
                    if (pagina.visible) pagina.mostrarControlesTemporal()
                } else {
                    ultimoPunto = Qt.point(-100000, -100000)
                }
            }
            onPointChanged: {
                if (!pagina.visible) return
                const p = point.position
                if (Math.abs(p.x - ultimoPunto.x) < 0.5
                        && Math.abs(p.y - ultimoPunto.y) < 0.5) {
                    return
                }
                ultimoPunto = p
                pagina.mostrarControlesTemporal()
            }
        }
    }

    MediaPlayer {
        id: reproductor
        videoOutput: salidaVideo
        audioOutput: AudioOutput {
            id: salida
            volume: pagina.silenciado ? 0 : pagina.volumen
        }
        onMediaStatusChanged: {
            if (mediaStatus === MediaPlayer.EndOfMedia) {
                if (pagina.sesionIniciada && pagina.visible && !pagina.saliendo) {
                    pagina.finDeEpisodio = true
                    pagina.controlesVisibles = true
                    ocultarControles.stop()
                }
                return
            }
            if (mediaStatus === MediaPlayer.LoadedMedia && pagina.sesionIniciada
                    && pagina.visible && !pagina.saliendo) {
                if (pagina.posicionARestaurar > 0) {
                    reproductor.setPosition(pagina.posicionARrestaurar * 1000)
                    pagina.posicionARestaurar = 0
                }
                reproductor.play()
                pagina.pedirSaltos()
            }
        }
        onDurationChanged: pagina.pedirSaltos()
        onPlaybackStateChanged: {
            pagina.actualizarCarga()
            if (reproductor.playbackState !== MediaPlayer.PlayingState) {
                pagina.enBuffer = false
                pagina.sinAvanceMs = 0
            }
            pagina.mostrarControlesTemporal()
        }
        onPositionChanged: {
            pagina.actualizarCarga()
            if (reproductor.position !== pagina.ultimaPosicionVigilada) {
                pagina.ultimaPosicionVigilada = reproductor.position
                pagina.sinAvanceMs = 0
                if (pagina.enBuffer || pagina.atasco) {
                    pagina.enBuffer = false
                    pagina.atasco = false
                }
            }
        }
        onErrorOccurred: function(error, mensaje) {
            if (error !== MediaPlayer.NoError) {
                pagina.cargandoEpisodio = false
                pagina.enBuffer = false
                pagina.manejarFalloFuente(mensaje)
            }
        }
    }

    Rectangle {
        anchors.fill: parent
        color: "#000000"

        VideoOutput {
            id: salidaVideo
            anchors.fill: parent
            fillMode: VideoOutput.PreserveAspectFit
        }
    }

    // Clic o toque en el vídeo: pausa/reproduce. Doble clic: pantalla completa.
    MouseArea {
        id: zonaVideo
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton
        onClicked: clicVideo.restart()
        onDoubleClicked: {
            clicVideo.stop()
            pagina.alternarPantallaCompleta()
        }
    }

    // Confirmación central grande (64 px) durante ~600 ms.
    Rectangle {
        visible: pagina.iconoCentralVisible && pagina.iconoCentral.length > 0
        anchors.centerIn: parent
        width: 104
        height: 104
        radius: 52
        color: "#99000000"
        z: 6
        Comp.Icono {
            objectName: "iconoCentral"
            anchors.centerIn: parent
            nombre: pagina.iconoCentral
            tamano: 64
            color: "#ffffff"
        }
    }

    // Mientras está en pausa, el símbolo queda fijo en el centro (no bloquea
    // el clic para reanudar ni tapa subtítulos).
    Rectangle {
        id: indicadorPausa
        objectName: "indicadorPausa"
        visible: pagina.enPausa && !pagina.iconoCentralVisible
        anchors.centerIn: parent
        width: 148
        height: 148
        radius: 74
        color: "#99000000"
        z: 6

        Column {
            anchors.centerIn: parent
            spacing: 4
            Comp.Icono {
                objectName: "iconoPausaPermanente"
                anchors.horizontalCenter: parent.horizontalCenter
                nombre: "pausa"
                tamano: 64
                color: "#ffffff"
            }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                text: Textos.t("repro.pausa")
                color: "#ffffff"
                font.family: Tema.fuente
                font.pixelSize: 12
                font.bold: true
            }
        }
    }

    // Carga, búfer y atasco: siempre se sabe qué está pasando.
    Rectangle {
        id: capaEstado
        visible: pagina.cargandoEpisodio || pagina.enBuffer || pagina.atasco
        anchors.centerIn: parent
        width: columnaEstado.implicitWidth + 56
        height: columnaEstado.implicitHeight + 40
        radius: 12
        color: "#b3000000"
        z: 7

        Column {
            id: columnaEstado
            anchors.centerIn: parent
            spacing: 12

            BusyIndicator {
                objectName: "spinnerCarga"
                anchors.horizontalCenter: parent.horizontalCenter
                running: pagina.cargandoEpisodio || (pagina.enBuffer && !pagina.atasco)
                visible: pagina.cargandoEpisodio || (pagina.enBuffer && !pagina.atasco)
                implicitWidth: 40
                implicitHeight: 40
            }

            Text {
                objectName: "estadoCarga"
                anchors.horizontalCenter: parent.horizontalCenter
                visible: pagina.cargandoEpisodio
                text: Textos.t("repro.cargando")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 16
                font.bold: true
            }

            Text {
                objectName: "estadoBuffer"
                anchors.horizontalCenter: parent.horizontalCenter
                visible: !pagina.cargandoEpisodio && pagina.enBuffer && !pagina.atasco
                text: Textos.t("repro.buffer")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 16
                font.bold: true
            }

            Column {
                visible: pagina.atasco
                spacing: 12

                Text {
                    objectName: "estadoAtasco"
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: Textos.t("repro.detenida")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 16
                    font.bold: true
                }

                Row {
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 10

                    Comp.Boton {
                        objectName: "botonReintentarAtasco"
                        texto: Textos.t("repro.reintentar")
                        icono: "reintentar"
                        variante: "primaria"
                        pequeno: true
                        focusPolicy: Qt.NoFocus
                        onPulsado: pagina.reintentar()
                    }
                    Comp.Boton {
                        objectName: "botonElegirFuente"
                        texto: Textos.t("repro.elegirFuente")
                        icono: "fuente"
                        variante: "secundaria"
                        pequeno: true
                        focusPolicy: Qt.NoFocus
                        onPulsado: pagina.elegirOtraFuente()
                    }
                }
            }
        }
    }

    Rectangle {
        id: barraSuperior
        objectName: "barraSuperior"
        visible: pagina.controlesVisibles || pagina.controlesSiempre
        opacity: visible ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: 120 } }
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        height: 64
        color: "#cc08080a"
        z: 8

        // Consume clics en el hueco de la barra para que no alternen el vídeo.
        MouseArea {
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.AllButtons
            onPressed: function(mouse) { mouse.accepted = true }
        }

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 20
            anchors.rightMargin: 20
            spacing: 12

            Comp.Boton {
                objectName: "botonVolver"
                texto: Textos.t("repro.volver")
                icono: "atras"
                variante: "secundaria"
                pequeno: true
                atajo: Textos.t("repro.atajoEscape")
                focusPolicy: Qt.NoFocus
                onPulsado: pagina.cerrarSesion()
            }

            Text {
                text: pagina.titulo
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 15
                font.bold: true
                elide: Text.ElideRight
                Layout.fillWidth: true
            }
        }
    }

    // Subtítulos: máximo 2 líneas, 22 px, fondo negro al 70 % (radio 4, relleno
    // de 12 px) y anclados 28 px sobre la barra de controles.
    Rectangle {
        visible: pagina.textoSubtitulo.length > 0
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: barraControles.top
        anchors.bottomMargin: 28
        width: Math.min(parent.width - 120, 920)
        height: textoSubtituloPintado.implicitHeight + 24
        radius: 4
        color: "#b3000000"
        z: 4

        Text {
            id: textoSubtituloPintado
            anchors.centerIn: parent
            width: parent.width - 24
            text: pagina.textoSubtitulo
            color: "#ffffff"
            font.family: Tema.fuente
            font.pixelSize: 22
            font.bold: true
            wrapMode: Text.WordWrap
            maximumLineCount: 2
            elide: Text.ElideRight
            horizontalAlignment: Text.AlignHCenter
        }
    }

    Comp.Boton {
        objectName: "botonSaltar"
        visible: pagina.saltoVisible !== null
            && (pagina.controlesVisibles || pagina.controlesSiempre)
        anchors.right: barraControles.right
        anchors.rightMargin: 24
        anchors.bottom: barraControles.top
        anchors.bottomMargin: 18
        texto: pagina.textoSalto(pagina.saltoVisible)
        icono: "saltar"
        pequeno: true
        variante: "primaria"
        focusPolicy: Qt.NoFocus
        z: 8
        onPulsado: {
            if (pagina.saltoVisible) {
                pagina.saltar(Number(pagina.saltoVisible.end) + 0.1 - Number(pagina.saltoVisible.start))
            }
        }
    }

    // Tarjeta de fin de episodio: siguiente episodio si la lista lo trae.
    Rectangle {
        visible: pagina.finDeEpisodio
        anchors.right: parent.right
        anchors.rightMargin: 24
        anchors.bottom: barraControles.top
        anchors.bottomMargin: 24
        width: 330
        height: 124
        radius: Tema.radio
        color: "#f20e0e13"
        border.color: Tema.regla
        border.width: 1
        z: 8

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 14
            spacing: 6

            Text {
                text: pagina.haySiguiente ? Textos.t("repro.siguiente") : Textos.t("repro.finEpisodio")
                color: Tema.acento
                font.family: Tema.fuente
                font.pixelSize: 12
                font.bold: true
            }
            Text {
                Layout.fillWidth: true
                text: pagina.haySiguiente
                    ? ((pagina.siguienteEpisodio.title || ("Episodio " + pagina.siguienteEpisodio.number)))
                    : Textos.t("repro.sinSiguiente")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 14
                font.bold: true
                elide: Text.ElideRight
            }
            Comp.Boton {
                objectName: "botonSiguienteEpisodio"
                visible: pagina.haySiguiente
                texto: Textos.t("repro.reproducirAhora")
                icono: "play"
                variante: "primaria"
                pequeno: true
                focusPolicy: Qt.NoFocus
                onPulsado: pagina.irASiguiente()
            }
            Comp.Boton {
                visible: !pagina.haySiguiente
                texto: Textos.t("repro.volverFicha")
                icono: "atras"
                variante: "secundaria"
                pequeno: true
                focusPolicy: Qt.NoFocus
                onPulsado: pagina.cerrarSesion()
            }
        }
    }

    Rectangle {
        id: barraControles
        objectName: "barraControles"
        visible: pagina.controlesVisibles || pagina.controlesSiempre
        opacity: visible ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: 120 } }
        anchors.bottom: parent.bottom
        anchors.left: parent.left
        anchors.right: parent.right
        height: 128
        color: "#d908080a"
        z: 8

        MouseArea {
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.AllButtons
            onPressed: function(mouse) { mouse.accepted = true }
        }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 14
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 10

                Text {
                    objectName: "tiempoActual"
                    text: Tema.duracion(reproductor.position / 1000)
                    color: Tema.texto
                    font.family: Tema.mono
                    font.pixelSize: 12
                }

                Slider {
                    id: barra
                    objectName: "barraProgreso"
                    Layout.fillWidth: true
                    from: 0
                    to: Math.max(1, reproductor.duration)
                    enabled: reproductor.duration > 0
                    focusPolicy: Qt.NoFocus
                    property real posicionAlEmpezar: 0
                    onPressedChanged: {
                        if (pressed) {
                            posicionAlEmpezar = value
                        } else if (value !== posicionAlEmpezar && reproductor.duration > 0) {
                            reproductor.setPosition(value)
                        }
                    }
                    onMoved: {
                        // Arrastrando sólo se mueve el tirador: se busca al soltar.
                        // Con teclado (sin pulsación) cada paso busca directamente.
                        if (!pressed && reproductor.duration > 0) reproductor.setPosition(value)
                    }
                }

                Binding {
                    target: barra
                    property: "value"
                    value: reproductor.position
                    when: !barra.pressed
                    restoreMode: Binding.RestoreNone
                }

                Text {
                    objectName: "tiempoRestante"
                    text: "-" + Tema.duracion(Math.max(0, reproductor.duration - reproductor.position) / 1000)
                    color: Tema.textoDim
                    font.family: Tema.mono
                    font.pixelSize: 12
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 6

                Comp.Boton {
                    objectName: "botonPlayPausa"
                    variante: "primaria"
                    grande: true
                    icono: reproductor.playbackState === MediaPlayer.PlayingState ? "pausa" : "play"
                    texto: reproductor.playbackState === MediaPlayer.PlayingState
                        ? Textos.t("repro.pausa") : Textos.t("repro.reproducir")
                    atajo: Textos.t("repro.atajoPlay")
                    enabled: !pagina.cargandoEpisodio && pagina.fuentes.length > 0
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.alternarPausa()
                }

                Comp.Boton {
                    objectName: "botonRetroceder"
                    variante: "icono"
                    icono: "retroceder10"
                    texto: Textos.t("repro.retroceder")
                    atajo: "←"
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.saltar(-10)
                }

                Comp.Boton {
                    objectName: "botonAvanzar"
                    variante: "icono"
                    icono: "avanzar10"
                    texto: Textos.t("repro.avanzar")
                    atajo: "→"
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.saltar(10)
                }

                Comp.Boton {
                    objectName: "botonSilencio"
                    variante: "icono"
                    icono: pagina.silenciado ? "silencio" : "volumen"
                    texto: pagina.silenciado
                        ? Textos.t("repro.activarSonido") : Textos.t("repro.silencio")
                    atajo: "M"
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.alternarSilencio()
                }

                Slider {
                    id: volumenSlider
                    objectName: "volumenSlider"
                    Layout.preferredWidth: 96
                    from: 0
                    to: 1
                    focusPolicy: Qt.NoFocus
                    onMoved: {
                        pagina.volumen = value
                        if (value > 0) {
                            pagina.silenciado = false
                            pagina.volumenAntesDeSilenciar = value
                        } else {
                            pagina.silenciado = true
                        }
                    }
                }

                Binding {
                    target: volumenSlider
                    property: "value"
                    value: pagina.silenciado ? 0 : pagina.volumen
                    when: !volumenSlider.pressed
                    restoreMode: Binding.RestoreNone
                }

                Item { Layout.fillWidth: true }

                // Un único acceso abre el panel que contiene fuentes y
                // subtítulos; antes tres botones distintos abrían la misma ventana.
                Comp.Boton {
                    objectName: "botonAjustesEpisodio"
                    variante: "secundaria"
                    pequeno: true
                    icono: "fuente"
                    texto: Textos.t("repro.ajustesEpisodio")
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.alternarPanelAjustes()
                }

                Comp.Boton {
                    objectName: "botonPantallaCompleta"
                    variante: "icono"
                    icono: "pantallaCompleta"
                    texto: pagina.pantallaCompleta
                        ? Textos.t("repro.salirPantallaCompleta") : Textos.t("repro.pantallaCompleta")
                    atajo: "F"
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.alternarPantallaCompleta()
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 12

                Text {
                    Layout.fillWidth: true
                    visible: pagina.errorRepro !== "" || pagina.errorSubtitulo !== ""
                    text: pagina.errorRepro !== "" ? pagina.errorRepro : pagina.errorSubtitulo
                    color: pagina.errorRepro !== "" ? Tema.peligro : Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 12
                    elide: Text.ElideRight
                }
            }
        }
    }

    // Panel lateral de ajustes del episodio: fuentes y subtítulos reales.
    Rectangle {
        id: panelAjustes
        objectName: "panelAjustes"
        visible: pagina.panelAbierto
        anchors.top: barraSuperior.bottom
        anchors.bottom: parent.bottom
        anchors.right: parent.right
        width: Math.min(360, parent.width - 40)
        color: "#f20e0e13"
        border.color: Tema.regla
        border.width: 1
        z: 9

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
            onPressed: function(mouse) { mouse.accepted = true }
        }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 18
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    Layout.fillWidth: true
                    text: Textos.t("repro.ajustesEpisodio")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 16
                    font.bold: true
                    elide: Text.ElideRight
                }
                Comp.Boton {
                    objectName: "botonCerrarPanel"
                    variante: "icono"
                    icono: "atras"
                    texto: Textos.t("repro.cerrarPanel")
                    atajo: Textos.t("repro.atajoEscape")
                    focusPolicy: Qt.NoFocus
                    onPulsado: pagina.alternarPanelAjustes(false)
                }
            }

            ScrollView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                contentWidth: availableWidth

                Column {
                    width: parent.width
                    spacing: 8

                    Text {
                        text: Textos.t("repro.fuente")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        font.bold: true
                    }

                    Repeater {
                        model: pagina.fuentes
                        delegate: Comp.Boton {
                            width: parent.width
                            variante: index === pagina.indiceFuente ? "primaria" : "secundaria"
                            pequeno: true
                            texto: pagina.etiquetaFuente(modelData)
                            focusPolicy: Qt.NoFocus
                            onPulsado: pagina.elegirFuente(index)
                        }
                    }

                    Item { width: 1; height: 6 }

                    Text {
                        text: Textos.t("repro.subtitulosTitulo")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        font.bold: true
                    }

                    Repeater {
                        model: pagina.etiquetasSubtitulo
                        delegate: Comp.Boton {
                            width: parent.width
                            variante: index === pagina.indiceSubtitulo ? "primaria" : "secundaria"
                            pequeno: true
                            texto: modelData
                            focusPolicy: Qt.NoFocus
                            onPulsado: pagina.activarSubtitulo(index)
                        }
                    }
                }
            }
        }
    }

    Timer {
        id: clicVideo
        interval: 220
        repeat: false
        onTriggered: pagina.alternarPausa()
    }

    Timer {
        id: iconoTimer
        interval: 600
        repeat: false
        onTriggered: pagina.iconoCentralVisible = false
    }

    Timer {
        id: ocultarControles
        interval: 3000
        repeat: false
        onTriggered: {
            if (reproductor.playbackState === MediaPlayer.PlayingState
                    && !pagina.controlesSiempre) {
                pagina.controlesVisibles = false
            }
        }
    }

    Timer {
        id: vigilancia
        interval: 500
        repeat: true
        running: pagina.visible && pagina.sesionIniciada && !pagina.saliendo
            && reproductor.playbackState === MediaPlayer.PlayingState
        onTriggered: pagina.vigilarAvance()
    }

    Timer {
        id: cambioFuenteTimer
        interval: 300
        repeat: false
        onTriggered: {
            if (!pagina.visible || pagina.indiceCambioPendiente < 0) return
            var indice = pagina.indiceCambioPendiente
            pagina.indiceCambioPendiente = -1
            pagina.cargarFuente(indice, pagina.posicionARestaurar)
        }
    }

    Timer {
        interval: 10000
        repeat: true
        running: pagina.visible && pagina.ventanaVisible && !pagina.saliendo
            && reproductor.playbackState === MediaPlayer.PlayingState && pagina.watchId > 0
        onTriggered: {
            if (!pagina.visible || pagina.saliendo || pagina.watchId <= 0) return
            api.actualizarWatch(pagina.watchId, reproductor.position / 1000, reproductor.duration / 1000)
        }
    }

    Connections {
        target: pagina.ventana
        function onVisibleChanged() {
            if (!target.visible) pagina.alOcultarVentana()
        }
        function onVisibilityChanged() {
            if (target.visibility === Window.Minimized) pagina.alOcultarVentana()
        }
    }

    onVisibleChanged: {
        if (!visible) {
            ocultarControles.stop()
            iconoTimer.stop()
            iconoCentralVisible = false
            panelAbierto = false
            detenerSesion()
        } else {
            controlesVisibles = true
            mostrarControlesTemporal()
            forceActiveFocus()
        }
    }

    Component.onCompleted: {
        if (visible) forceActiveFocus()
    }
}
