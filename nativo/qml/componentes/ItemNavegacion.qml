import QtQuick
import QtQuick.Controls.Basic as Basic
import ".."

// Elemento de la barra lateral al estilo WinUI: 44 px de alto, icono de 18,
// fondo coral suave cuando está activo y tooltip cuando la barra está colapsada.
Item {
    id: raiz
    property string clave: ""
    property string etiqueta: ""
    property string icono: ""
    property bool activo: false
    property bool expandido: true
    signal pulsado()

    width: parent ? parent.width : 0
    height: 44

    Rectangle {
        anchors.fill: parent
        radius: 10
        color: raiz.activo ? Tema.acentoSuave
            : (raton.containsMouse ? (Tema.nombre === "light" ? "#F4EADF" : "#1E1629")
                                   : "transparent")
        Behavior on color { ColorAnimation { duration: 100 } }
    }

    Icono {
        anchors.verticalCenter: parent.verticalCenter
        x: raiz.expandido ? 12 : (raiz.width - 18) / 2
        nombre: raiz.icono
        tamano: 18
        color: raiz.activo ? Tema.acentoClaro
            : (raton.containsMouse ? Tema.texto : Tema.textoDim)
    }

    Text {
        visible: raiz.expandido
        anchors.verticalCenter: parent.verticalCenter
        anchors.left: parent.left
        anchors.leftMargin: 42
        anchors.right: parent.right
        anchors.rightMargin: 8
        text: raiz.etiqueta
        color: raiz.activo ? Tema.acentoClaro
            : (raton.containsMouse ? Tema.texto : Tema.textoDim)
        font.family: Tema.fuente
        font.pixelSize: 15
        font.bold: true
        elide: Text.ElideRight
    }

    MouseArea {
        id: raton
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: raiz.pulsado()
    }

    Basic.ToolTip.visible: raton.containsMouse && !raiz.expandido
    Basic.ToolTip.text: raiz.etiqueta
    Basic.ToolTip.delay: 350
}
