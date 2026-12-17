import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "../tema.js" as Tema
import "../componentes" as Comp

Item {
    id: pagina
    property var feed: []
    property var tendencias: []
    property var continuar: []
    property var favoritos: []
    property bool cargando: true

    signal abierto(string proveedor, string referencia)

    Connections {
        target: api
        function onFeedListo(items) { pagina.feed = items; pagina.cargando = false }
        function onTendenciasListas(items) { pagina.tendencias = items }
        function onContinuarListo(items) { pagina.continuar = items }
        function onFavoritosListos(items) { pagina.favoritos = items }
    }

    onVisibleChanged: {
        if (visible && ventana.servidorListo) api.cargarInicio()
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
            spacing: 30

            Column {
                spacing: 6
                Text {
                    text: "Esta noche en RoNa"
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 34
                    font.bold: true
                }
                Text {
                    text: "Tus pendientes y lo que acaba de llegar, en una ventana nativa."
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 14
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: "Continuar viendo"
                items: pagina.continuar.map(function(i) {
                    return Object.assign({}, i, { ref: i.animeRef })
                })
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: "Novedades"
                items: pagina.feed
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: "Tendencias"
                items: pagina.tendencias
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: "Favoritos"
                items: pagina.favoritos
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Text {
                visible: !pagina.cargando
                    && pagina.feed.length === 0
                    && pagina.tendencias.length === 0
                    && pagina.favoritos.length === 0
                    && pagina.continuar.length === 0
                width: parent.width
                text: "No hay nada que enseñar todavía. Busca un título o añade un proveedor en Ajustes."
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 14
                wrapMode: Text.WordWrap
            }

            Item { width: 1; height: 24 }
        }
    }
}
