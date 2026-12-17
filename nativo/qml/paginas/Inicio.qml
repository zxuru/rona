import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

Item {
    id: pagina
    property var feed: []
    property var tendencias: []
    property var continuar: []
    property var favoritos: []
    property var quieroVer: []
    property bool cargando: true
    property bool cargaInicialPedida: false

    readonly property bool activaParaCargar: visible && ventana.servidorListo

    signal abierto(string proveedor, string referencia)

    function pedirCargaInicial() {
        if (!activaParaCargar || cargaInicialPedida) return
        cargaInicialPedida = true
        api.cargarInicio()
    }

    Connections {
        target: api
        function onFeedListo(items) { pagina.feed = items; pagina.cargando = false }
        function onTendenciasListas(items) { pagina.tendencias = items }
        function onContinuarListo(items) { pagina.continuar = items }
        function onFavoritosListos(items) { pagina.favoritos = items }
        function onQuieroVerListos(items) { pagina.quieroVer = items }
    }

    // Una sola carga inicial por visita: al entrar en Inicio (o al pasar el
    // servidor a listo si ya estábamos aquí). Al salir se rearma para la próxima.
    onActivaParaCargarChanged: {
        if (activaParaCargar) pedirCargaInicial()
        else if (!visible) cargaInicialPedida = false
    }
    Component.onCompleted: pedirCargaInicial()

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
                    text: Textos.t("inicio.titulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 34
                    font.bold: true
                }
                Text {
                    text: Textos.t("inicio.subtitulo")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 14
                }
            }

            Comp.Fila {
                id: filaContinuar
                width: parent.width
                titulo: Textos.t("inicio.continuar")
                permitirQuitar: true
                items: pagina.continuar.map(function(i) {
                    return Object.assign({}, i, { ref: i.animeRef })
                })
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
                onQuitar: function(item) {
                    // La baja es por referencia del episodio: el servidor borra
                    // todas las filas de ese episodio y devuelve la fila nueva.
                    if (item && item.episodeRef) api.quitarDelHistorial(item.episodeRef)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: Textos.t("inicio.novedades")
                items: pagina.feed
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: Textos.t("inicio.tendencias")
                items: pagina.tendencias
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: Textos.t("inicio.favoritos")
                items: pagina.favoritos
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Comp.Fila {
                width: parent.width
                titulo: Textos.t("inicio.quieroVer")
                items: pagina.quieroVer
                onAbierto: function(proveedor, referencia) {
                    pagina.abierto(proveedor, referencia)
                }
            }

            Text {
                visible: !pagina.cargando
                    && pagina.feed.length === 0
                    && pagina.tendencias.length === 0
                    && pagina.favoritos.length === 0
                    && pagina.quieroVer.length === 0
                    && pagina.continuar.length === 0
                width: parent.width
                text: Textos.t("inicio.vacio")
                color: Tema.textoDim
                font.family: Tema.fuente
                font.pixelSize: 14
                wrapMode: Text.WordWrap
            }

            Item { width: 1; height: 24 }
        }
    }
}
