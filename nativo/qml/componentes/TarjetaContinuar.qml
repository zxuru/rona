import QtQuick
import ".."

// Tarjeta ancha de «Continuar viendo»: portada a la izquierda, episodio, barra
// de progreso y minutos restantes; el botón de reproducción crece al pasar el
// ratón, como en la tarjeta WinUI.
Item {
    id: raiz
    property var item: ({})
    signal abierto(string proveedor, string referencia)
    signal quitar()

    readonly property var animeRef: (item && item.animeRef) ? item.animeRef : ((item && item.ref) ? item.ref : ({}))
    readonly property string proveedor: animeRef && animeRef.providerId ? String(animeRef.providerId) : ""
    readonly property string referencia: animeRef && animeRef.value ? String(animeRef.value) : ""
    readonly property string titulo: item && item.title ? String(item.title) : ""
    readonly property int episodio: item && item.episodeNumber !== undefined ? Number(item.episodeNumber) : 0
    readonly property real progreso: {
        if (!item) return 0
        if (item.ratio !== undefined) return Math.max(0, Math.min(1, Number(item.ratio) || 0))
        if (Number(item.durationS) > 0) {
            return Math.max(0, Math.min(1, (Number(item.positionS) || 0) / Number(item.durationS)))
        }
        return 0
    }
    readonly property int minutosRestantes: {
        if (!item || Number(item.durationS) <= 0) return 0
        var resto = Math.max(0, Number(item.durationS) - (Number(item.positionS) || 0))
        return resto > 0 ? Math.max(1, Math.ceil(resto / 60)) : 0
    }
    readonly property string idPortada: proveedor.length > 0 && referencia.length > 0
        ? portadas.idPara(proveedor, referencia) : ""
    property string portadaSolicitada: ""

    function solicitarPortada() {
        if (idPortada.length === 0 || portadaSolicitada === idPortada) return
        portadaSolicitada = idPortada
        portadas.solicitar(proveedor, referencia)
    }

    onIdPortadaChanged: solicitarPortada()
    Component.onCompleted: solicitarPortada()

    width: 356
    height: 140

    Rectangle {
        anchors.fill: parent
        radius: 16
        color: raton.containsMouse ? Tema.elevada : Tema.superficie
        border.color: raton.containsMouse ? Tema.bordeHover : Tema.regla
        border.width: 1
        clip: true

        Rectangle {
            id: bloquePortada
            width: 96
            height: parent.height
            color: Tema.colorPara(raiz.titulo)
            clip: true

            Rectangle {
                anchors.fill: parent
                gradient: Gradient {
                    GradientStop { position: 0.0; color: Qt.lighter(Tema.colorPara(raiz.titulo), 1.25) }
                    GradientStop { position: 1.0; color: Qt.darker(Tema.colorPara(raiz.titulo), 1.55) }
                }
            }

            Text {
                anchors.centerIn: parent
                visible: imagenPortada.status !== Image.Ready
                text: Tema.iniciales(raiz.titulo)
                color: Tema.texto
                opacity: 0.55
                font.family: Tema.fuente
                font.pixelSize: 26
                font.bold: true
            }

            Image {
                id: imagenPortada
                anchors.fill: parent
                visible: status === Image.Ready
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                cache: false
                sourceSize.width: 192
                sourceSize.height: 280
                source: raiz.idPortada.length > 0 && portadas.revision >= 0
                    && portadas.cargada(raiz.idPortada)
                    ? "image://portada/" + raiz.idPortada : ""
            }
        }

        Column {
            anchors.left: bloquePortada.right
            anchors.leftMargin: 14
            anchors.right: parent.right
            anchors.rightMargin: 58
            anchors.verticalCenter: parent.verticalCenter
            spacing: 6

            Text {
                width: parent.width
                text: raiz.titulo
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 15
                font.bold: true
                wrapMode: Text.WordWrap
                maximumLineCount: 2
                elide: Text.ElideRight
                lineHeight: 1.2
            }

            Text {
                text: raiz.episodio > 0
                    ? (Textos.idioma === "en" ? "Episode " + raiz.episodio : "Episodio " + raiz.episodio)
                    : ""
                color: Tema.acentoClaro
                font.family: Tema.fuente
                font.pixelSize: 12
                font.bold: true
            }

            Rectangle {
                width: parent.width
                height: 4
                radius: 2
                color: Tema.nombre === "light" ? "#E3D6C7" : "#2C2236"

                Rectangle {
                    width: parent.width * raiz.progreso
                    height: parent.height
                    radius: 2
                    color: Tema.acento
                }
            }

            Text {
                text: raiz.minutosRestantes > 0
                    ? Textos.t("inicio.minRestantes", { min: raiz.minutosRestantes }) : ""
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 11
            }
        }

        // Halo y círculo de reproducción: crecen suavemente con el hover.
        Item {
            id: play
            width: 48
            height: 48
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter

            Rectangle {
                anchors.centerIn: parent
                width: 48
                height: 48
                radius: 24
                color: "#59FF6A3D"
                opacity: raton.containsMouse ? 1 : 0
                scale: raton.containsMouse ? 1 : 0.8
                Behavior on opacity { NumberAnimation { duration: 140 } }
                Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
            }

            Rectangle {
                anchors.centerIn: parent
                width: 36
                height: 36
                radius: 18
                gradient: Gradient {
                    GradientStop { position: 0.0; color: Tema.acentoClaro }
                    GradientStop { position: 1.0; color: Tema.acentoFuerte }
                }
                scale: raton.containsMouse ? 1.1 : 1
                Behavior on scale { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }

                Text {
                    anchors.centerIn: parent
                    anchors.horizontalCenterOffset: 2
                    text: "▶"
                    color: "#200E07"
                    font.family: Tema.fuente
                    font.pixelSize: raton.containsMouse ? 14 : 12
                    Behavior on font.pixelSize { NumberAnimation { duration: 140 } }
                }
            }
        }

        MouseArea {
            id: raton
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: raiz.abierto(raiz.proveedor, raiz.referencia)
        }
    }

    Rectangle {
        visible: raton.containsMouse || botonQuitar.containsMouse
        anchors.top: parent.top
        anchors.topMargin: 6
        anchors.right: parent.right
        anchors.rightMargin: 6
        width: 26
        height: 26
        radius: 13
        color: botonQuitar.containsMouse ? Tema.peligro : Qt.rgba(0.043, 0.031, 0.059, 0.78)
        z: 4
        Text {
            anchors.centerIn: parent
            text: "×"
            color: Tema.texto
            font.family: Tema.fuente
            font.pixelSize: 16
            font.bold: true
        }
        MouseArea {
            id: botonQuitar
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: raiz.quitar()
        }
    }
}
