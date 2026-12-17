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

    readonly property var ventana: Window.window
    readonly property bool ventanaVisible: ventana ? ventana.visible : true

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

    function cargarFuente(indice, posicionS) {
        if (!fuentes || indice < 0 || indice >= fuentes.length) return
        indiceFuente = indice
        indiceCambioPendiente = -1
        posicionARestaurar = Math.max(0, Number(posicionS) || 0)
        errorRepro = ""
        reproductor.stop()
        reproductor.source = fuentes[indice].url || ""
        prepararSubtitulos(fuentes[indice])
        reproductor.play()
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
        posicionARestaurar = Math.max(0, posicionActual())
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
        api.reproducirEpisodio(episodeRef.providerId, episodeRef.value, modo, calidad || "", true)
    }

    function textoSalto(salto) {
        if (!salto) return ""
        if (salto.type === "op") return Textos.t("repro.saltarOpening")
        if (salto.type === "ed") return Textos.t("repro.saltarEnding")
        return Textos.t("repro.saltarResumen")
    }

    function detenerSesion() {
        cambioFuenteTimer.stop()
        indiceCambioPendiente = -1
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

    // La ventana se ocultó a la bandeja, se minimizó o se cerró: si el
    // reproductor seguía siendo la pantalla actual, se sale de él como con Volver.
    function alOcultarVentana() {
        if (saliendo || !visible) {
            detenerSesion()
            return
        }
        cerrarSesion()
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

    MediaPlayer {
        id: reproductor
        videoOutput: salidaVideo
        audioOutput: AudioOutput {
            id: salida
            volume: 0.9
        }
        onMediaStatusChanged: {
            if (mediaStatus === MediaPlayer.LoadedMedia && pagina.sesionIniciada
                    && pagina.visible && !pagina.saliendo) {
                if (pagina.posicionARestaurar > 0) {
                    reproductor.setPosition(pagina.posicionARestaurar * 1000)
                    pagina.posicionARestaurar = 0
                }
                reproductor.play()
                pagina.pedirSaltos()
            }
        }
        onDurationChanged: pagina.pedirSaltos()
        onErrorOccurred: function(error, mensaje) {
            if (error !== MediaPlayer.NoError) pagina.manejarFalloFuente(mensaje)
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

    Rectangle {
        id: barraSuperior
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        height: 64
        color: "#cc08080a"
        z: 2

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 20
            anchors.rightMargin: 20
            spacing: 12

            Comp.Boton {
                texto: Textos.t("repro.volver")
                pequeno: true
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

            ComboBox {
                id: selectorFuente
                Layout.preferredWidth: 176
                model: pagina.etiquetasFuentes
                enabled: pagina.fuentes.length > 1
                font.family: Tema.fuente
                font.pixelSize: 12
                palette.text: Tema.texto
                palette.windowText: Tema.texto
                palette.buttonText: Tema.texto
                palette.window: Tema.elevada
                palette.button: Tema.elevada
                palette.mid: "#44444f"
                palette.dark: "#22222a"
                palette.light: "#44444f"
                onActivated: function(index) { pagina.elegirFuente(index) }
                Binding {
                    target: selectorFuente
                    property: "currentIndex"
                    value: pagina.indiceFuente
                    when: !selectorFuente.popup.visible
                    restoreMode: Binding.RestoreNone
                }
            }

            ComboBox {
                id: selectorSubtitulo
                Layout.preferredWidth: 156
                model: pagina.etiquetasSubtitulo
                enabled: pagina.pistasSubtitulo.length > 0
                font.family: Tema.fuente
                font.pixelSize: 12
                palette.text: Tema.texto
                palette.windowText: Tema.texto
                palette.buttonText: Tema.texto
                palette.window: Tema.elevada
                palette.button: Tema.elevada
                palette.mid: "#44444f"
                palette.dark: "#22222a"
                palette.light: "#44444f"
                onActivated: function(index) { pagina.activarSubtitulo(index) }
                Binding {
                    target: selectorSubtitulo
                    property: "currentIndex"
                    value: pagina.indiceSubtitulo
                    when: !selectorSubtitulo.popup.visible
                    restoreMode: Binding.RestoreNone
                }
            }
        }
    }

    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: barraControles.top
        anchors.bottomMargin: 22
        width: Math.min(parent.width - 120, 920)
        text: pagina.textoSubtitulo
        visible: text.length > 0
        color: "#ffffff"
        style: Text.Outline
        styleColor: "#000000"
        font.family: Tema.fuente
        font.pixelSize: 24
        font.bold: true
        wrapMode: Text.WordWrap
        horizontalAlignment: Text.AlignHCenter
        z: 4
    }

    Comp.Boton {
        visible: pagina.saltoVisible !== null
        anchors.right: barraControles.right
        anchors.rightMargin: 24
        anchors.bottom: barraControles.top
        anchors.bottomMargin: 18
        texto: pagina.textoSalto(pagina.saltoVisible)
        pequeno: true
        destacado: true
        z: 5
        onPulsado: {
            if (pagina.saltoVisible) {
                reproductor.setPosition(Number(pagina.saltoVisible.end) * 1000 + 100)
            }
        }
    }

    Rectangle {
        id: barraControles
        anchors.bottom: parent.bottom
        anchors.left: parent.left
        anchors.right: parent.right
        height: 118
        color: "#cc08080a"
        z: 2

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 16
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 12

                Comp.Boton {
                    texto: reproductor.playbackState === MediaPlayer.PlayingState ? Textos.t("repro.pausa") : Textos.t("repro.reproducir")
                    pequeno: true
                    destacado: true
                    onPulsado: {
                        if (reproductor.playbackState === MediaPlayer.PlayingState) reproductor.pause()
                        else reproductor.play()
                    }
                }

                Text {
                    text: Tema.duracion(reproductor.position / 1000)
                    color: Tema.texto
                    font.family: Tema.mono
                    font.pixelSize: 12
                }

                Slider {
                    id: barra
                    Layout.fillWidth: true
                    from: 0
                    to: Math.max(1, reproductor.duration)
                    enabled: reproductor.duration > 0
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
                    text: Tema.duracion(reproductor.duration / 1000)
                    color: Tema.textoDim
                    font.family: Tema.mono
                    font.pixelSize: 12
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

                Comp.Boton {
                    visible: pagina.errorRepro !== "" && pagina.fuentes.length > 0
                        && pagina.fuentesFallidas.length >= pagina.fuentes.length
                    texto: Textos.t("repro.reintentar")
                    pequeno: true
                    onPulsado: pagina.reintentar()
                }
            }
        }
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
        if (!visible) detenerSesion()
    }
}
