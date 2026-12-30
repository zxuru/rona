import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

// Inicio con la misma estructura que la app WinUI de Windows: Continuar viendo,
// Quiero ver, Mis listas, Novedades, Top 100, Popular ahora y Películas. Cada
// bloque pide y pinta por su cuenta: si AniList falla, el resto sigue.
Item {
    id: pagina
    property var feed: []
    property var tendencias: []
    property var continuar: []
    property var favoritos: []
    property var quieroVer: []
    property var recomendaciones: []
    property var top100: []
    property var popular: []
    property var peliculas: []
    property var listas: []
    property bool recomendacionesColdStart: false
    property bool cargando: true
    property bool cargaInicialPedida: false
    property string errorCarga: ""
    property string descubrimientoError: ""
    property bool cargandoRecomendaciones: true

    readonly property bool activaParaCargar: visible && ventana.servidorListo
    readonly property var generos: calcularGeneros(recomendaciones)
    readonly property bool hayAlgo: feed.length > 0 || tendencias.length > 0 || favoritos.length > 0
        || quieroVer.length > 0 || continuar.length > 0 || recomendaciones.length > 0
        || top100.length > 0 || popular.length > 0 || peliculas.length > 0 || listas.length > 0

    signal abierto(string proveedor, string referencia)
    signal buscarTexto(string texto)
    signal navegar(string destino)
    signal abrirLista(int id, string nombre)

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

    function cargarDescubrimiento() {
        if (typeof api.cargarDescubrimiento !== "function") return
        descubrimientoError = ""
        api.cargarDescubrimiento()
    }

    function cargarListas() {
        if (typeof api.cargarListas === "function") api.cargarListas()
    }

    function pedirCargaInicial() {
        if (!activaParaCargar || cargaInicialPedida) return
        cargaInicialPedida = true
        if (!hayAlgo) {
            cargando = true
            cargandoRecomendaciones = true
        }
        api.cargarInicio()
        cargarDescubrimiento()
        cargarListas()
    }

    function reintentar() {
        if (!activaParaCargar) return
        errorCarga = ""
        cargando = true
        cargandoRecomendaciones = true
        descubrimientoError = ""
        api.cargarInicio()
        cargarDescubrimiento()
        cargarListas()
    }

    function descubrir(item) {
        if (item && item.title) pagina.buscarTexto(String(item.title))
    }

    function actualizarLista(detalle) {
        if (!detalle || !detalle.id) return
        var copia = pagina.listas.slice()
        var cambiada = false
        for (var i = 0; i < copia.length; i++) {
            if (Number(copia[i].id) === Number(detalle.id)) {
                copia[i] = Object.assign({}, copia[i], { items: detalle.items || [] })
                cambiada = true
            }
        }
        if (cambiada) pagina.listas = copia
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
        function onDescubrimientoTopListo(items) { pagina.top100 = items || [] }
        function onDescubrimientoPopularListo(items) { pagina.popular = items || [] }
        function onDescubrimientoPeliculasListo(items) { pagina.peliculas = items || [] }
        function onDescubrimientoFallido(mensaje) {
            pagina.descubrimientoError = mensaje || Textos.t("app.noServidor")
        }
        function onListasCargadas(listas, proveedor, referencia) {
            if (proveedor !== "" || referencia !== "") return
            var recorte = (listas || []).slice(0, 4).map(function(l) {
                return Object.assign({}, l, { items: [] })
            })
            pagina.listas = recorte
            for (var i = 0; i < recorte.length; i++) {
                if (recorte[i].id > 0) api.cargarLista(recorte[i].id)
            }
        }
        function onListaDetalleListo(detalle) { pagina.actualizarLista(detalle) }
        function onListasCambiadas() {
            if (pagina.visible) pagina.cargarListas()
        }
        function onHistorialQuitado(clave) {
            if (pagina.visible) api.cargarInicio()
        }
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
        anchors.leftMargin: 40
        anchors.rightMargin: 40
        anchors.topMargin: 26
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth

        Column {
            width: Math.max(640, pagina.width - 80)
            spacing: 30

            Column {
                spacing: 8
                width: parent.width
                Text {
                    text: Textos.t("inicio.titulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 36
                    font.bold: true
                }
                Text {
                    width: Math.min(660, parent.width)
                    text: Textos.t("inicio.subtitulo")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 15
                    wrapMode: Text.WordWrap
                    lineHeight: 1.25
                }
            }

            // Error de carga: mensaje claro y botón para volver a pedir. El
            // esqueleto sólo se pinta mientras `cargando` está activo.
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
                        icono: "actualizar"
                        variante: "secundaria"
                        pequeno: true
                        onPulsado: pagina.reintentar()
                    }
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

                Comp.CarruselContinuar {
                    objectName: "filaContinuar"
                    width: parent.width
                    titulo: Textos.t("inicio.continuar")
                    conteo: pagina.continuar.length > 0
                        ? Textos.t("inicio.enCurso", { n: pagina.continuar.length }) : ""
                    items: pagina.continuar
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                    onQuitar: function(item) {
                        if (item && item.episodeRef) api.quitarDelHistorial(item.episodeRef)
                    }
                }

                // Quiero ver: siempre visible, con una pista cuando aún no hay nada.
                Column {
                    width: parent.width
                    spacing: 10
                    Item {
                        width: parent.width
                        height: 30
                        Row {
                            anchors.left: parent.left
                            anchors.bottom: parent.bottom
                            spacing: 10
                            Text {
                                id: tituloQuieroVer
                                text: Textos.t("inicio.quieroVer")
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 22
                                font.bold: true
                            }
                            Text {
                                visible: pagina.quieroVer.length > 0
                                anchors.baseline: tituloQuieroVer.baseline
                                text: String(pagina.quieroVer.length)
                                color: Tema.textoMuted
                                font.family: Tema.fuente
                                font.pixelSize: 12
                            }
                        }
                        Text {
                            anchors.right: parent.right
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: 4
                            text: Textos.t("inicio.quieroVerAyuda")
                            color: Tema.textoMuted
                            font.family: Tema.fuente
                            font.pixelSize: 12
                        }
                    }
                    Comp.CarruselAnime {
                        visible: pagina.quieroVer.length > 0
                        width: parent.width
                        titulo: ""
                        subtitulo: ""
                        conteo: ""
                        items: pagina.quieroVer
                        onAbierto: function(proveedor, referencia) {
                            pagina.abierto(proveedor, referencia)
                        }
                        onDescubrir: function(item) { pagina.descubrir(item) }
                    }
                    Rectangle {
                        visible: pagina.quieroVer.length === 0
                        width: Math.min(760, parent.width)
                        height: pistaQuieroVer.implicitHeight + 32
                        radius: Tema.radio
                        color: Tema.superficie
                        border.color: Tema.regla
                        border.width: 1
                        Row {
                            id: pistaQuieroVer
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 18
                            spacing: 14
                            Comp.Icono {
                                nombre: "corazon"
                                tamano: 20
                                color: Tema.acentoClaro
                                anchors.verticalCenter: parent.verticalCenter
                            }
                            Column {
                                width: parent.width - 34
                                spacing: 3
                                Text {
                                    text: Textos.t("inicio.quieroVerVacioTitulo")
                                    color: Tema.texto
                                    font.family: Tema.fuente
                                    font.pixelSize: 14
                                    font.bold: true
                                }
                                Text {
                                    width: parent.width
                                    text: Textos.t("inicio.quieroVerVacioTexto")
                                    color: Tema.textoMuted
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    wrapMode: Text.WordWrap
                                }
                            }
                        }
                    }
                }

                // Mis listas: cada una con sus primeros títulos; si no hay, una pista.
                Column {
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
                                id: tituloListasInicio
                                text: Textos.t("inicio.misListas")
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 22
                                font.bold: true
                            }
                            Text {
                                visible: pagina.listas.length > 0
                                anchors.baseline: tituloListasInicio.baseline
                                text: String(pagina.listas.length)
                                color: Tema.textoMuted
                                font.family: Tema.fuente
                                font.pixelSize: 12
                            }
                        }
                        Comp.Boton {
                            objectName: "botonGestionarListas"
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            texto: Textos.t("inicio.gestionarListas")
                            variante: "fantasma"
                            pequeno: true
                            onPulsado: pagina.navegar("listas")
                        }
                    }

                    Rectangle {
                        visible: pagina.listas.length === 0
                        width: Math.min(760, parent.width)
                        height: pistaListas.implicitHeight + 32
                        radius: Tema.radio
                        color: Tema.superficie
                        border.color: Tema.regla
                        border.width: 1
                        RowLayout {
                            id: pistaListas
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 18
                            spacing: 14
                            Comp.Icono {
                                nombre: "lista"
                                tamano: 20
                                color: Tema.acentoClaro
                                Layout.alignment: Qt.AlignVCenter
                            }
                            Column {
                                Layout.fillWidth: true
                                spacing: 3
                                Text {
                                    width: parent.width
                                    text: Textos.t("inicio.listasVacioTitulo")
                                    color: Tema.texto
                                    font.family: Tema.fuente
                                    font.pixelSize: 14
                                    font.bold: true
                                    wrapMode: Text.WordWrap
                                }
                                Text {
                                    width: parent.width
                                    text: Textos.t("inicio.listasVacioTexto")
                                    color: Tema.textoMuted
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    wrapMode: Text.WordWrap
                                }
                            }
                            Comp.Boton {
                                objectName: "botonCrearListaInicio"
                                Layout.alignment: Qt.AlignVCenter
                                texto: Textos.t("inicio.crearLista")
                                variante: "secundaria"
                                pequeno: true
                                onPulsado: pagina.navegar("listas")
                            }
                        }
                    }

                    Repeater {
                        model: pagina.listas.slice(0, 3)
                        delegate: Column {
                            id: bloqueLista
                            property var lista: modelData
                            width: parent.width
                            spacing: 10
                            Item {
                                width: parent.width
                                height: 30
                                Row {
                                    anchors.left: parent.left
                                    anchors.verticalCenter: parent.verticalCenter
                                    spacing: 9
                                    Comp.Icono {
                                        nombre: "lista"
                                        tamano: 14
                                        color: Tema.acentoClaro
                                    }
                                    Text {
                                        text: bloqueLista.lista.name || ""
                                        color: Tema.texto
                                        font.family: Tema.fuente
                                        font.pixelSize: 17
                                        font.bold: true
                                    }
                                    Rectangle {
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: chipLista.implicitWidth + 18
                                        height: 24
                                        radius: 12
                                        color: Tema.nombre === "light" ? "#F7E2D8" : "#1D1526"
                                        border.color: Tema.regla
                                        border.width: 1
                                        Text {
                                            id: chipLista
                                            anchors.centerIn: parent
                                            text: Number(bloqueLista.lista.itemCount) === 1
                                                ? Textos.t("listas.resumenUno")
                                                : Textos.t("listas.resumen", { n: Number(bloqueLista.lista.itemCount) || 0 })
                                            color: Tema.acentoClaro
                                            font.family: Tema.fuente
                                            font.pixelSize: 11
                                            font.bold: true
                                        }
                                    }
                                }
                                Comp.Boton {
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    texto: Textos.t("inicio.abrirLista")
                                    variante: "fantasma"
                                    pequeno: true
                                    onPulsado: pagina.abrirLista(bloqueLista.lista.id, bloqueLista.lista.name)
                                }
                            }
                            Comp.CarruselAnime {
                                visible: bloqueLista.lista.items && bloqueLista.lista.items.length > 0
                                width: parent.width
                                titulo: ""
                                subtitulo: ""
                                conteo: ""
                                items: bloqueLista.lista.items || []
                                onAbierto: function(proveedor, referencia) {
                                    pagina.abierto(proveedor, referencia)
                                }
                                onDescubrir: function(item) { pagina.descubrir(item) }
                            }
                            Rectangle {
                                visible: !bloqueLista.lista.items || bloqueLista.lista.items.length === 0
                                width: Math.min(760, parent.width)
                                height: 44
                                radius: 12
                                color: Tema.superficie
                                border.color: Tema.regla
                                border.width: 1
                                Text {
                                    anchors.left: parent.left
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    anchors.leftMargin: 14
                                    anchors.rightMargin: 14
                                    text: Textos.t("inicio.listaVacia")
                                    color: Tema.textoMuted
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    elide: Text.ElideRight
                                }
                            }
                        }
                    }
                }

                // Si AniList no responde, se avisa sin tumbar el resto de Inicio.
                Rectangle {
                    visible: pagina.descubrimientoError.length > 0
                    width: parent.width
                    height: avisoDescubrimiento.implicitHeight + 24
                    radius: Tema.radioControl
                    color: Tema.superficie
                    border.color: Tema.regla
                    border.width: 1
                    Text {
                        id: avisoDescubrimiento
                        anchors.left: parent.left
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.leftMargin: 16
                        anchors.rightMargin: 16
                        text: Textos.t("inicio.descubrimientoError", { mensaje: pagina.descubrimientoError })
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                    }
                }

                Comp.CarruselAnime {
                    objectName: "filaNovedades"
                    width: parent.width
                    titulo: Textos.t("inicio.novedades")
                    subtitulo: Textos.t("inicio.novedadesAyuda")
                    items: pagina.feed
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                    onDescubrir: function(item) { pagina.descubrir(item) }
                }

                Comp.CarruselAnime {
                    objectName: "filaTop"
                    visible: pagina.top100.length > 0
                    width: parent.width
                    titulo: Textos.t("inicio.top")
                    subtitulo: Textos.t("inicio.topAyuda")
                    conteo: pagina.top100.length > 0 ? String(pagina.top100.length) : ""
                    items: pagina.top100
                    mostrarRango: true
                    rangoInicial: 1
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                    onDescubrir: function(item) { pagina.descubrir(item) }
                }

                Comp.CarruselAnime {
                    objectName: "filaPopular"
                    visible: pagina.popular.length > 0
                    width: parent.width
                    titulo: Textos.t("inicio.popular")
                    subtitulo: Textos.t("inicio.popularAyuda")
                    conteo: pagina.popular.length > 0 ? String(pagina.popular.length) : ""
                    items: pagina.popular
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                    onDescubrir: function(item) { pagina.descubrir(item) }
                }

                Comp.CarruselAnime {
                    objectName: "filaPeliculas"
                    visible: pagina.peliculas.length > 0
                    width: parent.width
                    titulo: Textos.t("inicio.peliculas")
                    subtitulo: Textos.t("inicio.peliculasAyuda")
                    conteo: pagina.peliculas.length > 0 ? String(pagina.peliculas.length) : ""
                    items: pagina.peliculas
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                    onDescubrir: function(item) { pagina.descubrir(item) }
                }

                // Recomendaciones y géneros del motor propio, debajo de lo nuevo.
                Comp.Fila {
                    id: filaRecomendado
                    width: parent.width
                    titulo: Textos.t("inicio.recomendado")
                    items: pagina.recomendaciones
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                }

                Column {
                    visible: pagina.generos.length > 0
                    width: parent.width
                    spacing: 12
                    Text {
                        text: Textos.t("inicio.generos")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 22
                        font.bold: true
                    }
                    Text {
                        text: Textos.t("inicio.generosAyuda")
                        color: Tema.textoMuted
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

                Comp.CarruselAnime {
                    width: parent.width
                    titulo: Textos.t("inicio.tendencias")
                    items: pagina.tendencias
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                }

                Comp.CarruselAnime {
                    width: parent.width
                    titulo: Textos.t("inicio.favoritos")
                    items: pagina.favoritos
                    onAbierto: function(proveedor, referencia) {
                        pagina.abierto(proveedor, referencia)
                    }
                }

                Text {
                    visible: !pagina.cargando && pagina.errorCarga.length === 0 && !pagina.hayAlgo
                    width: parent.width
                    text: Textos.t("inicio.vacio")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 14
                    wrapMode: Text.WordWrap
                }
            }

            Item { width: 1; height: 20 }
        }
    }
}
