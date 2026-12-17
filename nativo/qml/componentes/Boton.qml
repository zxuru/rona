import QtQuick
import ".."

Rectangle {
    id: raiz
    property string texto: ""
    property bool destacado: false
    property bool pequeno: false
    signal pulsado()

    implicitWidth: etiqueta.implicitWidth + (pequeno ? 26 : 38)
    implicitHeight: pequeno ? 32 : 42
    radius: 6
    color: raton.pressed
        ? (destacado ? Tema.acentoFuerte : Tema.presionado)
        : (destacado ? Tema.acento : Tema.elevada)
    border.color: destacado ? "transparent" : Tema.bordeFuerte
    border.width: 1
    opacity: raton.enabled ? 1 : 0.45

    Text {
        id: etiqueta
        anchors.centerIn: parent
        text: raiz.texto
        color: raiz.destacado ? Tema.textoSobreAcento : Tema.texto
        font.family: Tema.fuente
        font.pixelSize: raiz.pequeno ? 12 : 14
        font.bold: true
    }

    MouseArea {
        id: raton
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        enabled: raiz.enabled
        onClicked: raiz.pulsado()
    }
}
