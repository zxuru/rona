import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "../tema.js" as Tema
import "../componentes" as Comp

Item {
    id: pagina
    property string proveedor: ""
    property string referencia: ""
    property var ficha: ({})
    property var episodios: []
    property bool cargando: true
    readonly property string idPortada: proveedor.length > 0 && referencia.length > 0
        ? portadas.idPara(proveedor, referencia) : ""

    function solicitarPortada() {
        if (proveedor.length > 0 && referencia.length > 0) {
            portadas.solicitar(proveedor, referencia)
        }
    }

    signal volver()
    signal reproducir(var episodio)

    Connections {
        target: api
        function onFichaLista(datos) { pagina.ficha = datos; pagina.cargando = false }
        function onEpisodiosListos(lista) { pagina.episodios = lista }
    }

    onProveedorChanged: {
        ficha = ({})
        episodios = []
        cargando = true
        solicitarPortada()
    }
    onReferenciaChanged: {
        ficha = ({})
        episodios = []
        cargando = true
        solicitarPortada()
    }
    Component.onCompleted: solicitarPortada()

    ScrollView {
        anchors.fill: parent
        anchors.leftMargin: 36
        anchors.rightMargin: 20
        anchors.topMargin: 24
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth

        Column {
            width: Math.max(640, pagina.width - 60)
            spacing: 22

            Comp.Boton {
                texto: "← Volver"
                pequeno: true
                onPulsado: pagina.volver()
            }

            RowLayout {
                width: parent.width
                spacing: 28

                Rectangle {
                    id: portadaFicha
                    Layout.preferredWidth: 190
                    Layout.preferredHeight: 262
                    radius: Tema.radio
                    color: Tema.colorPara(pagina.ficha.title || "")
                    border.color: Tema.regla
                    border.width: 1
                    clip: true

                    Rectangle {
                        anchors.fill: parent
                        radius: parent.radius
                        gradient: Gradient {
                            GradientStop { position: 0.0; color: Qt.lighter(parent.parent.color, 1.45) }
                            GradientStop { position: 1.0; color: Qt.darker(parent.parent.color, 1.5) }
                        }
                    }

                    Text {
                        anchors.centerIn: parent
                        text: Tema.iniciales(pagina.ficha.title || "?")
                        color: Tema.texto
                        opacity: 0.92
                        font.family: Tema.fuente
                        font.pixelSize: 54
                        font.bold: true
                    }

                    Image {
                        anchors.fill: parent
                        visible: status === Image.Ready
                        fillMode: Image.PreserveAspectCrop
                        asynchronous: true
                        cache: false
                        sourceSize.width: Math.round(portadaFicha.width * 2)
                        sourceSize.height: Math.round(portadaFicha.height * 2)
                        source: pagina.idPortada.length > 0 && portadas.revision >= 0
                            && portadas.cargada(pagina.idPortada)
                            ? "image://portada/" + pagina.idPortada + "?v=" + portadas.revision
                            : ""
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 9

                    Text {
                        Layout.fillWidth: true
                        text: pagina.ficha.title || (pagina.cargando ? "Cargando ficha…" : "Sin título")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 32
                        font.bold: true
                        wrapMode: Text.WordWrap
                    }

                    Text {
                        visible: !!pagina.ficha.titleAlt
                        text: pagina.ficha.titleAlt || ""
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 15
                    }

                    Text {
                        text: [pagina.ficha.year, pagina.ficha.format, pagina.ficha.status]
                            .filter(function(v) { return v !== undefined && v !== null && v !== "" })
                            .join("  ·  ")
                        color: Tema.textoDim
                        font.family: Tema.mono
                        font.pixelSize: 12
                    }

                    Text {
                        text: (pagina.ficha.genres || []).join("  ·  ")
                        color: Tema.acento
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        font.bold: true
                    }

                    Text {
                        Layout.fillWidth: true
                        text: pagina.ficha.synopsis || ""
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        lineHeight: 1.35
                        wrapMode: Text.WordWrap
                    }
                }
            }

            Text {
                text: pagina.episodios.length > 0
                    ? ("Episodios (" + pagina.episodios.length + ")")
                    : (pagina.cargando ? "Cargando episodios…" : "Sin episodios disponibles")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 20
                font.bold: true
            }

            Column {
                width: parent.width
                spacing: 8

                Repeater {
                    model: pagina.episodios
                    delegate: Rectangle {
                        id: fila
                        property var ep: modelData
                        width: parent.width
                        height: 58
                        radius: 8
                        color: raton.containsMouse ? Tema.elevada : Tema.superficie
                        border.color: raton.containsMouse ? Tema.acento : Tema.regla
                        border.width: 1

                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 16
                            anchors.rightMargin: 12
                            spacing: 12

                            Text {
                                text: fila.ep.number !== undefined ? String(fila.ep.number) : "?"
                                color: Tema.acento
                                font.family: Tema.mono
                                font.pixelSize: 14
                                font.bold: true
                                Layout.preferredWidth: 36
                            }

                            Text {
                                text: fila.ep.title || ("Episodio " + fila.ep.number)
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 14
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }

                            Text {
                                visible: fila.ep.durationS !== undefined && fila.ep.durationS > 0
                                text: fila.ep.durationS !== undefined ? Tema.duracion(fila.ep.durationS) : ""
                                color: Tema.textoDim
                                font.family: Tema.mono
                                font.pixelSize: 11
                            }

                            Comp.Boton {
                                texto: "Ver"
                                pequeno: true
                                destacado: true
                                onPulsado: pagina.reproducir(fila.ep)
                            }
                        }

                        MouseArea {
                            id: raton
                            anchors.fill: parent
                            hoverEnabled: true
                            acceptedButtons: Qt.NoButton
                        }
                    }
                }
            }

            Item { width: 1; height: 24 }
        }
    }
}
