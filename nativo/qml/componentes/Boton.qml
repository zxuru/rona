import QtQuick
import QtQuick.Controls.Basic as Basic
import QtQuick.Layouts
import ".."

// Botón común con tres variantes: primaria (acento), secundaria (superficie) e
// icono (sólo símbolo, mínimo 36×36). Tiene hover, pressed, disabled, anillo de
// foco de teclado de 2 px en Tema.acento y tooltip con el atajo si lo hay.
Basic.Button {
    id: control
    property string texto: ""
    property string icono: ""
    property string variante: ""
    property bool destacado: false
    property bool pequeno: false
    property bool grande: false
    property int iconoTamano: 0
    property string atajo: ""
    property string ayuda: ""
    // Botones que van encima del vídeo: cristal oscuro y texto claro aunque
    // el tema general sea claro, para que siempre se lean sobre la imagen.
    property bool sobreVideo: false
    signal pulsado()

    readonly property string varianteEfectiva: variante.length > 0
        ? variante : (destacado ? "primaria" : "secundaria")
    readonly property bool esPrimario: varianteEfectiva === "primaria"
    readonly property bool esIcono: varianteEfectiva === "icono"
    readonly property bool esActivo: varianteEfectiva === "activo"
    readonly property int tamanoIcono: iconoTamano > 0
        ? iconoTamano : (esIcono ? (grande ? 24 : 20) : (pequeno ? 16 : 18))
    readonly property color colorTexto: esPrimario
        ? Tema.textoSobreAcento : (esActivo ? Tema.acento : (sobreVideo ? "#f8f5ef" : Tema.texto))
    readonly property color colorFondo: esIcono
        ? (down
            ? (sobreVideo ? "#40ffffff" : Tema.presionado)
            : (hovered ? (sobreVideo ? "#26ffffff" : Tema.elevada) : "transparent"))
        : (esPrimario
            ? (down ? Tema.acentoFuerte : (hovered ? Qt.lighter(Tema.acento, 1.12) : Tema.acento))
            : esActivo
                ? Qt.rgba(Tema.acento.r, Tema.acento.g, Tema.acento.b,
                          down ? 0.26 : (hovered ? 0.2 : 0.12))
                : sobreVideo
                    ? (down ? "#40ffffff" : (hovered ? "#2effffff" : "#1affffff"))
                    : (down ? Tema.presionado
                            : (hovered
                                ? (Tema.nombre === "light" ? Qt.lighter(Tema.elevada, 1.04)
                                                           : Qt.lighter(Tema.elevada, 1.18))
                                : Tema.elevada)))
    readonly property color colorSimbolo: esIcono && hovered && enabled
        ? (sobreVideo ? "#ffffff" : Tema.acento) : colorTexto
    readonly property color colorBorde: esPrimario || esIcono
        ? "transparent" : (esActivo ? Tema.acento : (sobreVideo ? "#38ffffff" : Tema.bordeFuerte))
    readonly property string textoTooltip: {
        if (atajo.length > 0) {
            return texto + (ayuda.length > 0 ? " · " + ayuda : "") + "  (" + atajo + ")"
        }
        if (ayuda.length > 0) return ayuda
        return esIcono ? texto : ""
    }

    implicitWidth: esIcono ? (grande ? 44 : 36)
        : Math.max(pequeno ? 36 : 44, filaContenido.implicitWidth + (pequeno ? 26 : 38))
    implicitHeight: esIcono ? (grande ? 44 : 36) : (pequeno ? 32 : 42)
    leftPadding: 0
    rightPadding: 0
    topPadding: 0
    bottomPadding: 0
    hoverEnabled: true
    focusPolicy: Qt.StrongFocus
    opacity: enabled ? 1 : 0.45
    Accessible.role: Accessible.Button
    Accessible.name: texto
    Accessible.description: atajo.length > 0 ? atajo : ayuda

    onClicked: control.pulsado()

    background: Item {
        Rectangle {
            anchors.fill: parent
            radius: 9
            color: control.colorFondo
            border.color: control.colorBorde
            border.width: control.esPrimario || control.esIcono ? 0 : 1
            Behavior on color { ColorAnimation { duration: 110 } }
        }

        // Anillo de foco sólo con navegación de teclado: 2 px en Tema.acento.
        Rectangle {
            anchors.fill: parent
            anchors.margins: -3
            radius: 12
            color: "transparent"
            border.color: Tema.acento
            border.width: 2
            visible: control.visualFocus
            z: 2
        }
    }

    contentItem: Item {
        implicitWidth: control.esIcono ? control.implicitWidth : filaContenido.implicitWidth
        implicitHeight: control.esIcono ? control.implicitHeight : filaContenido.implicitHeight

        RowLayout {
            id: filaContenido
            anchors.centerIn: parent
            spacing: 7
            visible: !control.esIcono

            Icono {
                visible: control.icono.length > 0
                nombre: control.icono
                tamano: control.tamanoIcono
                color: control.colorSimbolo
            }

            Text {
                visible: control.texto.length > 0
                text: control.texto
                color: control.colorTexto
                font.family: Tema.fuente
                font.pixelSize: control.pequeno ? 12 : 14
                font.bold: true
            }
        }

        Icono {
            anchors.centerIn: parent
            visible: control.esIcono
            nombre: control.icono
            tamano: control.tamanoIcono
            color: control.colorSimbolo
        }
    }

    Basic.ToolTip.visible: control.hovered && control.textoTooltip.length > 0
    Basic.ToolTip.text: control.textoTooltip
    Basic.ToolTip.delay: 450
    Basic.ToolTip.timeout: 5000
}
