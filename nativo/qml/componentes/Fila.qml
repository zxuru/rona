import QtQuick
import ".."

Column {
    id: raiz
    property string titulo: ""
    property var items: []
    property bool permitirQuitar: false
    signal abierto(string proveedor, string referencia)
    signal quitar(var item)

    spacing: 12
    visible: items && items.length > 0

    Text {
        text: raiz.titulo
        color: Tema.texto
        font.family: Tema.fuente
        font.pixelSize: 20
        font.bold: true
    }

    ListView {
        id: lista
        width: parent.width
        height: raiz.permitirQuitar ? 302 : 260
        orientation: ListView.Horizontal
        spacing: 14
        clip: true
        model: raiz.items
        boundsBehavior: Flickable.StopAtBounds

        delegate: Pieza {
            item: modelData
            mostrarQuitar: raiz.permitirQuitar
            onAbierto: function(proveedor, referencia) {
                raiz.abierto(proveedor, referencia)
            }
            onQuitar: raiz.quitar(modelData)
        }

        WheelHandler {
            acceptedDevices: PointerDevice.Mouse
            onWheel: function(evento) {
                var maximo = Math.max(0, lista.contentWidth - lista.width)
                lista.contentX = Math.max(0, Math.min(maximo, lista.contentX - evento.angleDelta.y))
            }
        }
    }
}
