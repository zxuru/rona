import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

// Detalle de una lista: sus títulos en tarjetas, renombrar, eliminar la lista y
// quitar un título con la X de la portada (sin borrar la obra de RoNa).
Item {
    id: pagina
    property int listaId: 0
    property string listaNombre: ""
    property string nombre: ""
    property var items: []
    property bool cargando: true
    property string errorCarga: ""
    property string dialogoModo: ""
    property string errorDialogo: ""
    property bool guardando: false

    readonly property bool activaParaCargar: visible && ventana.servidorListo && listaId > 0

    signal volver()
    signal abierto(string proveedor, string referencia)
    signal irInicio()
    signal eliminada()

    function recargar() {
        if (listaId <= 0) return
        cargando = pagina.items.length === 0
        errorCarga = ""
        api.cargarLista(listaId)
    }

    function abrirDialogo(modo) {
        dialogoModo = modo
        campoNombre.text = pagina.nombre
        errorDialogo = ""
        guardando = false
        dialogoLista.open()
        campoNombre.forceActiveFocus()
    }

    function cerrarDialogo() {
        errorDialogo = ""
        guardando = false
        dialogoModo = ""
        if (dialogoLista.opened) dialogoLista.close()
    }

    function confirmarDialogo() {
        if (guardando || listaId <= 0) return
        if (dialogoModo === "eliminar") {
            guardando = true
            errorDialogo = ""
            api.eliminarLista(listaId)
            return
        }
        var nuevo = campoNombre.text.trim()
        if (nuevo.length === 0) {
            errorDialogo = Textos.t("listas.nombreVacio")
            return
        }
        guardando = true
        errorDialogo = ""
        api.renombrarLista(listaId, nuevo)
    }

    Connections {
        target: api
        function onListaDetalleListo(lista) {
            if (Number(lista.id) !== pagina.listaId) return
            pagina.nombre = lista.name || ""
            pagina.items = lista.items || []
            pagina.cargando = false
            pagina.errorCarga = ""
        }
        function onListaFallida(mensaje) {
            pagina.cargando = false
            if (pagina.dialogoModo !== "" || dialogoLista.opened) {
                pagina.guardando = false
                pagina.errorDialogo = mensaje || Textos.t("app.noServidor")
            } else {
                pagina.errorCarga = mensaje || Textos.t("app.noServidor")
            }
        }
        function onListaRenombrada(lista) {
            if (Number(lista.id) !== pagina.listaId) return
            pagina.nombre = lista.name || ""
            pagina.cerrarDialogo()
            if (pagina.visible) api.cargarLista(pagina.listaId)
        }
        function onListaEliminada(id) {
            if (id !== pagina.listaId) return
            pagina.cerrarDialogo()
            pagina.eliminada()
        }
        function onListasCambiadas() {
            if (pagina.visible && pagina.listaId > 0) api.cargarLista(pagina.listaId)
        }
    }

    onActivaParaCargarChanged: {
        if (activaParaCargar) pagina.recargar()
    }
    onListaIdChanged: {
        if (activaParaCargar) pagina.recargar()
    }

    ScrollView {
        anchors.fill: parent
        anchors.leftMargin: 40
        anchors.rightMargin: 40
        anchors.topMargin: 22
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth

        Column {
            width: Math.max(640, pagina.width - 80)
            spacing: 18

            Comp.Boton {
                objectName: "botonVolverListas"
                texto: Textos.t("listas.cabecera")
                icono: "atras"
                variante: "fantasma"
                pequeno: true
                onPulsado: pagina.volver()
            }

            RowLayout {
                width: parent.width
                spacing: 12

                Column {
                    Layout.fillWidth: true
                    spacing: 4
                    Text {
                        text: Textos.t("listas.tituloLista")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        font.bold: true
                    }
                    Row {
                        spacing: 12
                        Text {
                            id: tituloLista
                            text: pagina.nombre.length > 0 ? pagina.nombre : pagina.listaNombre
                            color: Tema.texto
                            font.family: Tema.fuente
                            font.pixelSize: 34
                            font.bold: true
                        }
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            width: chipTexto.implicitWidth + 20
                            height: 27
                            radius: 14
                            color: Tema.nombre === "light" ? "#F7E2D8" : "#1D1526"
                            border.color: Tema.regla
                            border.width: 1
                            Text {
                                id: chipTexto
                                anchors.centerIn: parent
                                text: pagina.items.length === 1
                                    ? Textos.t("listas.resumenUno")
                                    : Textos.t("listas.resumen", { n: pagina.items.length })
                                color: Tema.acentoClaro
                                font.family: Tema.fuente
                                font.pixelSize: 12
                                font.bold: true
                            }
                        }
                    }
                }

                Comp.Boton {
                    objectName: "botonRenombrarEstaLista"
                    texto: Textos.t("listas.renombrar")
                    icono: "editar"
                    variante: "secundaria"
                    Layout.alignment: Qt.AlignBottom
                    onPulsado: pagina.abrirDialogo("renombrar")
                }
                Comp.Boton {
                    objectName: "botonEliminarEstaLista"
                    texto: Textos.t("listas.eliminarLista")
                    icono: "basura"
                    variante: "secundaria"
                    Layout.alignment: Qt.AlignBottom
                    onPulsado: pagina.abrirDialogo("eliminar")
                }
            }

            Text {
                width: Math.min(760, parent.width)
                text: Textos.t("listas.ayudaDetalle")
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 14
                wrapMode: Text.WordWrap
            }

            RowLayout {
                visible: pagina.cargando && pagina.items.length === 0
                spacing: 12
                BusyIndicator {
                    running: pagina.cargando
                    Layout.preferredWidth: 24
                    Layout.preferredHeight: 24
                }
                Column {
                    spacing: 2
                    Text {
                        text: Textos.t("listas.cargandoLista")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                    }
                    Text {
                        text: Textos.t("listas.cargandoListaDetalle")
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
                        text: Textos.t("listas.error", { mensaje: pagina.errorCarga })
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
                        nombre: "lista"
                        tamano: 28
                        color: Tema.acentoClaro
                    }
                    Text {
                        text: Textos.t("listas.vaciaTitulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        width: Math.min(700, parent.width)
                        text: Textos.t("listas.vaciaTexto")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                    }
                    Comp.Boton {
                        texto: Textos.t("listas.explorar")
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
                    delegate: Comp.TarjetaAnime {
                        objectName: "tarjetaLista_" + index
                        item: modelData
                        ancho: 170
                        mostrarQuitar: true
                        onAbierto: function(proveedor, referencia) {
                            pagina.abierto(proveedor, referencia)
                        }
                        onQuitar: {
                            var ref = modelData && modelData.ref ? modelData.ref : ({})
                            if (ref.providerId && ref.value) {
                                api.quitarDeLista(pagina.listaId, ref.providerId, ref.value)
                            }
                        }
                    }
                }
            }

            Item { width: 1; height: 24 }
        }
    }

    Dialog {
        id: dialogoLista
        objectName: "dialogoListaDetalle"
        parent: Overlay.overlay
        anchors.centerIn: parent
        width: Math.min(440, pagina.width - 60)
        modal: true
        padding: 0
        closePolicy: Popup.CloseOnEscape
        onOpened: {
            if (pagina.dialogoModo === "renombrar") campoNombre.forceActiveFocus()
        }
        onClosed: {
            pagina.guardando = false
            pagina.dialogoModo = ""
        }

        background: Rectangle {
            radius: 16
            color: Tema.superficie
            border.color: Tema.bordeFuerte
            border.width: 1
        }

        contentItem: Item {
            implicitWidth: 380
            implicitHeight: columnaDialogo.implicitHeight + 44

            ColumnLayout {
                id: columnaDialogo
                anchors.fill: parent
                anchors.margins: 22
                spacing: 14

                Text {
                    Layout.fillWidth: true
                    text: pagina.dialogoModo === "eliminar"
                        ? Textos.t("listas.eliminarLista") : Textos.t("listas.renombrar")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 20
                    font.bold: true
                }

                Text {
                    visible: pagina.dialogoModo === "eliminar"
                    Layout.fillWidth: true
                    text: Textos.t("listas.confirmarEliminar", { nombre: pagina.nombre })
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 13
                    wrapMode: Text.WordWrap
                }

                Rectangle {
                    visible: pagina.dialogoModo === "renombrar"
                    Layout.fillWidth: true
                    Layout.preferredHeight: 42
                    radius: 10
                    color: Tema.fondoSuave
                    border.color: campoNombre.activeFocus ? Tema.acento : Tema.regla
                    border.width: 1

                    TextField {
                        id: campoNombre
                        objectName: "campoNombreListaDetalle"
                        anchors.fill: parent
                        anchors.leftMargin: 14
                        anchors.rightMargin: 14
                        verticalAlignment: TextInput.AlignVCenter
                        placeholderText: Textos.t("listas.nombrePlaceholder")
                        color: Tema.texto
                        placeholderTextColor: Tema.textoMuted
                        selectionColor: Tema.acento
                        selectedTextColor: Tema.textoSobreAcento
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        maximumLength: 60
                        background: Item {}
                        onAccepted: pagina.confirmarDialogo()
                        onTextEdited: pagina.errorDialogo = ""
                    }
                }

                Text {
                    visible: pagina.errorDialogo.length > 0
                    Layout.fillWidth: true
                    text: pagina.errorDialogo
                    color: Tema.peligro
                    font.family: Tema.fuente
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 10
                    Item { Layout.fillWidth: true }
                    Comp.Boton {
                        objectName: "botonCancelarDialogoLista"
                        texto: Textos.t("listas.cancelar")
                        variante: "fantasma"
                        enabled: !pagina.guardando
                        onPulsado: pagina.cerrarDialogo()
                    }
                    Comp.Boton {
                        objectName: "botonConfirmarDialogoLista"
                        texto: pagina.dialogoModo === "eliminar"
                            ? Textos.t("listas.eliminarLista") : Textos.t("listas.guardar")
                        destacado: true
                        enabled: !pagina.guardando
                        onPulsado: pagina.confirmarDialogo()
                    }
                }
            }
        }
    }
}
