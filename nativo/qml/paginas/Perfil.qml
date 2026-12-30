import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

// Perfil: favoritos, «Quiero ver», vistos y las últimas reproducciones, todo
// leído de una sola petición (`GET /api/profile`) para que no queden huecos.
Item {
    id: pagina
    property var perfil: ({})
    property bool cargando: true
    property string errorCarga: ""

    readonly property var favoritos: perfil.favorites || []
    readonly property var quieroVer: perfil.planToWatch || []
    readonly property var vistos: perfil.watched || []
    readonly property var historial: perfil.history || ({})
    readonly property var ultimas: historial.items || []
    readonly property bool vacio: !cargando && errorCarga.length === 0
        && favoritos.length === 0 && quieroVer.length === 0
        && vistos.length === 0 && ultimas.length === 0
    readonly property bool activaParaCargar: visible && ventana.servidorListo

    signal abierto(string proveedor, string referencia)
    signal irInicio()
    signal abrirHistorial()

    function recargar() {
        cargando = true
        errorCarga = ""
        api.cargarPerfil()
    }

    Connections {
        target: api
        function onPerfilListo(datos) {
            pagina.perfil = datos || ({})
            pagina.cargando = false
            pagina.errorCarga = ""
        }
        function onPerfilFallido(mensaje) {
            pagina.cargando = false
            pagina.errorCarga = mensaje || Textos.t("app.noServidor")
        }
        function onHistorialQuitado(clave) {
            if (pagina.visible) pagina.recargar()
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
            spacing: 24

            RowLayout {
                width: parent.width
                spacing: 16
                Column {
                    Layout.fillWidth: true
                    spacing: 8
                    Text {
                        text: Textos.t("perfil.titulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 34
                        font.bold: true
                    }
                    Text {
                        width: Math.min(800, parent.width)
                        text: Textos.t("perfil.subtitulo")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        wrapMode: Text.WordWrap
                    }
                }
                Comp.Boton {
                    objectName: "botonActualizarPerfil"
                    texto: Textos.t("perfil.actualizar")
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
                        text: Textos.t("perfil.cargando")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 14
                    }
                    Text {
                        text: Textos.t("perfil.cargandoDetalle")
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
                        text: Textos.t("perfil.error", { mensaje: pagina.errorCarga })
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
                visible: pagina.vacio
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
                        nombre: "perfil"
                        tamano: 28
                        color: Tema.acentoClaro
                    }
                    Text {
                        text: Textos.t("perfil.vacioTitulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        width: Math.min(720, parent.width)
                        text: Textos.t("perfil.vacioTexto")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                    }
                    Comp.Boton {
                        texto: Textos.t("perfil.explorar")
                        destacado: true
                        onPulsado: pagina.irInicio()
                    }
                }
            }

            RowLayout {
                visible: !pagina.cargando && pagina.errorCarga.length === 0 && !pagina.vacio
                width: parent.width
                spacing: 14

                Repeater {
                    model: [
                        { etiqueta: Textos.t("perfil.favoritos"), valor: pagina.favoritos.length },
                        { etiqueta: Textos.t("perfil.quieroVer"), valor: pagina.quieroVer.length },
                        { etiqueta: Textos.t("perfil.vistos"), valor: pagina.vistos.length },
                        { etiqueta: Textos.t("perfil.historial"), valor: pagina.ultimas.length }
                    ]
                    delegate: Rectangle {
                        Layout.fillWidth: true
                        Layout.preferredHeight: 86
                        radius: Tema.radio
                        color: Tema.superficie
                        border.color: Tema.regla
                        border.width: 1
                        Column {
                            anchors.centerIn: parent
                            spacing: 2
                            Text {
                                anchors.horizontalCenter: parent.horizontalCenter
                                text: String(modelData.valor)
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 26
                                font.bold: true
                            }
                            Text {
                                anchors.horizontalCenter: parent.horizontalCenter
                                text: modelData.etiqueta
                                color: Tema.textoMuted
                                font.family: Tema.fuente
                                font.pixelSize: 12
                            }
                        }
                    }
                }
            }

            Comp.CarruselAnime {
                visible: !pagina.cargando && pagina.favoritos.length > 0
                width: parent.width
                titulo: Textos.t("perfil.favoritos")
                conteo: String(pagina.favoritos.length)
                items: pagina.favoritos
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.CarruselAnime {
                visible: !pagina.cargando && pagina.quieroVer.length > 0
                width: parent.width
                titulo: Textos.t("perfil.quieroVer")
                conteo: String(pagina.quieroVer.length)
                items: pagina.quieroVer
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.CarruselAnime {
                visible: !pagina.cargando && pagina.vistos.length > 0
                width: parent.width
                titulo: Textos.t("perfil.vistos")
                conteo: String(pagina.vistos.length)
                items: pagina.vistos
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Column {
                visible: !pagina.cargando && pagina.ultimas.length > 0
                width: parent.width
                spacing: 12

                Item {
                    width: parent.width
                    height: 34
                    Row {
                        anchors.left: parent.left
                        anchors.bottom: parent.bottom
                        spacing: 10
                        Text {
                            id: tituloUltimas
                            text: Textos.t("perfil.ultimas")
                            color: Tema.texto
                            font.family: Tema.fuente
                            font.pixelSize: 22
                            font.bold: true
                        }
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            width: chipUltimas.implicitWidth + 18
                            height: 24
                            radius: 12
                            color: Tema.nombre === "light" ? "#F7E2D8" : "#1D1526"
                            border.color: Tema.regla
                            border.width: 1
                            Text {
                                id: chipUltimas
                                anchors.centerIn: parent
                                text: String(pagina.ultimas.length)
                                color: Tema.acentoClaro
                                font.family: Tema.fuente
                                font.pixelSize: 12
                                font.bold: true
                            }
                        }
                    }
                    Comp.Boton {
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        objectName: "botonVerHistorial"
                        texto: Textos.t("perfil.verTodo")
                        variante: "fantasma"
                        pequeno: true
                        onPulsado: pagina.abrirHistorial()
                    }
                }

                Flow {
                    width: parent.width
                    spacing: 16
                    Repeater {
                        model: pagina.ultimas
                        delegate: Comp.TarjetaHistorial {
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
            }

            Item { width: 1; height: 20 }
        }
    }
}
