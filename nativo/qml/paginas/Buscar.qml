import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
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

    // Abre esta pantalla con una consulta llegada por `--query` o `rona://buscar`.
    function buscarDesdeEnlace(texto) {
        var limpio = texto ? String(texto) : ""
        campo.text = limpio
        rebote.stop()
        pagina.consulta = limpio
        if (limpio.length >= 2) {
            pagina.lanzarBusqueda()
        } else {
            pagina.cancelarBusquedaActiva()
        }
        campo.forceActiveFocus()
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
            text: Textos.t("buscar.titulo")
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
            border.color: campo.activeFocus ? Tema.acento : Tema.bordeControl
            border.width: 1

            TextField {
                id: campo
                anchors.fill: parent
                anchors.leftMargin: 16
                anchors.rightMargin: 16
                placeholderText: Textos.t("buscar.placeholder")
                color: Tema.texto
                placeholderTextColor: Tema.textoDim
                selectionColor: Tema.acento
                selectedTextColor: Tema.textoSobreAcento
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
                ? Textos.t("buscar.buscando")
                : (pagina.consulta.length === 0
                    ? Textos.t("buscar.ayuda")
                    : Textos.t(pagina.resultados.length === 1 ? "buscar.resultado" : "buscar.resultados", { n: pagina.resultados.length }))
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
