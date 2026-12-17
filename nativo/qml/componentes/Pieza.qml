import QtQuick
import ".."

Item {
    id: raiz
    property var item: ({})
    property int ancho: 158
    property bool mostrarQuitar: false
    signal abierto(string proveedor, string referencia)
    signal quitar()

    readonly property string titulo: (item && item.title) ? String(item.title) : ""
    readonly property var ref: (item && item.ref) ? item.ref : ({})
    readonly property string proveedor: (ref && ref.providerId) ? String(ref.providerId) : ((item && item.providerId) ? String(item.providerId) : "")
    readonly property string referencia: (ref && ref.value) ? String(ref.value) : ""
    readonly property int anyo: (item && item.year !== undefined) ? Number(item.year) : 0
    readonly property int episodio: (item && item.episodeNumber !== undefined) ? Number(item.episodeNumber) : 0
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

    width: ancho
    height: mostrarQuitar ? 292 : 252

    Rectangle {
        id: portada
        width: parent.width
        height: 204
        radius: Tema.radio
        color: Tema.colorPara(raiz.titulo)
        border.color: raton.containsMouse ? Tema.acento : Tema.regla
        border.width: 1
        clip: true

        Rectangle {
            anchors.fill: parent
            radius: parent.radius
            gradient: Gradient {
                GradientStop { position: 0.0; color: Qt.lighter(portada.color, 1.45) }
                GradientStop { position: 1.0; color: Qt.darker(portada.color, 1.5) }
            }
        }

        Text {
            anchors.centerIn: parent
            text: Tema.iniciales(raiz.titulo)
            color: Tema.texto
            opacity: 0.92
            font.family: Tema.fuente
            font.pixelSize: 46
            font.bold: true
        }

        Image {
            id: imagenPortada
            anchors.fill: parent
            visible: status === Image.Ready
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            sourceSize.width: Math.max(1, Math.round(portada.width * 2))
            sourceSize.height: Math.max(1, Math.round(portada.height * 2))
            // `revision` sólo sirve como aviso para reevaluar `cargada`: la URL
            // no lleva la revisión global, así que otra portada que llegue no
            // recarga ni parpadea las tarjetas ya pintadas.
            source: raiz.idPortada.length > 0 && portadas.revision >= 0
                && portadas.cargada(raiz.idPortada)
                ? "image://portada/" + raiz.idPortada
                : ""
        }

        Rectangle {
            visible: raiz.anyo > 0
            anchors.left: parent.left
            anchors.top: parent.top
            anchors.margins: 10
            width: textoAno.implicitWidth + 14
            height: 22
            radius: 3
            color: Tema.insigniaFondo
            Text {
                id: textoAno
                anchors.centerIn: parent
                text: raiz.anyo > 0 ? String(raiz.anyo) : ""
                color: Tema.insigniaTexto
                font.family: Tema.mono
                font.pixelSize: 11
            }
        }

        Rectangle {
            visible: raiz.episodio > 0
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            anchors.margins: 10
            width: textoEpisodio.implicitWidth + 14
            height: 22
            radius: 3
            color: Tema.insigniaFondo
            Text {
                id: textoEpisodio
                anchors.centerIn: parent
                text: raiz.episodio > 0 ? ("E" + raiz.episodio) : ""
                color: Tema.insigniaAcento
                font.family: Tema.mono
                font.pixelSize: 11
                font.bold: true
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

    Text {
        anchors.top: portada.bottom
        anchors.topMargin: 9
        width: parent.width
        text: raiz.titulo
        color: Tema.texto
        font.family: Tema.fuente
        font.pixelSize: 13
        font.bold: true
        elide: Text.ElideRight
        maximumLineCount: 1
    }

    Text {
        anchors.top: portada.bottom
        anchors.topMargin: 27
        width: parent.width
        text: raiz.proveedor
        color: Tema.textoDim
        font.family: Tema.mono
        font.pixelSize: 10
        elide: Text.ElideRight
        maximumLineCount: 1
    }

    Boton {
        objectName: "botonQuitarHistorial"
        visible: raiz.mostrarQuitar
        anchors.top: parent.top
        anchors.topMargin: 252
        width: parent.width
        pequeno: true
        texto: Textos.t("inicio.quitarHistorial")
        onPulsado: raiz.quitar()
    }
}
