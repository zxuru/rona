import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "../tema.js" as Tema
import "../componentes" as Comp

Item {
    id: pagina
    property var resultados: []
    property bool buscando: false
    property string consulta: ""

    signal abierto(string proveedor, string referencia)

    function cancelarBusquedaActiva() {
        rebote.stop()
        api.cancelarBusqueda()
        buscando = false
        resultados = []
    }

    function lanzarBusqueda() {
        if (consulta.length < 2) {
            cancelarBusquedaActiva()
            return
        }
        buscando = true
        resultados = []
        api.buscar(consulta)
    }

    Connections {
        target: api
        function onBusquedaResultados(items) {
            for (var i = 0; i < items.length; i++) {
                var copia = pagina.resultados.slice()
                copia.push(items[i])
                pagina.resultados = copia
            }
        }
        function onBusquedaTerminada() { pagina.buscando = false }
    }

    onVisibleChanged: {
        if (visible && ventana.servidorListo && pagina.resultados.length === 0 && !pagina.buscando) {
            if (guion === "buscar") {
                campo.text = "aurora"
                pagina.consulta = "aurora"
                campo.forceActiveFocus()
            }
        }
    }

    Timer {
        id: rebote
        interval: 280
        onTriggered: pagina.lanzarBusqueda()
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.leftMargin: 36
        anchors.rightMargin: 36
        anchors.topMargin: 28
        anchors.bottomMargin: 20
        spacing: 16

        Text {
            text: "Buscar"
            color: Tema.texto
            font.family: Tema.fuente
            font.pixelSize: 34
            font.bold: true
        }

        Rectangle {
            Layout.fillWidth: true
            height: 50
            radius: 8
            color: Tema.elevada
            border.color: campo.activeFocus ? Tema.acento : "#33333d"
            border.width: 1

            TextField {
                id: campo
                anchors.fill: parent
                anchors.leftMargin: 16
                anchors.rightMargin: 16
                placeholderText: "Título, estudio o género…"
                color: Tema.texto
                placeholderTextColor: Tema.textoDim
                selectionColor: Tema.acento
                selectedTextColor: Tema.fondo
                font.family: Tema.fuente
                font.pixelSize: 16
                background: Item {}
                onTextChanged: {
                    pagina.consulta = text
                    if (text.length < 2) pagina.cancelarBusquedaActiva()
                    else rebote.restart()
                }
                onAccepted: {
                    rebote.stop()
                    pagina.lanzarBusqueda()
                }
            }
        }

        Text {
            text: pagina.buscando
                ? "Buscando en los proveedores…"
                : (pagina.consulta.length === 0
                    ? "Escribe al menos dos letras para buscar en tus proveedores."
                    : (pagina.resultados.length + (pagina.resultados.length === 1 ? " resultado" : " resultados")))
            color: Tema.textoDim
            font.family: Tema.fuente
            font.pixelSize: 13
        }

        ScrollView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentWidth: availableWidth

            Flow {
                width: pagina.width - 76
                spacing: 18

                Repeater {
                    model: pagina.resultados
                    delegate: Comp.Pieza {
                        item: modelData
                        onAbierto: function(proveedor, referencia) {
                            pagina.abierto(proveedor, referencia)
                        }
                    }
                }
            }
        }
    }
}
