import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "../tema.js" as Tema
import "../componentes" as Comp

Item {
    id: pagina
    property var ajustes: ({})

    Connections {
        target: api
        function onAjustesListos(datos) { pagina.ajustes = datos }
    }

    onVisibleChanged: {
        if (visible && ventana.servidorListo) api.cargarAjustes()
    }

    ScrollView {
        anchors.fill: parent
        anchors.leftMargin: 36
        anchors.rightMargin: 20
        anchors.topMargin: 28
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth

        Column {
            width: Math.max(640, pagina.width - 60)
            spacing: 24

            RowLayout {
                width: parent.width
                Text {
                    text: "Ajustes"
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 34
                    font.bold: true
                    Layout.fillWidth: true
                }
                Comp.Boton {
                    texto: "Actualizar"
                    pequeno: true
                    onPulsado: api.cargarAjustes()
                }
            }

            Rectangle {
                width: parent.width
                height: contenidoProveedores.implicitHeight + 36
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1

                Column {
                    id: contenidoProveedores
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: "Proveedores activos"
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Repeater {
                        model: pagina.ajustes.providers || []
                        delegate: RowLayout {
                            width: parent.width
                            spacing: 10
                            Text {
                                text: modelData.name || modelData.id || "?"
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 14
                                font.bold: true
                            }
                            Text {
                                text: modelData.id || ""
                                color: Tema.textoDim
                                font.family: Tema.mono
                                font.pixelSize: 11
                                Layout.fillWidth: true
                            }
                            Text {
                                text: modelData.status || ""
                                color: Tema.exito
                                font.family: Tema.mono
                                font.pixelSize: 11
                            }
                        }
                    }
                    Text {
                        visible: !pagina.ajustes.providers || pagina.ajustes.providers.length === 0
                        text: "No hay proveedores cargados."
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 13
                    }
                }
            }

            Rectangle {
                width: parent.width
                height: contenidoRutas.implicitHeight + 36
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1

                Column {
                    id: contenidoRutas
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: "Dónde guarda RoNa tus datos"
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Repeater {
                        model: [
                            { etiqueta: "Datos", valor: (pagina.ajustes.paths || {}).data || "—" },
                            { etiqueta: "Configuración", valor: (pagina.ajustes.paths || {}).config || "—" },
                            { etiqueta: "Caché", valor: (pagina.ajustes.paths || {}).cache || "—" }
                        ]
                        delegate: RowLayout {
                            width: parent.width
                            spacing: 12
                            Text {
                                text: modelData.etiqueta
                                color: Tema.textoDim
                                font.family: Tema.fuente
                                font.pixelSize: 13
                                Layout.preferredWidth: 110
                            }
                            Text {
                                text: modelData.valor
                                color: Tema.texto
                                font.family: Tema.mono
                                font.pixelSize: 11
                                elide: Text.ElideMiddle
                                Layout.fillWidth: true
                            }
                        }
                    }
                }
            }

            Rectangle {
                width: parent.width
                height: 92
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1

                Column {
                    anchors.fill: parent
                    anchors.margins: 18
                    spacing: 8
                    Text {
                        text: "Cliente nativo"
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        text: "Qt 6 Quick + Qt Multimedia sobre el servidor local. Sin WebView ni motor de navegador."
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                        width: parent.width
                    }
                }
            }

            Item { width: 1; height: 20 }
        }
    }
}
