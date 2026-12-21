import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

Item {
    id: pagina
    property var resultados: []
    property bool buscando: false
    property bool rebotePendiente: false
    property string consulta: ""
    property string errorBusqueda: ""

    readonly property bool adultosActivos: typeof ventana !== "undefined" && ventana
        && ventana.adultosActivo === true
    readonly property bool cargandoVisual: buscando || rebotePendiente

    signal abierto(string proveedor, string referencia)
    signal ajustesSolicitados()

    function cancelarBusquedaActiva() {
        rebote.stop()
        rebotePendiente = false
        api.cancelarBusqueda()
        buscando = false
        resultados = []
        errorBusqueda = ""
    }

    function lanzarBusqueda() {
        rebote.stop()
        rebotePendiente = false
        if (consulta.length < 2) {
            cancelarBusquedaActiva()
            return
        }
        errorBusqueda = ""
        buscando = true
        resultados = []
        api.buscar(consulta)
    }

    function borrarBusqueda() {
        rebote.stop()
        rebotePendiente = false
        campo.text = ""
        pagina.consulta = ""
        pagina.cancelarBusquedaActiva()
        campo.forceActiveFocus()
    }

    // Abre esta pantalla con una consulta llegada por `--query`, `rona://buscar`
    // o un género pulsado en Inicio.
    function buscarDesdeEnlace(texto) {
        var limpio = texto ? String(texto) : ""
        campo.text = limpio
        rebote.stop()
        rebotePendiente = false
        pagina.consulta = limpio
        pagina.errorBusqueda = ""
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
        function onError(mensaje) {
            if (!pagina.buscando) return
            pagina.errorBusqueda = mensaje && String(mensaje).length > 0
                ? String(mensaje) : Textos.t("app.noServidor")
        }
    }

    onVisibleChanged: {
        if (visible && typeof ventana !== "undefined" && ventana && ventana.servidorListo
                && pagina.resultados.length === 0 && !pagina.buscando) {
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
        onTriggered: {
            pagina.rebotePendiente = false
            pagina.lanzarBusqueda()
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.leftMargin: 36
        anchors.rightMargin: 36
        anchors.topMargin: 28
        anchors.bottomMargin: 20
        spacing: 14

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
                objectName: "campoBuscar"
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
                    pagina.errorBusqueda = ""
                    if (text.length < 2) {
                        pagina.rebotePendiente = false
                        pagina.cancelarBusquedaActiva()
                    } else {
                        pagina.rebotePendiente = true
                        rebote.restart()
                    }
                }
                onAccepted: {
                    rebote.stop()
                    pagina.rebotePendiente = false
                    pagina.lanzarBusqueda()
                }
            }
        }

        Text {
            objectName: "contadorBusqueda"
            visible: pagina.consulta.length >= 2 && pagina.errorBusqueda.length === 0
            text: pagina.cargandoVisual
                ? Textos.t("buscar.buscando")
                : Textos.t(pagina.resultados.length === 1 ? "buscar.resultado" : "buscar.resultados",
                           { n: pagina.resultados.length })
            color: Tema.textoDim
            font.family: Tema.fuente
            font.pixelSize: 13
        }

        // Filtro de adultos: el servidor no informa de cuántos títulos ocultó,
        // así que el chip sólo afirma que el filtro está activo.
        Rectangle {
            objectName: "chipFiltroAdultos"
            visible: pagina.adultosActivos
            implicitWidth: chipTexto.implicitWidth + 22
            implicitHeight: 26
            radius: 13
            color: Tema.elevada
            border.color: Tema.bordeFuerte
            border.width: 1
            Accessible.role: Accessible.Button
            Accessible.name: Textos.t("buscar.filtroAdultos")

            Text {
                id: chipTexto
                anchors.centerIn: parent
                text: Textos.t("buscar.filtroAdultos")
                color: Tema.acento
                font.family: Tema.fuente
                font.pixelSize: 13
                font.bold: true
            }
            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: pagina.ajustesSolicitados()
            }
        }

        // Vacío inicial: qué se puede hacer, no un simple contador a cero.
        Column {
            visible: pagina.consulta.length < 2 && !pagina.cargandoVisual
                && pagina.errorBusqueda.length === 0
            spacing: 6
            Text {
                objectName: "buscarVacioTitulo"
                text: Textos.t("buscar.vacioTitulo")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 16
                font.bold: true
            }
            Text {
                text: Textos.t("buscar.ayuda")
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 13
            }
        }

        // Error: mensaje en Tema.peligro y botón para repetir la búsqueda.
        Column {
            visible: pagina.errorBusqueda.length > 0 && !pagina.buscando
            spacing: 10
            Text {
                objectName: "errorBusqueda"
                text: Textos.t("buscar.error", { mensaje: pagina.errorBusqueda })
                color: Tema.peligro
                font.family: Tema.fuente
                font.pixelSize: 14
                wrapMode: Text.WordWrap
            }
            Comp.Boton {
                objectName: "botonReintentarBusqueda"
                texto: Textos.t("app.reintentar")
                icono: "reintentar"
                variante: "secundaria"
                onPulsado: pagina.lanzarBusqueda()
            }
        }

        // Cero resultados: dice la consulta y ofrece borrarla.
        Column {
            visible: pagina.consulta.length >= 2 && !pagina.cargandoVisual
                && pagina.errorBusqueda.length === 0 && pagina.resultados.length === 0
            spacing: 10
            Text {
                objectName: "sinResultadosBusqueda"
                text: Textos.t("buscar.sinResultados", { consulta: pagina.consulta })
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 16
                font.bold: true
            }
            Comp.Boton {
                objectName: "botonBorrarBusqueda"
                texto: Textos.t("buscar.borrar")
                icono: "atras"
                variante: "secundaria"
                onPulsado: pagina.borrarBusqueda()
            }
        }

        ScrollView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentWidth: availableWidth

            Flow {
                width: pagina.width - 76
                spacing: 18

                // Ocho tarjetas de esqueleto mientras la búsqueda no ha dado
                // todavía su primer resultado.
                Repeater {
                    model: pagina.buscando && pagina.resultados.length === 0
                        && pagina.errorBusqueda.length === 0 ? 8 : 0
                    delegate: Comp.Esqueleto {
                        objectName: "esqueletoBuscar"
                        width: 158
                        height: 204
                    }
                }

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
