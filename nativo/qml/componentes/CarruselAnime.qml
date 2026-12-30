import QtQuick
import ".."

// Fila horizontal de tarjetas de obra, con título, contador y pista a la
// derecha. La usan Inicio, Perfil y Buscar para que todas las parrillas midan
// y se comporten igual.
Column {
    id: raiz
    property string titulo: ""
    property string subtitulo: ""
    property string conteo: ""
    property var items: []
    property bool permitirQuitar: false
    property bool mostrarRango: false
    property int rangoInicial: 0
    property int anchoTarjeta: 170
    signal abierto(string proveedor, string referencia)
    signal descubrir(var item)
    signal quitar(var item)

    spacing: 10
    visible: items && items.length > 0

    Item {
        visible: raiz.titulo.length > 0 || raiz.subtitulo.length > 0 || raiz.conteo.length > 0
        width: parent.width
        height: visible ? 30 : 0

        Row {
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            spacing: 10
            Text {
                text: raiz.titulo
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 22
                font.bold: true
            }
            Text {
                visible: raiz.conteo.length > 0
                anchors.baseline: parent.children[0].baseline
                text: raiz.conteo
                color: Tema.textoMuted
                font.family: Tema.fuente
                font.pixelSize: 12
            }
        }

        Text {
            visible: raiz.subtitulo.length > 0
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 4
            text: raiz.subtitulo
            color: Tema.textoMuted
            font.family: Tema.fuente
            font.pixelSize: 12
        }
    }

    ListView {
        id: lista
        width: parent.width
        height: Math.round(raiz.anchoTarjeta * 244 / 170) + 8 + 72 + 2 + 17 + 6
        orientation: ListView.Horizontal
        spacing: 12
        clip: true
        model: raiz.items
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: 800

        delegate: TarjetaAnime {
            item: modelData
            ancho: raiz.anchoTarjeta
            mostrarQuitar: raiz.permitirQuitar
            mostrarRango: raiz.mostrarRango
            rango: raiz.rangoInicial + index
            onAbierto: function(proveedor, referencia) {
                raiz.abierto(proveedor, referencia)
            }
            onDescubrir: raiz.descubrir(modelData)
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
