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
    property var recomendaciones: []
    property bool recomendacionesColdStart: false
    property bool cargando: true
    property bool cargaInicialPedida: false
    property string errorCarga: ""
    property bool cargandoRecomendaciones: true

    readonly property bool activaParaCargar: visible && ventana.servidorListo
    readonly property var generos: calcularGeneros(recomendaciones)

    signal abierto(string proveedor, string referencia)
    signal buscarTexto(string texto)

    function calcularGeneros(items) {
        if (!items || items.length === 0) return []
        var cuentas = {}
        for (var i = 0; i < items.length; i++) {
            var tags = (items[i] && items[i].tags) ? items[i].tags : []
            for (var j = 0; j < tags.length; j++) {
                var nombre = String(tags[j] || "").trim()
                if (nombre.length === 0) continue
                cuentas[nombre] = (cuentas[nombre] || 0) + 1
            }
        }
        var lista = []
        for (var clave in cuentas) lista.push({ name: clave, count: cuentas[clave] })
        lista.sort(function(a, b) {
            if (b.count !== a.count) return b.count - a.count
            return a.name.localeCompare(b.name)
        })
        return lista.slice(0, 12)
    }

    function pedirCargaInicial() {
        if (!activaParaCargar || cargaInicialPedida) return
        cargaInicialPedida = true
        if (!hayContenido()) {
            cargando = true
            cargandoRecomendaciones = true
        }
        api.cargarInicio()
    }

    function hayContenido() {
        return feed.length > 0 || tendencias.length > 0 || favoritos.length > 0
            || quieroVer.length > 0 || continuar.length > 0 || recomendaciones.length > 0
    }

    function reintentar() {
        if (!activaParaCargar) return
        errorCarga = ""
        cargando = true
        cargandoRecomendaciones = true
        api.cargarInicio()
    }

    Connections {
        target: api
        function onFeedListo(items) {
            pagina.feed = items
            pagina.cargando = false
            pagina.errorCarga = ""
        }
        function onRecomendacionesListas(items, coldStart) {
            pagina.recomendaciones = items || []
            pagina.recomendacionesColdStart = coldStart === true
            pagina.cargandoRecomendaciones = false
        }
        function onRecomendacionesFallidas(mensaje) {
            pagina.cargandoRecomendaciones = false
        }
        function onTendenciasListas(items) { pagina.tendencias = items }
        function onContinuarListo(items) { pagina.continuar = items }
        function onFavoritosListos(items) { pagina.favoritos = items }
        function onQuieroVerListos(items) { pagina.quieroVer = items }
        function onError(mensaje) {
            // Si la primera carga falla, el esqueleto se cambia por un aviso con
            // «Reintentar»; nunca se queda latiendo para siempre.
            if (pagina.cargando && pagina.cargaInicialPedida && pagina.feed.length === 0) {
                pagina.errorCarga = mensaje && String(mensaje).length > 0
                    ? String(mensaje) : Textos.t("app.noServidor")
                pagina.cargando = false
                pagina.cargandoRecomendaciones = false
            }
        }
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

            // Error de carga: mensaje claro y botón para volver a pedir. El
            // esqueleto sólo se pinta mientras `cargando` está activo.
            Column {
                visible: !pagina.cargando && pagina.errorCarga.length > 0
                width: parent.width
                spacing: 12
                Text {
                    objectName: "errorInicio"
                    width: parent.width
                    text: Textos.t("inicio.error", { mensaje: pagina.errorCarga })
                    color: Tema.peligro
                    font.family: Tema.fuente
                    font.pixelSize: 14
                    wrapMode: Text.WordWrap
                }
                Comp.Boton {
                    objectName: "botonReintentarInicio"
                    texto: Textos.t("app.reintentar")
                    icono: "reintentar"
                    variante: "secundaria"
                    onPulsado: pagina.reintentar()
                }
            }

            // Esqueleto de la primera carga: dos filas de cinco tarjetas de
            // 158×204, con el mismo alto que ocuparán las filas reales.
            Column {
                visible: pagina.cargando
                width: parent.width
                spacing: 28
                Repeater {
                    model: 2
                    delegate: Item {
                        width: parent.width
                        height: 204
                        clip: true
                        Row {
                            spacing: 14
                            Repeater {
                                model: 5
                                delegate: Comp.Esqueleto {
                                    objectName: "esqueletoInicio"
                                    width: 158
                                    height: 204
                                }
                            }
                        }
                    }
                }
            }

            Column {
                visible: !pagina.cargando && pagina.errorCarga.length === 0
                width: parent.width
                spacing: 30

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
                    id: filaRecomendado
                    width: parent.width
                    titulo: Textos.t("inicio.recomendado")
                    items: pagina.recomendaciones
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                }

                // Banda de géneros: sale de las etiquetas reales de las
                // recomendaciones; sin etiquetas no se pinta el hueco.
                Column {
                    visible: pagina.generos.length > 0
                    width: parent.width
                    spacing: 12

                    Text {
                        text: Textos.t("inicio.generos")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 20
                        font.bold: true
                    }
                    Text {
                        text: Textos.t("inicio.generosAyuda")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                    }
                    Flow {
                        width: parent.width
                        spacing: 8
                        Repeater {
                            model: pagina.generos
                            delegate: Comp.Boton {
                                objectName: "genero_" + index
                                texto: modelData.name + " · " + modelData.count
                                variante: "secundaria"
                                pequeno: true
                                onPulsado: pagina.buscarTexto(modelData.name)
                            }
                        }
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
                    visible: !pagina.cargando && pagina.errorCarga.length === 0
                        && pagina.feed.length === 0
                        && pagina.tendencias.length === 0
                        && pagina.favoritos.length === 0
                        && pagina.quieroVer.length === 0
                        && pagina.continuar.length === 0
                        && pagina.recomendaciones.length === 0
                    width: parent.width
                    text: Textos.t("inicio.vacio")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 14
                    wrapMode: Text.WordWrap
                }
            }

            Item { width: 1; height: 24 }
        }
    }
}
