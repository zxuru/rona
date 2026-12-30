import QtQuick
import QtQuick.Controls.Basic as Basic
import ".."

// Tarjeta del Historial: portada, episodio, avance, estado y fecha. La X quita
// ese episodio del historial y la tarjeta abre la ficha para retomarlo.
Item {
    id: raiz
    property var item: ({})
    signal abierto(string proveedor, string referencia)
    signal quitar()

    readonly property var animeRef: (item && item.animeRef) ? item.animeRef : (item && item.ref ? item.ref : ({}))
    readonly property string proveedor: animeRef && animeRef.providerId ? String(animeRef.providerId) : ""
    readonly property string referencia: animeRef && animeRef.value ? String(animeRef.value) : ""
    readonly property string titulo: item && item.title ? String(item.title) : ""
    readonly property int episodio: item && item.episodeNumber !== undefined ? Number(item.episodeNumber) : 0
    readonly property bool terminado: !!item && item.finished === true
    readonly property real progreso: item ? Math.max(0, Math.min(1, Number(item.ratio) || 0)) : 0
    readonly property int minutosRestantes: {
        if (!item || Number(item.durationS) <= 0) return 0
        var resto = Math.max(0, Number(item.durationS) - (Number(item.positionS) || 0))
        return resto > 0 ? Math.max(1, Math.ceil(resto / 60)) : 0
    }
    readonly property string estadoFecha: {
        var estado = terminado ? Textos.t("historial.visto") : Textos.t("historial.enCurso")
        if (!terminado && minutosRestantes > 0) {
            estado += " · " + Textos.t("historial.restante", { min: minutosRestantes })
        }
        var fecha = Tema.fecha(item ? item.watchedAt : "")
        return fecha.length > 0 ? estado + "  ·  " + fecha : estado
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
            anchors.rightMargin: 38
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
                text: raiz.episodio > 0 ? Textos.t("historial.ep", { n: raiz.episodio }) : ""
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
                    color: raiz.terminado ? Tema.exito : Tema.acento
                }
            }

            Text {
                width: parent.width
                text: raiz.estadoFecha
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 11
                elide: Text.ElideRight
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
        objectName: "botonQuitarHistorialPagina"
        visible: raton.containsMouse || botonQuitar.containsMouse
        anchors.top: parent.top
        anchors.topMargin: 7
        anchors.right: parent.right
        anchors.rightMargin: 7
        width: 28
        height: 28
        radius: 14
        color: botonQuitar.containsMouse ? Tema.peligro : Tema.hover
        z: 4

        Text {
            anchors.centerIn: parent
            text: "×"
            color: Tema.texto
            font.family: Tema.fuente
            font.pixelSize: 17
            font.bold: true
        }
        MouseArea {
            id: botonQuitar
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: raiz.quitar()
        }

        Basic.ToolTip.visible: botonQuitar.containsMouse
        Basic.ToolTip.text: Textos.t("historial.quitar")
        Basic.ToolTip.delay: 350
    }
}
