import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

Item {
    id: pagina
    property var items: []
    property var espacio: ({})
    property bool cargando: true
    property string errorDescargas: ""

    readonly property bool hayActivas: {
        for (var i = 0; i < pagina.items.length; i++) {
            var estado = pagina.items[i].status
            if (estado === "queued" || estado === "downloading") return true
        }
        return false
    }
    readonly property bool hayEspacio: pagina.espacio.path !== undefined && pagina.espacio.path !== ""

    function recargar() {
        api.cargarDescargas()
        api.cargarEspacioDescargas()
    }

    function nombreEstado(estado) {
        return Textos.t("descargas.estado." + estado)
    }

    function etiquetaModo(modo) {
        return modo === "dub" ? Textos.t("descargas.doblaje") : Textos.t("descargas.subtitulado")
    }

    function esActiva(item) {
        return !!item && (item.status === "queued" || item.status === "downloading")
    }

    function esReanudable(item) {
        return !!item && (item.status === "paused" || item.status === "failed" || item.status === "cancelled")
    }

    function porcentaje(item) {
        if (!item || !item.totalBytes || item.totalBytes <= 0) return 0
        var valor = (Number(item.bytes) || 0) * 100 / Number(item.totalBytes)
        return Math.max(0, Math.min(100, Math.round(valor)))
    }

    function textoProgreso(item) {
        if (!item) return ""
        if (item.totalBytes !== undefined && item.totalBytes > 0) {
            return Textos.t("descargas.de", {
                hecho: Tema.bytes(item.bytes),
                total: Tema.bytes(item.totalBytes),
                porcentaje: pagina.porcentaje(item)
            })
        }
        return Tema.bytes(item.bytes)
    }

    function colorEstado(estado) {
        if (estado === "complete") return Tema.exito
        if (estado === "failed") return Tema.peligro
        if (estado === "paused") return Tema.textoDim
        return Tema.acento
    }

    Connections {
        target: api
        function onDescargasListas(lista) {
            pagina.items = lista
            pagina.cargando = false
            pagina.errorDescargas = ""
        }
        function onEspacioDescargasListo(datos) { pagina.espacio = datos }
        function onDescargasCambiadas() { pagina.recargar() }
        function onDescargasFallidas(mensaje) {
            pagina.cargando = false
            pagina.errorDescargas = mensaje
        }
    }

    onVisibleChanged: {
        if (visible && ventana.servidorListo) recargar()
    }

    // La cola sólo avanza mientras hay algo en marcha; cuando todo está quieto
    // el sondeo se para. Las acciones (pausar, reanudar, quitar) recargan en el acto.
    Timer {
        id: sondeo
        interval: 1000
        repeat: true
        running: pagina.visible && pagina.hayActivas
        onTriggered: {
            api.cargarDescargas()
            api.cargarEspacioDescargas()
        }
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
            spacing: 20

            RowLayout {
                width: parent.width
                Text {
                    text: Textos.t("descargas.titulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 34
                    font.bold: true
                    Layout.fillWidth: true
                }
                Comp.Boton {
                    objectName: "botonActualizarDescargas"
                    texto: Textos.t("descargas.actualizar")
                    pequeno: true
                    onPulsado: pagina.recargar()
                }
            }

            Rectangle {
                width: parent.width
                height: contenidoEspacio.implicitHeight + 32
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1

                Column {
                    id: contenidoEspacio
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 16
                    spacing: 6

                    Text {
                        text: Textos.t("descargas.espacioTitulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 16
                        font.bold: true
                    }
                    Text {
                        width: parent.width
                        text: pagina.hayEspacio
                            ? Textos.t("descargas.espacio", {
                                libre: Tema.bytes(pagina.espacio.freeBytes),
                                total: Tema.bytes(pagina.espacio.totalBytes),
                                ocupado: Tema.bytes(pagina.espacio.downloadsBytes)
                            })
                            : Textos.t("descargas.espacioCargando")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                    }
                    Text {
                        visible: pagina.hayEspacio
                        width: parent.width
                        text: pagina.hayEspacio ? Textos.t("descargas.carpeta", { ruta: pagina.espacio.path }) : ""
                        color: Tema.textoDim
                        font.family: Tema.mono
                        font.pixelSize: 11
                        elide: Text.ElideMiddle
                    }
                }
            }

            Text {
                visible: pagina.errorDescargas !== ""
                width: parent.width
                text: pagina.errorDescargas !== ""
                    ? Textos.t("descargas.error", { mensaje: pagina.errorDescargas }) : ""
                color: Tema.peligro
                font.family: Tema.fuente
                font.pixelSize: 13
                wrapMode: Text.WordWrap
            }

            Text {
                visible: !pagina.cargando && pagina.items.length === 0 && pagina.errorDescargas === ""
                width: parent.width
                text: Textos.t("descargas.vacia")
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 14
                wrapMode: Text.WordWrap
            }

            Column {
                width: parent.width
                spacing: 10

                Repeater {
                    model: pagina.items
                    delegate: Rectangle {
                        id: filaDescarga
                        property var descarga: modelData
                        readonly property bool activa: pagina.esActiva(descarga)
                        readonly property bool reanudable: pagina.esReanudable(descarga)
                        width: parent.width
                        height: contenidoFila.implicitHeight + 30
                        radius: Tema.radio
                        color: Tema.superficie
                        border.color: Tema.regla
                        border.width: 1

                        ColumnLayout {
                            id: contenidoFila
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 15
                            spacing: 8

                            RowLayout {
                                Layout.fillWidth: true
                                spacing: 12

                                Text {
                                    text: filaDescarga.descarga.title || ""
                                    color: Tema.texto
                                    font.family: Tema.fuente
                                    font.pixelSize: 15
                                    font.bold: true
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                    Layout.maximumWidth: 420
                                }
                                Text {
                                    text: filaDescarga.descarga.episodeLabel || ""
                                    color: Tema.textoDim
                                    font.family: Tema.mono
                                    font.pixelSize: 12
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: pagina.etiquetaModo(filaDescarga.descarga.mode)
                                    color: Tema.textoDim
                                    font.family: Tema.mono
                                    font.pixelSize: 11
                                }
                                Text {
                                    objectName: "estadoDescarga_" + filaDescarga.descarga.id
                                    text: pagina.nombreEstado(filaDescarga.descarga.status)
                                    color: pagina.colorEstado(filaDescarga.descarga.status)
                                    font.family: Tema.mono
                                    font.pixelSize: 12
                                    font.bold: true
                                }
                            }

                            Text {
                                visible: filaDescarga.descarga.error !== undefined
                                    && String(filaDescarga.descarga.error || "").length > 0
                                Layout.fillWidth: true
                                text: filaDescarga.descarga.error || ""
                                color: Tema.peligro
                                font.family: Tema.fuente
                                font.pixelSize: 12
                                wrapMode: Text.WordWrap
                            }

                            Rectangle {
                                visible: filaDescarga.descarga.totalBytes !== undefined
                                    && filaDescarga.descarga.totalBytes > 0
                                    && filaDescarga.descarga.status !== "complete"
                                Layout.fillWidth: true
                                Layout.preferredHeight: 6
                                radius: 3
                                color: Tema.regla

                                Rectangle {
                                    width: parent.width * pagina.porcentaje(filaDescarga.descarga) / 100
                                    height: parent.height
                                    radius: 3
                                    color: Tema.acento
                                }
                            }

                            RowLayout {
                                Layout.fillWidth: true
                                spacing: 10

                                Text {
                                    text: pagina.textoProgreso(filaDescarga.descarga)
                                    color: Tema.textoDim
                                    font.family: Tema.mono
                                    font.pixelSize: 11
                                    Layout.fillWidth: true
                                }

                                Comp.Boton {
                                    objectName: "botonPausar_" + filaDescarga.descarga.id
                                    visible: filaDescarga.activa
                                    texto: Textos.t("descargas.pausar")
                                    pequeno: true
                                    onPulsado: api.pausarDescarga(filaDescarga.descarga.id)
                                }
                                Comp.Boton {
                                    objectName: "botonReanudar_" + filaDescarga.descarga.id
                                    visible: filaDescarga.reanudable
                                    texto: Textos.t("descargas.reanudar")
                                    pequeno: true
                                    destacado: true
                                    onPulsado: api.reanudarDescarga(filaDescarga.descarga.id)
                                }
                                Comp.Boton {
                                    objectName: "botonQuitarDescarga_" + filaDescarga.descarga.id
                                    texto: Textos.t("descargas.quitar")
                                    pequeno: true
                                    onPulsado: api.eliminarDescarga(filaDescarga.descarga.id)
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
