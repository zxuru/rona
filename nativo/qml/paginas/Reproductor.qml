import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import QtMultimedia
import "../tema.js" as Tema
import "../componentes" as Comp

Item {
    id: pagina
    property var fuente: null
    property string titulo: ""
    property var animeRef: null
    property var episodeRef: null
    property string modo: "sub"
    property double inicioS: 0
    property double watchId: 0
    property string errorRepro: ""

    signal volver()

    function cargar() {
        errorRepro = ""
        watchId = 0
        reproductor.stop()
        reproductor.source = (fuente && fuente.url) ? fuente.url : ""
        reproductor.play()
        if (animeRef && episodeRef) {
            api.iniciarWatch(animeRef, episodeRef, modo, inicioS)
        }
    }

    onFuenteChanged: {
        if (fuente && fuente.url) cargar()
    }

    Connections {
        target: api
        function onWatchIniciado(id) {
            if (pagina.visible) pagina.watchId = id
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
            if (mediaStatus === MediaPlayer.LoadedMedia) {
                if (pagina.inicioS > 0) reproductor.setPosition(pagina.inicioS * 1000)
                reproductor.play()
            }
        }
        onErrorOccurred: function(error, mensaje) {
            if (error !== MediaPlayer.NoError) pagina.errorRepro = mensaje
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
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        height: 62
        color: "#b308080a"

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 20
            anchors.rightMargin: 20
            spacing: 14

            Comp.Boton {
                texto: "← Volver"
                pequeno: true
                onPulsado: {
                    reproductor.stop()
                    pagina.volver()
                }
            }

            Text {
                text: pagina.titulo
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 16
                font.bold: true
                elide: Text.ElideRight
                Layout.fillWidth: true
            }

            Text {
                visible: !!(pagina.fuente && pagina.fuente.kind)
                text: pagina.fuente && pagina.fuente.kind ? (String(pagina.fuente.kind).toUpperCase() + (pagina.fuente.quality ? " · " + pagina.fuente.quality : "")) : ""
                color: Tema.textoDim
                font.family: Tema.mono
                font.pixelSize: 11
            }
        }
    }

    Rectangle {
        anchors.bottom: parent.bottom
        anchors.left: parent.left
        anchors.right: parent.right
        height: 92
        color: "#cc08080a"

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 16
            spacing: 8

            RowLayout {
                Layout.fillWidth: true
                spacing: 12

                Comp.Boton {
                    texto: reproductor.playbackState === MediaPlayer.PlayingState ? "Pausa" : "Reproducir"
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
                    onMoved: reproductor.setPosition(value)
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

            Text {
                visible: pagina.errorRepro !== ""
                text: "No se pudo reproducir: " + pagina.errorRepro
                color: Tema.peligro
                font.family: Tema.fuente
                font.pixelSize: 12
            }
        }
    }

    Timer {
        interval: 10000
        repeat: true
        running: reproductor.playbackState === MediaPlayer.PlayingState && pagina.watchId > 0
        onTriggered: api.actualizarWatch(pagina.watchId, reproductor.position / 1000, reproductor.duration / 1000)
    }

    onVisibleChanged: {
        if (!visible) {
            if (pagina.watchId > 0) {
                api.actualizarWatch(pagina.watchId, reproductor.position / 1000, reproductor.duration / 1000)
                pagina.watchId = 0
            }
            reproductor.stop()
        }
    }
}
