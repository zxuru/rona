import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

// Buscar: misma página que en WinUI (título, ayuda, estados vacío/error/sin
// resultados y tarjetas de obra) y, además, un campo propio para escribir sin
// tener que volver a la barra superior.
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
    signal consultaCambiada(string texto)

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

    // Abre esta pantalla con una consulta llegada por `--query`, `rona://buscar`,
    // la barra superior o un género pulsado en Inicio.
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
            if (guion === "buscar" && campo.text.length === 0) {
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

    ScrollView {
        anchors.fill: parent
        anchors.leftMargin: 40
        anchors.rightMargin: 40
        anchors.topMargin: 26
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth

        ColumnLayout {
            width: Math.max(640, pagina.width - 80)
            spacing: 16

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 8
                Text {
                    text: Textos.t("buscar.titulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 34
                    font.bold: true
                }
                Text {
                    Layout.fillWidth: true
                    Layout.maximumWidth: 760
                    text: Textos.t("buscar.subtitulo")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 14
                    wrapMode: Text.WordWrap
                }
            }

            Rectangle {
                Layout.fillWidth: true
                Layout.maximumWidth: 720
                Layout.preferredHeight: 48
                radius: 12
                color: Tema.superficie
                border.color: campo.activeFocus ? Tema.acento : Tema.regla
                border.width: 1

                Comp.Icono {
                    anchors.left: parent.left
                    anchors.leftMargin: 14
                    anchors.verticalCenter: parent.verticalCenter
                    nombre: "buscar"
                    tamano: 17
                    color: Tema.textoMuted
                }

                TextField {
                    id: campo
                    objectName: "campoBuscar"
                    anchors.fill: parent
                    anchors.leftMargin: 42
                    anchors.rightMargin: 14
                    verticalAlignment: TextInput.AlignVCenter
                    placeholderText: Textos.t("buscar.placeholder")
                    color: Tema.texto
                    placeholderTextColor: Tema.textoMuted
                    selectionColor: Tema.acento
                    selectedTextColor: Tema.textoSobreAcento
                    font.family: Tema.fuente
                    font.pixelSize: 15
                    background: Item {}
                    onTextChanged: {
                        pagina.consulta = text
                        pagina.consultaCambiada(text)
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

            RowLayout {
                Layout.fillWidth: true
                spacing: 10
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
                Rectangle {
                    objectName: "chipFiltroAdultos"
                    visible: pagina.adultosActivos
                    implicitWidth: chipTexto.implicitWidth + 22
                    implicitHeight: 26
                    radius: 13
                    color: Tema.acentoSuave
                    border.color: Tema.bordeFuerte
                    border.width: 1
                    Accessible.role: Accessible.Button
                    Accessible.name: Textos.t("buscar.filtroAdultos")
                    Text {
                        id: chipTexto
                        anchors.centerIn: parent
                        text: Textos.t("buscar.filtroAdultos")
                        color: Tema.acentoClaro
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        font.bold: true
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: pagina.ajustesSolicitados()
                    }
                }
                Item { Layout.fillWidth: true }
            }

            // Vacío inicial: qué se puede hacer, no un simple contador a cero.
            Column {
                visible: pagina.consulta.length < 2 && !pagina.cargandoVisual
                    && pagina.errorBusqueda.length === 0
                spacing: 8
                topPadding: 16
                Text {
                    objectName: "buscarVacioTitulo"
                    text: Textos.t("buscar.vacioTitulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 20
                    font.bold: true
                }
                Text {
                    text: Textos.t("buscar.ayuda")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 14
                }
                Row {
                    spacing: 8
                    topPadding: 6
                    Repeater {
                        model: ["Frieren", "Romance", "Acción"]
                        delegate: Comp.Boton {
                            texto: modelData
                            variante: "secundaria"
                            pequeno: true
                            onPulsado: {
                                campo.text = modelData
                                pagina.consulta = modelData
                                pagina.consultaCambiada(modelData)
                                pagina.lanzarBusqueda()
                            }
                        }
                    }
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
                    icono: "actualizar"
                    variante: "secundaria"
                    pequeno: true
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
                    font.pixelSize: 18
                    font.bold: true
                }
                Text {
                    text: Textos.t("buscar.sinResultadosAyuda")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 13
                }
                Comp.Boton {
                    objectName: "botonBorrarBusqueda"
                    texto: Textos.t("buscar.borrar")
                    icono: "atras"
                    variante: "secundaria"
                    pequeno: true
                    onPulsado: pagina.borrarBusqueda()
                }
            }

            ScrollView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                Layout.topMargin: 6
                clip: true
                contentWidth: availableWidth

                Flow {
                    width: Math.max(640, pagina.width - 80)
                    spacing: 16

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
                        delegate: Comp.TarjetaAnime {
                            item: modelData
                            ancho: 170
                            onAbierto: function(proveedor, referencia) {
                                pagina.abierto(proveedor, referencia)
                            }
                        }
                    }
                }
            }
        }
    }
}
