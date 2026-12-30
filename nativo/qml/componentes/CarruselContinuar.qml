import QtQuick
import ".."

// Fila «Continuar viendo» con tarjetas anchas de 356×140 y una tarjeta por obra.
Column {
    id: raiz
    property string titulo: ""
    property string conteo: ""
    property var items: []
    signal abierto(string proveedor, string referencia)
    signal quitar(var item)

    spacing: 10
    visible: items && items.length > 0

    Item {
        visible: raiz.titulo.length > 0 || raiz.conteo.length > 0
        width: parent.width
        height: visible ? 30 : 0

        Row {
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            spacing: 10
            Text {
                id: tituloTexto
                text: raiz.titulo
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 22
                font.bold: true
            }
            Text {
                visible: raiz.conteo.length > 0
                anchors.baseline: tituloTexto.baseline
                text: raiz.conteo
                color: Tema.textoMuted
                font.family: Tema.fuente
                font.pixelSize: 12
            }
        }
    }

    ListView {
        id: lista
        width: parent.width
        height: 154
        orientation: ListView.Horizontal
        spacing: 12
        clip: true
        model: raiz.items
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: 800

        delegate: TarjetaContinuar {
            item: modelData
            onAbierto: function(proveedor, referencia) {
                raiz.abierto(proveedor, referencia)
            }
            onQuitar: raiz.quitar(modelData)
        }

        WheelHandler {
            acceptedDevices: PointerDevice.Mouse
            onWheel: function(evento) {
                var maximo = Math.max(0, lista.contentWidth - lista.width)
                lista.contentX = Math.max(0, Math.min(maximo,
                    lista.contentX - evento.angleDelta.y))
            }
        }
    }
}
