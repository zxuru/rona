import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

// Historial completo, paginado de 50 en 50. Cada tarjeta abre la ficha; la X
// quita ese episodio del historial y la lista se vuelve a pedir al servidor.
Item {
    id: pagina
    property var items: []
    property int paginaActual: 0
    property bool hayMas: false
    property bool cargando: true
    property bool cargandoMas: false
    property string errorCarga: ""

    readonly property bool activaParaCargar: visible && ventana.servidorListo

    signal abierto(string proveedor, string referencia)
    signal irInicio()

    function recargar() {
        cargando = true
        cargandoMas = false
        errorCarga = ""
        api.cargarHistorial(1)
    }

    function cargarMas() {
        if (!hayMas || cargandoMas) return
        cargandoMas = true
        api.cargarHistorial(paginaActual + 1)
    }

    Connections {
        target: api
        function onHistorialCargado(lista, numeroPagina, tieneMas) {
            if (numeroPagina <= 1) {
                pagina.items = lista
            } else {
                pagina.items = pagina.items.concat(lista)
            }
            pagina.paginaActual = numeroPagina
            pagina.hayMas = tieneMas
            pagina.cargando = false
            pagina.cargandoMas = false
            pagina.errorCarga = ""
        }
        function onHistorialCargaFallida(mensaje) {
            pagina.cargando = false
            pagina.cargandoMas = false
            pagina.errorCarga = mensaje || Textos.t("app.noServidor")
        }
        function onHistorialQuitado(clave) {
            pagina.recargar()
        }
    }

    onActivaParaCargarChanged: {
        if (activaParaCargar) pagina.recargar()
    }

    ScrollView {
        anchors.fill: parent
        anchors.leftMargin: 40
        anchors.rightMargin: 40
        anchors.topMargin: 26
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth

        Column {
            width: Math.max(640, pagina.width - 80)
            spacing: 22

            RowLayout {
                width: parent.width
                spacing: 16
                Column {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: Textos.t("historial.titulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 34
                        font.bold: true
                    }
                    Text {
                        width: Math.min(760, parent.width)
                        text: Textos.t("historial.subtitulo")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        wrapMode: Text.WordWrap
                    }
                }
                Comp.Boton {
                    objectName: "botonActualizarHistorial"
                    texto: Textos.t("historial.actualizar")
                    icono: "actualizar"
                    variante: "secundaria"
                    pequeno: true
                    Layout.alignment: Qt.AlignTop
                    onPulsado: pagina.recargar()
                }
            }

            RowLayout {
                visible: pagina.cargando
                spacing: 12
                BusyIndicator {
                    running: pagina.cargando
                    Layout.preferredWidth: 24
                    Layout.preferredHeight: 24
                }
                Column {
                    spacing: 2
                    Text {
                        text: Textos.t("historial.cargando")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                    }
                    Text {
                        text: Textos.t("historial.cargandoDetalle")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 12
                    }
                }
            }

            Rectangle {
                visible: !pagina.cargando && pagina.errorCarga.length > 0
                width: parent.width
                height: contenidoError.implicitHeight + 32
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.peligro
                border.width: 1
                Column {
                    id: contenidoError
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 16
                    spacing: 10
                    Text {
                        width: parent.width
                        text: Textos.t("historial.error", { mensaje: pagina.errorCarga })
                        color: Tema.peligro
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        wrapMode: Text.WordWrap
                    }
                    Comp.Boton {
                        texto: Textos.t("app.reintentar")
                        icono: "actualizar"
                        variante: "secundaria"
                        pequeno: true
                        onPulsado: pagina.recargar()
                    }
                }
            }

            Rectangle {
                visible: !pagina.cargando && pagina.errorCarga.length === 0
                    && pagina.items.length === 0
                width: parent.width
                height: contenidoVacio.implicitHeight + 44
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1
                Column {
                    id: contenidoVacio
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 22
                    spacing: 10
                    Comp.Icono {
                        nombre: "reloj"
                        tamano: 28
                        color: Tema.acentoClaro
                    }
                    Text {
                        text: Textos.t("historial.vacioTitulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        width: Math.min(680, parent.width)
                        text: Textos.t("historial.vacioTexto")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                    }
                    Comp.Boton {
                        texto: Textos.t("historial.explorar")
                        destacado: true
                        onPulsado: pagina.irInicio()
                    }
                }
            }

            Flow {
                visible: !pagina.cargando && pagina.items.length > 0
                width: parent.width
                spacing: 16

                Repeater {
                    model: pagina.items
                    delegate: Comp.TarjetaHistorial {
                        objectName: "tarjetaHistorial_" + index
                        item: modelData
                        onAbierto: function(proveedor, referencia) {
                            pagina.abierto(proveedor, referencia)
                        }
                        onQuitar: {
                            if (modelData && modelData.episodeRef) {
                                api.quitarDelHistorial(modelData.episodeRef)
                            }
                        }
                    }
                }
            }

            Item {
                objectName: "contenedorCargarMasHistorial"
                visible: pagina.hayMas && !pagina.cargando && pagina.errorCarga.length === 0
                width: parent.width
                height: botonMas.implicitHeight + 12
                Comp.Boton {
                    id: botonMas
                    objectName: "botonCargarMasHistorial"
                    anchors.horizontalCenter: parent.horizontalCenter
                    texto: pagina.cargandoMas ? Textos.t("historial.cargando") : Textos.t("historial.cargarMas")
                    variante: "secundaria"
                    enabled: !pagina.cargandoMas
                    onPulsado: pagina.cargarMas()
                }
            }

            Item { width: 1; height: 20 }
        }
    }
}
