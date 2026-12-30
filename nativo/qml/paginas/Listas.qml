import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

// Mis listas: cada lista es una tarjeta con su nombre, cuántos títulos tiene y
// acciones para abrirla, renombrarla o (dentro de la lista) eliminarla.
Item {
    id: pagina
    property var listas: []
    property bool cargando: true
    property string errorCarga: ""
    property bool dialogoAbierto: false
    property string dialogoModo: "crear"
    property var listaEditando: null
    property string errorDialogo: ""
    property bool guardandoLista: false

    readonly property bool activaParaCargar: visible && ventana.servidorListo

    signal abierto(string proveedor, string referencia)
    signal abrirLista(int id, string nombre)
    signal irInicio()

    function recargar() {
        cargando = pagina.listas.length === 0
        errorCarga = ""
        api.cargarListas()
    }

    function abrirDialogo(modo, lista) {
        dialogoModo = modo
        listaEditando = lista || null
        campoNombre.text = lista && lista.name ? String(lista.name) : ""
        errorDialogo = ""
        dialogoAbierto = true
        campoNombre.forceActiveFocus()
    }

    function cerrarDialogo() {
        dialogoAbierto = false
        errorDialogo = ""
        guardandoLista = false
    }

    function confirmarDialogo() {
        if (guardandoLista) return
        var nombre = campoNombre.text.trim()
        if (nombre.length === 0) {
            errorDialogo = Textos.t("listas.nombreVacio")
            return
        }
        errorDialogo = ""
        guardandoLista = true
        if (dialogoModo === "renombrar" && listaEditando && listaEditando.id) {
            api.renombrarLista(listaEditando.id, nombre)
        } else {
            api.crearLista(nombre)
        }
    }

    Connections {
        target: api
        function onListasCargadas(listas, proveedor, referencia) {
            if (proveedor !== "" || referencia !== "") return
            pagina.listas = listas
            pagina.cargando = false
            pagina.errorCarga = ""
        }
        function onListaFallida(mensaje) {
            pagina.cargando = false
            if (pagina.dialogoAbierto) {
                pagina.guardandoLista = false
                pagina.errorDialogo = mensaje || Textos.t("app.noServidor")
            } else {
                pagina.errorCarga = mensaje || Textos.t("app.noServidor")
            }
        }
        function onListaCreada(lista) {
            pagina.cerrarDialogo()
        }
        function onListaRenombrada(lista) {
            pagina.cerrarDialogo()
        }
        function onListaEliminada(id) {
            if (pagina.visible) api.cargarListas()
        }
        function onListasCambiadas() {
            if (pagina.visible) api.cargarListas()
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
                        text: Textos.t("listas.titulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 34
                        font.bold: true
                    }
                    Text {
                        width: Math.min(760, parent.width)
                        text: Textos.t("listas.subtitulo")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        wrapMode: Text.WordWrap
                    }
                }
                Comp.Boton {
                    objectName: "botonNuevaLista"
                    texto: Textos.t("listas.nueva")
                    icono: "mas"
                    destacado: true
                    Layout.alignment: Qt.AlignTop
                    onPulsado: pagina.abrirDialogo("crear", null)
                }
            }

            RowLayout {
                visible: pagina.cargando && pagina.listas.length === 0
                spacing: 12
                BusyIndicator {
                    running: pagina.cargando
                    Layout.preferredWidth: 24
                    Layout.preferredHeight: 24
                }
                Column {
                    spacing: 2
                    Text {
                        text: Textos.t("listas.cargando")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                    }
                    Text {
                        text: Textos.t("listas.cargandoDetalle")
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
                    && pagina.listas.length === 0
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
                        text: Textos.t("listas.vacioTitulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        width: Math.min(700, parent.width)
                        text: Textos.t("listas.vacioTexto")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                    }
                    Comp.Boton {
                        objectName: "botonCrearPrimeraLista"
                        texto: Textos.t("listas.crearPrimera")
                        destacado: true
                        onPulsado: pagina.abrirDialogo("crear", null)
                    }
                }
            }

            Column {
                visible: pagina.listas.length > 0
                width: parent.width
                spacing: 12

                Repeater {
                    model: pagina.listas
                    delegate: Rectangle {
                        id: filaLista
                        property var lista: modelData
                        width: parent.width
                        height: 78
                        radius: Tema.radio
                        color: ratonLista.containsMouse ? Tema.elevada : Tema.superficie
                        border.color: ratonLista.containsMouse ? Tema.bordeHover : Tema.regla
                        border.width: 1

                        MouseArea {
                            id: ratonLista
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: pagina.abrirLista(filaLista.lista.id, filaLista.lista.name)
                        }

                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 18
                            anchors.rightMargin: 14
                            spacing: 12

                            Comp.Icono {
                                nombre: "lista"
                                tamano: 20
                                color: Tema.acentoClaro
                            }
                            Text {
                                text: filaLista.lista.name || ""
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 17
                                font.bold: true
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            Rectangle {
                                width: chipTexto.implicitWidth + 18
                                height: 26
                                radius: 13
                                color: Tema.nombre === "light" ? "#F7E2D8" : "#1D1526"
                                border.color: Tema.regla
                                border.width: 1
                                Text {
                                    id: chipTexto
                                    anchors.centerIn: parent
                                    text: Number(filaLista.lista.itemCount) === 1
                                        ? Textos.t("listas.resumenUno")
                                        : Textos.t("listas.resumen", { n: Number(filaLista.lista.itemCount) || 0 })
                                    color: Tema.acentoClaro
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    font.bold: true
                                }
                            }
                            Comp.Boton {
                                objectName: "botonAbrirLista_" + filaLista.lista.id
                                texto: Textos.t("listas.abrir")
                                pequeno: true
                                destacado: true
                                z: 2
                                onPulsado: pagina.abrirLista(filaLista.lista.id, filaLista.lista.name)
                            }
                            Comp.Boton {
                                objectName: "botonRenombrarLista_" + filaLista.lista.id
                                texto: Textos.t("listas.renombrar")
                                pequeno: true
                                variante: "secundaria"
                                z: 2
                                onPulsado: pagina.abrirDialogo("renombrar", filaLista.lista)
                            }
                        }
                    }
                }
            }

            Item { width: 1; height: 20 }
        }
    }

    Dialog {
        id: dialogoLista
        objectName: "dialogoLista"
        parent: Overlay.overlay
        anchors.centerIn: parent
        width: Math.min(440, pagina.width - 60)
        modal: true
        padding: 0
        closePolicy: Popup.CloseOnEscape
        onOpened: campoNombre.forceActiveFocus()
        onClosed: {
            pagina.dialogoAbierto = false
            pagina.guardandoLista = false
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
            spacing: 14
            anchors.fill: parent
            anchors.margins: 22

            Text {
                text: pagina.dialogoModo === "renombrar"
                    ? Textos.t("listas.renombrar") : Textos.t("listas.nueva")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 20
                font.bold: true
                Layout.fillWidth: true
            }

            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: 42
                radius: 10
                color: Tema.fondoSuave
                border.color: campoNombre.activeFocus ? Tema.acento : Tema.regla
                border.width: 1

                TextField {
                    id: campoNombre
                    objectName: "campoNombreLista"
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
                    objectName: "botonCancelarLista"
                    texto: Textos.t("listas.cancelar")
                    variante: "fantasma"
                    enabled: !pagina.guardandoLista
                    onPulsado: {
                        dialogoLista.close()
                        pagina.cerrarDialogo()
                    }
                }
                Comp.Boton {
                    objectName: "botonConfirmarLista"
                    texto: pagina.dialogoModo === "renombrar"
                        ? Textos.t("listas.guardar") : Textos.t("listas.crear")
                    destacado: true
                    enabled: !pagina.guardandoLista
                    onPulsado: pagina.confirmarDialogo()
                }
            }
        }
        }
    }

    onDialogoAbiertoChanged: {
        if (dialogoAbierto) {
            dialogoLista.open()
        } else if (dialogoLista.opened) {
            dialogoLista.close()
        }
    }
}
