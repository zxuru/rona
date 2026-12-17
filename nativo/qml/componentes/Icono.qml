import QtQuick
import ".."

// Icono SVG monocromo propio (trazo 1,75 sobre lienzo de 24). El proveedor
// `image://icono` lee el SVG, lo tiñe con el color pedido y lo rasteriza, así
// el mismo archivo sirve para Tema.texto, Tema.textoDim y Tema.acento.
Item {
    id: raiz
    property string nombre: ""
    property color color: Tema.texto
    property int tamano: 20

    implicitWidth: tamano
    implicitHeight: tamano

    Image {
        anchors.fill: parent
        source: raiz.nombre.length > 0
            ? "image://icono/" + raiz.nombre + "?color=" + encodeURIComponent(String(raiz.color)) : ""
        sourceSize.width: Math.max(1, raiz.tamano * 2)
        sourceSize.height: Math.max(1, raiz.tamano * 2)
        fillMode: Image.PreserveAspectFit
        smooth: true
        asynchronous: false
        cache: true
    }
}
