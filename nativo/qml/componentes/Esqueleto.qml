import QtQuick
import ".."

// Marcador de carga: rectángulo redondeado con pulso de opacidad 0,55→1,0 en
// 1200 ms. Ocupa el mismo hueco que el contenido real para que el layout no
// salte al terminar la carga.
Rectangle {
    id: raiz
    property bool activo: true

    radius: Tema.radio
    color: Tema.superficie
    opacity: 0.55

    SequentialAnimation on opacity {
        running: raiz.visible && raiz.activo
        loops: Animation.Infinite
        NumberAnimation {
            from: 0.55
            to: 1.0
            duration: 1200
            easing.type: Easing.InOutSine
        }
        NumberAnimation {
            from: 1.0
            to: 0.55
            duration: 1200
            easing.type: Easing.InOutSine
        }
    }
}
