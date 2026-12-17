import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

Item {
    id: pagina
    property string proveedor: ""
    property string referencia: ""
    property var ficha: ({})
    property var episodios: []
    property bool cargando: true
    property string errorCarga: ""
    property var relacionados: []

    // Marcas del usuario: las listas que devuelve el servidor y el estado del
    // título abierto. Se pinta el cambio al pulsar y se confirma con la lista real.
    property var favoritos: []
    property var quieroVer: []
    property var vistos: []
    property bool esFavorito: false
    property bool enQuieroVer: false
    property bool marcadoVisto: false
    property bool ocupadoFavorito: false
    property bool ocupadoQuieroVer: false
    property bool ocupadoVisto: false
    property bool esperandoFavorito: false
    property bool esperandoQuieroVer: false
    property bool esperandoVisto: false

    // Episodios vistos del título: número (como texto) -> { finished, ratio, ... }.
    property var episodiosVistos: ({})
    property string descargandoClave: ""

    readonly property string claveActual: proveedor.length > 0 && referencia.length > 0
        ? proveedor + String.fromCharCode(31) + referencia : ""
    readonly property string idPortada: proveedor.length > 0 && referencia.length > 0
        ? portadas.idPara(proveedor, referencia) : ""
    readonly property bool modoSkeleton: cargando && errorCarga.length === 0

    function solicitarPortada() {
        if (proveedor.length > 0 && referencia.length > 0) {
            portadas.solicitar(proveedor, referencia)
        }
    }

    function contiene(lista, proveedorBuscado, referenciaBuscada) {
        if (!lista) return false
        for (var i = 0; i < lista.length; i++) {
            var r = lista[i] && lista[i].ref ? lista[i].ref : null
            if (r && r.providerId === proveedorBuscado && r.value === referenciaBuscada) return true
        }
        return false
    }

    function vistoDe(numero) {
        var fila = pagina.episodiosVistos[String(numero)]
        return fila ? fila : null
    }

    function claveDe(ref) {
        return ref.providerId + String.fromCharCode(31) + ref.value
    }

    // Siguiente episodio real de la lista cargada, para el reproductor.
    function siguienteDe(ep) {
        if (!ep || !ep.ref || !pagina.episodios) return null
        for (var i = 0; i < pagina.episodios.length; i++) {
            var actual = pagina.episodios[i]
            if (!actual || !actual.ref) continue
            if (actual.ref.providerId === ep.ref.providerId && actual.ref.value === ep.ref.value) {
                return i + 1 < pagina.episodios.length ? pagina.episodios[i + 1] : null
            }
        }
        return null
    }

    function alternarFavorito() {
        if (pagina.ocupadoFavorito || pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        var nuevo = !pagina.esFavorito
        pagina.esFavorito = nuevo
        pagina.ocupadoFavorito = true
        pagina.esperandoFavorito = false
        api.marcarFavorito({ providerId: pagina.proveedor, value: pagina.referencia }, nuevo)
    }

    function alternarQuieroVer() {
        if (pagina.ocupadoQuieroVer || pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        var nuevo = !pagina.enQuieroVer
        pagina.enQuieroVer = nuevo
        pagina.ocupadoQuieroVer = true
        pagina.esperandoQuieroVer = false
        api.marcarQuieroVer({ providerId: pagina.proveedor, value: pagina.referencia }, nuevo)
    }

    function alternarVisto() {
        if (pagina.ocupadoVisto || pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        var nuevo = !pagina.marcadoVisto
        pagina.marcadoVisto = nuevo
        pagina.ocupadoVisto = true
        pagina.esperandoVisto = false
        api.marcarVisto({ providerId: pagina.proveedor, value: pagina.referencia }, nuevo)
    }

    function descargar(ep) {
        if (!ep || !ep.ref || !ep.animeRef) return
        var clave = pagina.claveDe(ep.ref)
        if (pagina.descargandoClave === clave) return
        pagina.descargandoClave = clave
        api.crearDescarga(ep.animeRef, ep.ref, ep.mode || "sub")
    }

    function olvidarMarcas() {
        pagina.esFavorito = false
        pagina.enQuieroVer = false
        pagina.marcadoVisto = false
        pagina.ocupadoFavorito = false
        pagina.ocupadoQuieroVer = false
        pagina.ocupadoVisto = false
        pagina.esperandoFavorito = false
        pagina.esperandoQuieroVer = false
        pagina.esperandoVisto = false
    }

    function recargarBiblioteca() {
        if (pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        api.cargarBiblioteca()
        api.cargarEpisodiosVistos(pagina.proveedor, pagina.referencia)
    }

    function reintentarCarga() {
        if (pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        pagina.errorCarga = ""
        pagina.cargando = true
        pagina.ficha = ({})
        pagina.episodios = []
        pagina.relacionados = []
        api.cargarFicha(pagina.proveedor, pagina.referencia)
        if (pagina.visible) recargarBiblioteca()
    }

    function abrirRelacionado(proveedor, referencia) {
        if (!proveedor || !referencia) return
        pagina.abrirOtraFicha(proveedor, referencia)
    }

    signal volver()
    signal reproducir(var episodio)
    signal abrirOtraFicha(string proveedor, string referencia)

    Connections {
        target: api
        function onFichaLista(datos) {
            pagina.ficha = datos
            pagina.cargando = false
            pagina.errorCarga = ""
        }
        function onEpisodiosListos(lista) { pagina.episodios = lista }
        function onRelacionadosListos(proveedor, referencia, items) {
            if (proveedor !== pagina.proveedor || referencia !== pagina.referencia) return
            pagina.relacionados = items || []
        }
        function onFavoritosListos(items) {
            pagina.favoritos = items
            if (pagina.esperandoFavorito || !pagina.ocupadoFavorito) {
                pagina.esFavorito = pagina.contiene(items, pagina.proveedor, pagina.referencia)
                pagina.esperandoFavorito = false
                pagina.ocupadoFavorito = false
            }
        }
        function onQuieroVerListos(items) {
            pagina.quieroVer = items
            if (pagina.esperandoQuieroVer || !pagina.ocupadoQuieroVer) {
                pagina.enQuieroVer = pagina.contiene(items, pagina.proveedor, pagina.referencia)
                pagina.esperandoQuieroVer = false
                pagina.ocupadoQuieroVer = false
            }
        }
        function onVistosListos(items) {
            pagina.vistos = items
            if (pagina.esperandoVisto || !pagina.ocupadoVisto) {
                pagina.marcadoVisto = pagina.contiene(items, pagina.proveedor, pagina.referencia)
                pagina.esperandoVisto = false
                pagina.ocupadoVisto = false
            }
        }
        function onMarcaAplicada(tipo, clave, valor) {
            if (clave !== pagina.claveActual) return
            // El servidor confirma el alta/baja y enseguida llega la lista real.
            if (tipo === "favorito") pagina.esperandoFavorito = true
            else if (tipo === "quieroVer") pagina.esperandoQuieroVer = true
            else if (tipo === "visto") pagina.esperandoVisto = true
        }
        function onMarcaFallida(tipo, clave, valor, mensaje) {
            if (clave !== pagina.claveActual) return
            if (tipo === "favorito") {
                pagina.ocupadoFavorito = false
                pagina.esperandoFavorito = false
                pagina.esFavorito = !valor
            } else if (tipo === "quieroVer") {
                pagina.ocupadoQuieroVer = false
                pagina.esperandoQuieroVer = false
                pagina.enQuieroVer = !valor
            } else if (tipo === "visto") {
                pagina.ocupadoVisto = false
                pagina.esperandoVisto = false
                pagina.marcadoVisto = !valor
            }
        }
        function onEpisodiosVistosListos(clave, episodios) {
            if (clave !== pagina.claveActual) return
            var mapa = {}
            for (var i = 0; i < episodios.length; i++) {
                var fila = episodios[i]
                if (fila && fila.number !== undefined) mapa[String(fila.number)] = fila
            }
            pagina.episodiosVistos = mapa
        }
        function onDescargaCreada(id) { pagina.descargandoClave = "" }
        function onDescargaFallida(mensaje) { pagina.descargandoClave = "" }
        function onError(mensaje) {
            // Si la ficha no llega, el esqueleto se cambia por error + Reintentar.
            if (pagina.cargando && pagina.ficha.title === undefined) {
                pagina.errorCarga = mensaje && String(mensaje).length > 0
                    ? String(mensaje) : Textos.t("app.noServidor")
                pagina.cargando = false
            } else if (!pagina.cargando && pagina.episodios.length === 0
                       && pagina.ficha.title !== undefined && pagina.errorCarga.length === 0) {
                // La ficha llegó pero la lista de episodios no: mejor aviso con
                // «Reintentar» que dejar «Sin episodios disponibles» engañoso.
                pagina.errorCarga = mensaje && String(mensaje).length > 0
                    ? String(mensaje) : Textos.t("app.noServidor")
            }
            // Si la lista confirmada no llega, los botones no se quedan bloqueados.
            if (pagina.esperandoFavorito) { pagina.esperandoFavorito = false; pagina.ocupadoFavorito = false }
            if (pagina.esperandoQuieroVer) { pagina.esperandoQuieroVer = false; pagina.ocupadoQuieroVer = false }
            if (pagina.esperandoVisto) { pagina.esperandoVisto = false; pagina.ocupadoVisto = false }
        }
    }

    onProveedorChanged: {
        ficha = ({})
        episodios = []
        relacionados = []
        episodiosVistos = ({})
        errorCarga = ""
        cargando = true
        descargandoClave = ""
        olvidarMarcas()
        solicitarPortada()
        if (visible) recargarBiblioteca()
    }
    onReferenciaChanged: {
        ficha = ({})
        episodios = []
        relacionados = []
        episodiosVistos = ({})
        errorCarga = ""
        cargando = true
        descargandoClave = ""
        olvidarMarcas()
        solicitarPortada()
        if (visible) recargarBiblioteca()
    }
    onVisibleChanged: {
        if (visible && typeof ventana !== "undefined" && ventana && ventana.servidorListo) {
            recargarBiblioteca()
        }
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
                objectName: "botonVolverFicha"
                texto: Textos.t("ficha.volver")
                icono: "atras"
                variante: "secundaria"
                pequeno: true
                onPulsado: pagina.volver()
            }

            // Ficha que no llegó: aviso claro y reintento; sin esqueleto latiendo.
            Column {
                visible: !pagina.cargando && pagina.errorCarga.length > 0
                width: parent.width
                spacing: 12
                Text {
                    objectName: "errorFicha"
                    width: parent.width
                    text: Textos.t("ficha.error", { mensaje: pagina.errorCarga })
                    color: Tema.peligro
                    font.family: Tema.fuente
                    font.pixelSize: 14
                    wrapMode: Text.WordWrap
                }
                Comp.Boton {
                    objectName: "botonReintentarFicha"
                    texto: Textos.t("app.reintentar")
                    icono: "reintentar"
                    variante: "secundaria"
                    onPulsado: pagina.reintentarCarga()
                }
            }

            // Esqueleto con las mismas medidas que el contenido real: portada
            // 190×270, dos barras de título, tres de sinopsis y 6 filas de 58 px.
            Column {
                id: esqueleto
                visible: pagina.modoSkeleton
                width: parent.width
                spacing: 22

                RowLayout {
                    width: parent.width
                    spacing: 28

                    Comp.Esqueleto {
                        objectName: "esqueletoFicha"
                        Layout.preferredWidth: 190
                        Layout.preferredHeight: 270
                        Layout.alignment: Qt.AlignTop
                    }

                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.alignment: Qt.AlignTop
                        spacing: 12

                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.preferredWidth: 360
                            Layout.preferredHeight: 30
                        }
                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.preferredWidth: 220
                            Layout.preferredHeight: 20
                        }
                        Item { width: 1; height: 6 }
                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.fillWidth: true
                            Layout.preferredHeight: 14
                        }
                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.fillWidth: true
                            Layout.preferredHeight: 14
                        }
                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.preferredWidth: 280
                            Layout.preferredHeight: 14
                        }
                    }
                }

                Column {
                    width: parent.width
                    spacing: 8
                    Repeater {
                        model: 6
                        delegate: Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            width: parent.width
                            height: 58
                            radius: 8
                        }
                    }
                }
            }

            Column {
                visible: !pagina.cargando && pagina.errorCarga.length === 0
                width: parent.width
                spacing: 22

                RowLayout {
                    width: parent.width
                    spacing: 28

                    Rectangle {
                        id: portadaFicha
                        Layout.preferredWidth: 190
                        Layout.preferredHeight: 270
                        Layout.alignment: Qt.AlignTop
                        radius: Tema.radio
                        color: Tema.colorPara(pagina.ficha.title || "")
                        border.color: Tema.regla
                        border.width: 1
                        clip: true

                        Rectangle {
                            anchors.fill: parent
                            radius: parent.radius
                            gradient: Gradient {
                                GradientStop { position: 0.0; color: Qt.lighter(portadaFicha.color, 1.45) }
                                GradientStop { position: 1.0; color: Qt.darker(portadaFicha.color, 1.5) }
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
                                ? "image://portada/" + pagina.idPortada
                                : ""
                        }
                    }

                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.alignment: Qt.AlignTop
                        spacing: 9

                        Text {
                            Layout.fillWidth: true
                            text: pagina.ficha.title || Textos.t("ficha.sinTitulo")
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

                        Flow {
                            Layout.fillWidth: true
                            spacing: 10
                            topPadding: 4

                            Comp.Boton {
                                objectName: "botonFavorito"
                                icono: "corazon"
                                texto: pagina.esFavorito
                                    ? Textos.t("ficha.quitarFavorito") : Textos.t("ficha.anadirFavorito")
                                variante: pagina.esFavorito ? "primaria" : "secundaria"
                                pequeno: true
                                enabled: !pagina.ocupadoFavorito && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: pagina.alternarFavorito()
                            }
                            Comp.Boton {
                                objectName: "botonQuieroVer"
                                icono: "reloj"
                                texto: pagina.enQuieroVer
                                    ? Textos.t("ficha.quitarQuieroVer") : Textos.t("ficha.anadirQuieroVer")
                                variante: pagina.enQuieroVer ? "primaria" : "secundaria"
                                pequeno: true
                                enabled: !pagina.ocupadoQuieroVer && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: pagina.alternarQuieroVer()
                            }
                            Comp.Boton {
                                objectName: "botonVisto"
                                icono: "visto"
                                texto: pagina.marcadoVisto
                                    ? Textos.t("ficha.quitarVisto") : Textos.t("ficha.marcarVisto")
                                variante: pagina.marcadoVisto ? "primaria" : "secundaria"
                                pequeno: true
                                enabled: !pagina.ocupadoVisto && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: pagina.alternarVisto()
                            }
                        }
                    }
                }

                Text {
                    text: pagina.episodios.length > 0
                        ? Textos.t("ficha.episodios", { n: pagina.episodios.length })
                        : Textos.t("ficha.sinEpisodios")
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
                            readonly property string claveEp: (ep && ep.ref)
                                ? ep.ref.providerId + String.fromCharCode(31) + ep.ref.value : ""
                            readonly property var visto: pagina.vistoDe(ep.number)
                            width: parent.width
                            height: 58
                            radius: 8
                            color: raton.containsMouse ? Tema.elevada : Tema.superficie
                            border.color: raton.containsMouse ? Tema.acento : Tema.regla
                            border.width: 1

                            MouseArea {
                                id: raton
                                objectName: "filaEpisodio_" + index
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: pagina.reproducir(fila.ep)
                            }

                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 16
                                anchors.rightMargin: 10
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
                                    visible: fila.visto !== null && fila.visto.finished === true
                                    text: Textos.t("ficha.visto")
                                    color: Tema.exito
                                    font.family: Tema.mono
                                    font.pixelSize: 11
                                    font.bold: true
                                }

                                Text {
                                    visible: fila.visto !== null && fila.visto.finished !== true
                                        && Number(fila.visto.ratio) > 0.02
                                    text: fila.visto !== null
                                        ? Math.round(Number(fila.visto.ratio) * 100) + " %" : ""
                                    color: Tema.acento
                                    font.family: Tema.mono
                                    font.pixelSize: 11
                                }

                                Text {
                                    visible: fila.ep.durationS !== undefined && fila.ep.durationS > 0
                                    text: fila.ep.durationS !== undefined ? Tema.duracion(fila.ep.durationS) : ""
                                    color: Tema.textoDim
                                    font.family: Tema.mono
                                    font.pixelSize: 11
                                }

                                // Descargar: icono secundario que sólo se ve al pasar el
                                // ratón por la fila o al enfocarlo; no cambia el ancho.
                                Comp.Boton {
                                    id: botonDescarga
                                    objectName: "botonDescargar_" + index
                                    variante: "icono"
                                    icono: "descargar"
                                    texto: pagina.descargandoClave === fila.claveEp
                                        ? Textos.t("descargas.enviando") : Textos.t("descargas.descargar")
                                    enabled: pagina.descargandoClave !== fila.claveEp
                                    opacity: enabled && (raton.containsMouse || botonDescarga.hovered
                                        || botonDescarga.activeFocus) ? 1 : (enabled ? 0 : 0.45)
                                    onPulsado: pagina.descargar(fila.ep)
                                }

                                Comp.Boton {
                                    objectName: "botonVer_" + index
                                    variante: "primaria"
                                    icono: "play"
                                    pequeno: true
                                    texto: Textos.t("ficha.ver")
                                    onPulsado: pagina.reproducir(fila.ep)
                                }
                            }
                        }
                    }
                }

                // Hermanos de saga que la base ya conoce (/api/anime/:p/:r/related).
                // La fila se oculta sola cuando el servidor devuelve una lista vacía.
                Comp.Fila {
                    objectName: "filaRelacionados"
                    width: parent.width
                    titulo: Textos.t("ficha.relacionados")
                    items: pagina.relacionados
                    onAbierto: function(proveedor, referencia) {
                        pagina.abrirRelacionado(proveedor, referencia)
                    }
                }
            }

            Item { width: 1; height: 24 }
        }
    }
}
