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

    // Presentación de la ficha: sinopsis plegable y lista de episodios por lotes
    // para que un título de cientos de capítulos no monte cientos de filas.
    property bool sinopsisExpandida: false
    property int episodiosVisibles: 24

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
    property var listasFicha: []
    property bool dialogoListasAbierto: false
    property bool ocupadoLista: false
    property bool agregarAListaNueva: false
    property string errorLista: ""

    readonly property string claveActual: proveedor.length > 0 && referencia.length > 0
        ? proveedor + String.fromCharCode(31) + referencia : ""
    readonly property string idPortada: proveedor.length > 0 && referencia.length > 0
        ? portadas.idPara(proveedor, referencia) : ""
    readonly property bool modoSkeleton: cargando && errorCarga.length === 0
    readonly property bool haySinopsis: !!(ficha && ficha.synopsis && String(ficha.synopsis).length > 0)
    readonly property bool sinopsisLarga: haySinopsis && String(ficha.synopsis).length > 280
    readonly property int totalEpisodios: episodios ? episodios.length : 0
    readonly property bool hayMasEpisodios: episodiosVisibles < totalEpisodios
    readonly property var sugerencia: calcularSugerencia()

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

    function tipoDe(datos) {
        if (!datos) return ""
        var formato = String(datos.format || "")
        var clase = String(datos.kind || "")
        if (formato === "movie" || clase === "movie") return Textos.t("tipo.pelicula")
        if (formato === "series" || clase === "tv") return Textos.t("tipo.serie")
        if (clase === "ova" || clase === "ona" || clase === "special") {
            return Textos.t("tipo." + clase)
        }
        return ""
    }

    function etiquetaEstado() {
        var estado = String((pagina.ficha && pagina.ficha.status) || "")
        if (estado.length === 0 || estado === "unknown") return ""
        return Textos.t("estado." + estado)
    }

    function esPelicula() {
        var f = pagina.ficha || ({})
        return String(f.format || "") === "movie" || String(f.kind || "") === "movie"
    }

    // Episodio que más ayuda a continuar: primero uno empezado a medias; si no,
    // el primer capítulo sin terminar; si ya está todo visto, el primero.
    function calcularSugerencia() {
        if (!pagina.episodios || pagina.episodios.length === 0) return null
        var primero = pagina.episodios[0]
        var primeroEnCurso = null
        var primeroSinTerminar = null
        for (var i = 0; i < pagina.episodios.length; i++) {
            var ep = pagina.episodios[i]
            if (!ep) continue
            var visto = pagina.vistoDe(ep.number)
            var terminado = visto !== null && visto.finished === true
            if (visto !== null && !terminado && Number(visto.ratio) > 0.02
                    && primeroEnCurso === null) {
                primeroEnCurso = ep
            }
            if (!terminado && primeroSinTerminar === null) primeroSinTerminar = ep
        }
        if (primeroEnCurso !== null) return { episodio: primeroEnCurso, motivo: "continuar" }
        if (primeroSinTerminar !== null) return { episodio: primeroSinTerminar, motivo: "empezar" }
        return { episodio: primero, motivo: "rever" }
    }

    function esSugerido(ep) {
        var s = pagina.sugerencia
        if (!s || !s.episodio || !s.episodio.ref || !ep || !ep.ref) return false
        return s.episodio.ref.providerId === ep.ref.providerId
            && s.episodio.ref.value === ep.ref.value
    }

    function textoPrincipal() {
        var s = pagina.sugerencia
        if (!s || !s.episodio) return ""
        if (pagina.esPelicula()) {
            return s.motivo === "continuar"
                ? Textos.t("ficha.continuarPelicula") : Textos.t("ficha.verPelicula")
        }
        var numero = s.episodio.number !== undefined ? s.episodio.number : "?"
        if (s.motivo === "continuar") return Textos.t("ficha.continuarEp", { n: numero })
        if (s.motivo === "empezar") return Textos.t("ficha.verEp", { n: numero })
        return Textos.t("ficha.volverVer")
    }

    function progresoEpisodio(ep, visto) {
        if (!visto || visto.finished === true) return 0
        var ratio = Number(visto.ratio)
        if (!isFinite(ratio) || ratio <= 0.02) return 0
        return Math.max(0, Math.min(1, ratio))
    }

    function textoMetaEpisodio(ep, visto) {
        if (!ep) return ""
        var partes = []
        var duracion = Number(ep.durationS)
        if (duracion > 0) partes.push(Tema.duracion(duracion))
        if (String(ep.mode || "") === "dub") partes.push(Textos.t("ficha.doblaje"))
        var ratio = pagina.progresoEpisodio(ep, visto)
        if (ratio > 0) {
            partes.push(Math.round(ratio * 100) + " %")
            if (duracion > 0 && ratio < 1) {
                var restante = Math.max(1, Math.ceil(duracion * (1 - ratio) / 60))
                partes.push(Textos.t("inicio.minRestantes", { min: restante }))
            }
        }
        return partes.join(" · ")
    }

    function chipsMeta() {
        var chips = []
        var f = pagina.ficha || ({})
        var formato = pagina.tipoDe(f)
        if (formato.length > 0) chips.push({ texto: formato, tono: "acento" })
        if (f.year !== undefined && f.year !== null && String(f.year).length > 0) {
            chips.push({ texto: String(f.year), tono: "neutro" })
        }
        var estado = pagina.etiquetaEstado()
        if (estado.length > 0) {
            chips.push({ texto: estado, tono: String(f.status || "") === "airing" ? "vivo" : "neutro" })
        }
        var total = Number(f.episodeCount)
        if (isFinite(total) && total > 0) {
            chips.push({ texto: Textos.t("ficha.episodiosTotal", { n: total }), tono: "neutro" })
        }
        return chips
    }

    function resumenEpisodios() {
        if (!pagina.episodios || pagina.episodios.length === 0) return ""
        var terminados = 0
        var enCurso = 0
        var restantes = 0
        for (var i = 0; i < pagina.episodios.length; i++) {
            var ep = pagina.episodios[i]
            var visto = ep ? pagina.vistoDe(ep.number) : null
            if (visto !== null && visto.finished === true) {
                terminados++
            } else if (pagina.progresoEpisodio(ep, visto) > 0) {
                enCurso++
                restantes++
            } else {
                restantes++
            }
        }
        var partes = []
        if (terminados > 0) {
            partes.push(terminados === 1
                ? Textos.t("ficha.unVisto") : Textos.t("ficha.nVistos", { n: terminados }))
        }
        if (enCurso > 0) partes.push(Textos.t("ficha.nEnCurso", { n: enCurso }))
        if (partes.length > 0) {
            partes.push(restantes === 1
                ? Textos.t("ficha.unRestante") : Textos.t("ficha.nRestantes", { n: restantes }))
        }
        return partes.join(" · ")
    }

    function mostrarMasEpisodios() {
        pagina.episodiosVisibles = Math.min(pagina.totalEpisodios, pagina.episodiosVisibles + 24)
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

    function alternarLista(lista) {
        if (!lista || !lista.id || pagina.ocupadoLista) return
        pagina.ocupadoLista = true
        pagina.errorLista = ""
        if (lista.contains === true) {
            api.quitarDeLista(lista.id, pagina.proveedor, pagina.referencia)
        } else {
            api.agregarALista(lista.id, { providerId: pagina.proveedor, value: pagina.referencia })
        }
    }

    function crearListaDesdeFicha() {
        if (pagina.ocupadoLista) return
        var nombre = campoNuevaListaFicha.text.trim()
        if (nombre.length === 0) {
            pagina.errorLista = Textos.t("listas.nombreVacio")
            return
        }
        pagina.ocupadoLista = true
        pagina.agregarAListaNueva = true
        pagina.errorLista = ""
        api.crearLista(nombre)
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
        pagina.listasFicha = []
        pagina.ocupadoLista = false
        pagina.agregarAListaNueva = false
        pagina.errorLista = ""
        pagina.dialogoListasAbierto = false
    }

    function recargarBiblioteca() {
        if (pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        api.cargarBiblioteca()
        api.cargarEpisodiosVistos(pagina.proveedor, pagina.referencia)
        if (typeof api.cargarListas === "function") {
            api.cargarListas(pagina.proveedor, pagina.referencia)
        }
    }

    function reintentarCarga() {
        if (pagina.proveedor.length === 0 || pagina.referencia.length === 0) return
        pagina.errorCarga = ""
        pagina.cargando = true
        pagina.ficha = ({})
        pagina.episodios = []
        pagina.relacionados = []
        pagina.sinopsisExpandida = false
        pagina.episodiosVisibles = 24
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
            pagina.sinopsisExpandida = false
        }
        function onEpisodiosListos(lista) {
            pagina.episodios = lista
            pagina.episodiosVisibles = 24
        }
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
        function onListasCargadas(listas, proveedor, referencia) {
            if (proveedor !== pagina.proveedor || referencia !== pagina.referencia) return
            pagina.listasFicha = listas || []
        }
        function onListaFallida(mensaje) {
            pagina.ocupadoLista = false
            pagina.agregarAListaNueva = false
            if (pagina.dialogoListasAbierto) {
                pagina.errorLista = mensaje || Textos.t("app.noServidor")
            }
        }
        function onListaCreada(lista) {
            if (pagina.agregarAListaNueva && pagina.dialogoListasAbierto && lista && lista.id) {
                pagina.agregarAListaNueva = false
                campoNuevaListaFicha.text = ""
                api.agregarALista(lista.id, { providerId: pagina.proveedor, value: pagina.referencia })
            }
        }
        function onListasCambiadas() {
            pagina.ocupadoLista = false
            pagina.agregarAListaNueva = false
            if (pagina.visible && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                    && typeof api.cargarListas === "function") {
                api.cargarListas(pagina.proveedor, pagina.referencia)
            }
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
        sinopsisExpandida = false
        episodiosVisibles = 24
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
        sinopsisExpandida = false
        episodiosVisibles = 24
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
        anchors.leftMargin: 32
        anchors.rightMargin: 24
        anchors.topMargin: 20
        anchors.bottomMargin: 20
        clip: true
        contentWidth: availableWidth
        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff

        Column {
            id: contenido
            width: Math.min(1160, parent.width)
            x: Math.max(0, (parent.width - width) / 2)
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
            Rectangle {
                visible: !pagina.cargando && pagina.errorCarga.length > 0
                width: parent.width
                height: columnaError.implicitHeight + 36
                radius: 14
                color: Tema.superficie
                border.color: Tema.peligro
                border.width: 1

                Column {
                    id: columnaError
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.margins: 18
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
            }

            // Esqueleto con las medidas del contenido real: portada 200×300,
            // título, chips, sinopsis y seis filas de episodio de 58 px.
            Column {
                id: esqueleto
                visible: pagina.modoSkeleton
                width: parent.width
                spacing: 24

                RowLayout {
                    width: parent.width
                    spacing: 28

                    Comp.Esqueleto {
                        objectName: "esqueletoFicha"
                        Layout.preferredWidth: 200
                        Layout.preferredHeight: 300
                        radius: 14
                        Layout.alignment: Qt.AlignTop
                    }

                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.alignment: Qt.AlignTop
                        spacing: 10

                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.preferredWidth: 420
                            Layout.preferredHeight: 34
                        }
                        Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            Layout.preferredWidth: 240
                            Layout.preferredHeight: 18
                        }
                        Row {
                            spacing: 6
                            topPadding: 4
                            Comp.Esqueleto {
                                objectName: "esqueletoFicha"
                                width: 78
                                height: 26
                                radius: 13
                            }
                            Comp.Esqueleto {
                                objectName: "esqueletoFicha"
                                width: 64
                                height: 26
                                radius: 13
                            }
                            Comp.Esqueleto {
                                objectName: "esqueletoFicha"
                                width: 96
                                height: 26
                                radius: 13
                            }
                        }
                        Item { width: 1; height: 4 }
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
                        Item { width: 1; height: 4 }
                        Row {
                            spacing: 8
                            Comp.Esqueleto {
                                objectName: "esqueletoFicha"
                                width: 130
                                height: 32
                            }
                            Comp.Esqueleto {
                                objectName: "esqueletoFicha"
                                width: 150
                                height: 32
                            }
                            Comp.Esqueleto {
                                objectName: "esqueletoFicha"
                                width: 110
                                height: 32
                            }
                        }
                    }
                }

                Column {
                    width: parent.width
                    spacing: 8
                    Comp.Esqueleto {
                        objectName: "esqueletoFicha"
                        width: 150
                        height: 24
                    }
                    Repeater {
                        model: 6
                        delegate: Comp.Esqueleto {
                            objectName: "esqueletoFicha"
                            width: parent.width
                            height: 58
                            radius: 10
                        }
                    }
                }
            }

            Column {
                visible: !pagina.cargando && pagina.errorCarga.length === 0
                width: parent.width
                spacing: 26

                // Cabecera: portada, identidad del título, sinopsis plegable y
                // acciones. Una sola acción principal (continuar o empezar).
                RowLayout {
                    width: parent.width
                    spacing: 28

                    Rectangle {
                        id: portadaFicha
                        Layout.preferredWidth: 200
                        Layout.preferredHeight: 300
                        Layout.alignment: Qt.AlignTop
                        radius: 14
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

                        Flow {
                            Layout.fillWidth: true
                            spacing: 6
                            visible: pagina.chipsMeta().length > 0

                            Repeater {
                                model: pagina.chipsMeta()
                                delegate: Rectangle {
                                    readonly property bool esAcento: modelData.tono === "acento"
                                    readonly property bool esVivo: modelData.tono === "vivo"
                                    width: chipMetaTexto.implicitWidth + 20
                                    height: 26
                                    radius: 13
                                    color: esAcento
                                        ? Qt.rgba(Tema.acento.r, Tema.acento.g, Tema.acento.b, 0.12)
                                        : (esVivo
                                            ? Qt.rgba(Tema.exito.r, Tema.exito.g, Tema.exito.b, 0.12)
                                            : Tema.elevada)
                                    border.width: 1
                                    border.color: esAcento
                                        ? Qt.rgba(Tema.acento.r, Tema.acento.g, Tema.acento.b, 0.42)
                                        : (esVivo
                                            ? Qt.rgba(Tema.exito.r, Tema.exito.g, Tema.exito.b, 0.42)
                                            : Tema.regla)

                                    Text {
                                        id: chipMetaTexto
                                        anchors.centerIn: parent
                                        text: modelData.texto
                                        color: parent.esAcento ? Tema.acento
                                            : (parent.esVivo ? Tema.exito : Tema.textoDim)
                                        font.family: Tema.fuente
                                        font.pixelSize: 12
                                        font.bold: parent.esAcento || parent.esVivo
                                    }
                                }
                            }
                        }

                        Text {
                            Layout.fillWidth: true
                            text: pagina.ficha.title || Textos.t("ficha.sinTitulo")
                            color: Tema.texto
                            font.family: Tema.fuente
                            font.pixelSize: 34
                            font.bold: true
                            lineHeight: 1.05
                            wrapMode: Text.WordWrap
                        }

                        Text {
                            Layout.fillWidth: true
                            visible: !!pagina.ficha.titleAlt
                            text: pagina.ficha.titleAlt || ""
                            color: Tema.textoDim
                            font.family: Tema.fuente
                            font.pixelSize: 16
                            wrapMode: Text.WordWrap
                        }

                        Text {
                            Layout.fillWidth: true
                            visible: (pagina.ficha.genres || []).length > 0
                            text: (pagina.ficha.genres || []).join("  ·  ")
                            color: Tema.textoDim
                            font.family: Tema.fuente
                            font.pixelSize: 13
                            wrapMode: Text.WordWrap
                        }

                        Text {
                            Layout.fillWidth: true
                            visible: (pagina.ficha.studios || []).length > 0
                            text: Textos.t("ficha.estudios", {
                                n: (pagina.ficha.studios || []).join(" · ")
                            })
                            color: Tema.textoDim
                            font.family: Tema.fuente
                            font.pixelSize: 12
                            elide: Text.ElideRight
                        }

                        Text {
                            id: textoSinopsis
                            objectName: "textoSinopsis"
                            Layout.fillWidth: true
                            Layout.topMargin: 4
                            visible: pagina.haySinopsis
                            text: pagina.ficha.synopsis || ""
                            color: Tema.texto
                            font.family: Tema.fuente
                            font.pixelSize: 14
                            lineHeight: 1.38
                            wrapMode: Text.WordWrap
                            maximumLineCount: pagina.sinopsisExpandida ? 100000 : 4
                            elide: Text.ElideRight
                        }

                        AbstractButton {
                            id: enlaceSinopsis
                            objectName: "botonLeerSinopsis"
                            visible: pagina.sinopsisLarga
                            Layout.preferredHeight: 20
                            Layout.alignment: Qt.AlignLeft
                            text: pagina.sinopsisExpandida
                                ? Textos.t("ficha.leerMenos") : Textos.t("ficha.leerMas")
                            hoverEnabled: true
                            focusPolicy: Qt.StrongFocus
                            Accessible.role: Accessible.Button
                            Accessible.name: text

                            contentItem: Text {
                                text: enlaceSinopsis.text
                                color: enlaceSinopsis.hovered || enlaceSinopsis.visualFocus
                                    ? Tema.acento : Tema.acentoFuerte
                                font.family: Tema.fuente
                                font.pixelSize: 13
                                font.bold: true
                                font.underline: enlaceSinopsis.hovered || enlaceSinopsis.visualFocus
                            }
                            background: Item {}
                            onClicked: pagina.sinopsisExpandida = !pagina.sinopsisExpandida
                        }

                        Flow {
                            Layout.fillWidth: true
                            Layout.topMargin: 6
                            spacing: 8

                            Comp.Boton {
                                objectName: "botonPrincipalFicha"
                                visible: pagina.sugerencia !== null
                                texto: pagina.textoPrincipal()
                                icono: "play"
                                variante: "primaria"
                                pequeno: true
                                enabled: pagina.sugerencia !== null
                                onPulsado: {
                                    if (pagina.sugerencia !== null) {
                                        pagina.reproducir(pagina.sugerencia.episodio)
                                    }
                                }
                            }
                            Comp.Boton {
                                objectName: "botonFavorito"
                                icono: "corazon"
                                texto: pagina.esFavorito
                                    ? Textos.t("ficha.quitarFavorito") : Textos.t("ficha.anadirFavorito")
                                variante: pagina.esFavorito ? "activo" : "secundaria"
                                pequeno: true
                                enabled: !pagina.ocupadoFavorito && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: pagina.alternarFavorito()
                            }
                            Comp.Boton {
                                objectName: "botonQuieroVer"
                                icono: "reloj"
                                texto: pagina.enQuieroVer
                                    ? Textos.t("ficha.quitarQuieroVer") : Textos.t("ficha.anadirQuieroVer")
                                variante: pagina.enQuieroVer ? "activo" : "secundaria"
                                pequeno: true
                                enabled: !pagina.ocupadoQuieroVer && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: pagina.alternarQuieroVer()
                            }
                            Comp.Boton {
                                objectName: "botonVisto"
                                icono: "visto"
                                texto: pagina.marcadoVisto
                                    ? Textos.t("ficha.quitarVisto") : Textos.t("ficha.marcarVisto")
                                variante: pagina.marcadoVisto ? "activo" : "secundaria"
                                pequeno: true
                                enabled: !pagina.ocupadoVisto && pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: pagina.alternarVisto()
                            }
                            Comp.Boton {
                                objectName: "botonListasFicha"
                                icono: "lista"
                                texto: Textos.t("ficha.anadirLista")
                                variante: "secundaria"
                                pequeno: true
                                enabled: pagina.proveedor.length > 0 && pagina.referencia.length > 0
                                onPulsado: {
                                    pagina.errorLista = ""
                                    pagina.agregarAListaNueva = false
                                    pagina.dialogoListasAbierto = true
                                    if (typeof api.cargarListas === "function") {
                                        api.cargarListas(pagina.proveedor, pagina.referencia)
                                    }
                                }
                            }
                        }
                    }
                }

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Tema.regla
                }

                // Episodios: una sola superficie con separadores finos, no una
                // tarjeta por fila. El episodio sugerido lleva el único «Ver»
                // primario; el resto son secundarios. El progreso va junto al
                // título, no flotando al otro extremo de la fila.
                Column {
                    width: parent.width
                    spacing: 12

                    RowLayout {
                        width: parent.width
                        spacing: 10

                        Rectangle {
                            width: 4
                            height: 22
                            radius: 2
                            color: Tema.acento
                        }
                        Text {
                            text: pagina.episodios.length > 0
                                ? Textos.t("ficha.episodios", { n: pagina.episodios.length })
                                : Textos.t("ficha.sinEpisodios")
                            color: Tema.texto
                            font.family: Tema.fuente
                            font.pixelSize: 22
                            font.bold: true
                        }
                        Item { Layout.fillWidth: true }
                        Text {
                            objectName: "resumenEpisodios"
                            visible: pagina.resumenEpisodios().length > 0
                            text: pagina.resumenEpisodios()
                            color: Tema.textoDim
                            font.family: Tema.fuente
                            font.pixelSize: 12
                        }
                    }

                    Rectangle {
                        visible: pagina.episodios.length > 0
                        width: parent.width
                        height: 1
                        color: Tema.regla
                    }

                    Rectangle {
                        visible: pagina.episodios.length > 0
                        width: parent.width
                        height: listaEpisodios.height
                        radius: 14
                        color: Tema.superficie
                        border.color: Tema.regla
                        border.width: 1
                        clip: true

                        Column {
                            id: listaEpisodios
                            width: parent.width

                            Repeater {
                                model: Math.min(pagina.episodios.length, pagina.episodiosVisibles)
                                delegate: Rectangle {
                                    id: fila
                                    property var ep: pagina.episodios[index]
                                    readonly property string claveEp: (ep && ep.ref)
                                        ? ep.ref.providerId + String.fromCharCode(31) + ep.ref.value : ""
                                    readonly property var visto: ep ? pagina.vistoDe(ep.number) : null
                                    readonly property bool terminado: visto !== null && visto.finished === true
                                    readonly property real progreso: pagina.progresoEpisodio(ep, visto)
                                    readonly property bool esSugerido: pagina.esSugerido(ep)
                                    readonly property string meta: pagina.textoMetaEpisodio(ep, visto)

                                    width: parent.width
                                    height: 58
                                    color: raton.containsMouse ? Tema.elevada : "transparent"

                                    Rectangle {
                                        visible: index > 0
                                        anchors.top: parent.top
                                        x: 16
                                        width: parent.width - 16
                                        height: 1
                                        color: Tema.regla
                                        opacity: 0.8
                                    }

                                    Rectangle {
                                        visible: fila.esSugerido
                                        anchors.left: parent.left
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: 3
                                        height: 32
                                        radius: 1
                                        color: Tema.acento
                                    }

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

                                        Rectangle {
                                            Layout.preferredWidth: 34
                                            Layout.preferredHeight: 34
                                            Layout.alignment: Qt.AlignVCenter
                                            radius: 17
                                            color: fila.terminado
                                                ? Qt.rgba(Tema.exito.r, Tema.exito.g, Tema.exito.b, 0.12)
                                                : (fila.esSugerido
                                                    ? Qt.rgba(Tema.acento.r, Tema.acento.g, Tema.acento.b, 0.12)
                                                    : Tema.elevada)
                                            border.width: 1
                                            border.color: fila.terminado
                                                ? Qt.rgba(Tema.exito.r, Tema.exito.g, Tema.exito.b, 0.42)
                                                : (fila.esSugerido ? Tema.acento : Tema.regla)

                                            Text {
                                                anchors.centerIn: parent
                                                text: fila.ep.number !== undefined ? String(fila.ep.number) : "?"
                                                color: fila.terminado ? Tema.exito
                                                    : (fila.esSugerido ? Tema.acento : Tema.textoDim)
                                                font.family: Tema.mono
                                                font.pixelSize: 13
                                                font.bold: fila.esSugerido || fila.terminado
                                            }
                                        }

                                        ColumnLayout {
                                            Layout.fillWidth: true
                                            Layout.alignment: Qt.AlignVCenter
                                            spacing: 2

                                            Text {
                                                Layout.fillWidth: true
                                                text: fila.ep.title || ("Episodio " + fila.ep.number)
                                                color: Tema.texto
                                                font.family: Tema.fuente
                                                font.pixelSize: 14
                                                font.bold: fila.esSugerido
                                                elide: Text.ElideRight
                                            }

                                            Text {
                                                Layout.fillWidth: true
                                                visible: fila.meta.length > 0
                                                text: fila.meta
                                                color: fila.progreso > 0 ? Tema.acento : Tema.textoDim
                                                font.family: Tema.fuente
                                                font.pixelSize: 11
                                                elide: Text.ElideRight
                                            }

                                            Rectangle {
                                                visible: fila.progreso > 0 && fila.progreso < 0.999
                                                Layout.fillWidth: true
                                                Layout.maximumWidth: 220
                                                Layout.preferredHeight: 3
                                                Layout.topMargin: 2
                                                radius: 1.5
                                                color: Tema.elevada

                                                Rectangle {
                                                    width: Math.max(4, parent.width * Math.max(0, Math.min(1, fila.progreso)))
                                                    height: parent.height
                                                    radius: parent.radius
                                                    color: Tema.acento
                                                }
                                            }
                                        }

                                        Text {
                                            visible: fila.terminado
                                            Layout.alignment: Qt.AlignVCenter
                                            text: Textos.t("ficha.visto")
                                            color: Tema.exito
                                            font.family: Tema.fuente
                                            font.pixelSize: 11
                                            font.bold: true
                                        }

                                        // Descargar: icono secundario, visible pero discreto
                                        // en reposo; se realza al pasar el ratón o enfocar.
                                        Comp.Boton {
                                            id: botonDescarga
                                            objectName: "botonDescargar_" + index
                                            Layout.alignment: Qt.AlignVCenter
                                            variante: "icono"
                                            icono: "descargar"
                                            texto: pagina.descargandoClave === fila.claveEp
                                                ? Textos.t("descargas.enviando") : Textos.t("descargas.descargar")
                                            enabled: pagina.descargandoClave !== fila.claveEp
                                            opacity: enabled
                                                ? ((raton.containsMouse || botonDescarga.hovered
                                                    || botonDescarga.activeFocus) ? 1 : 0.6)
                                                : 0.45
                                            onPulsado: pagina.descargar(fila.ep)
                                        }

                                        Comp.Boton {
                                            objectName: "botonVer_" + index
                                            Layout.alignment: Qt.AlignVCenter
                                            variante: fila.esSugerido && !fila.terminado
                                                ? "primaria" : "secundaria"
                                            icono: "play"
                                            pequeno: true
                                            texto: Textos.t("ficha.ver")
                                            onPulsado: pagina.reproducir(fila.ep)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    Comp.Boton {
                        objectName: "botonMasEpisodios"
                        visible: pagina.hayMasEpisodios
                        anchors.horizontalCenter: parent.horizontalCenter
                        texto: Textos.t("ficha.masEpisodios", {
                            n: Math.max(0, pagina.totalEpisodios - pagina.episodiosVisibles)
                        })
                        icono: "mas"
                        variante: "secundaria"
                        pequeno: true
                        onPulsado: pagina.mostrarMasEpisodios()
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

            Item { width: 1; height: 20 }
        }
    }

    Dialog {
        id: dialogoListas
        objectName: "dialogoListasFicha"
        parent: Overlay.overlay
        anchors.centerIn: parent
        width: Math.min(460, pagina.width - 60)
        modal: true
        padding: 0
        closePolicy: Popup.CloseOnEscape
        onClosed: {
            pagina.dialogoListasAbierto = false
            pagina.ocupadoLista = false
            pagina.agregarAListaNueva = false
        }

        background: Rectangle {
            radius: 16
            color: Tema.superficie
            border.color: Tema.bordeFuerte
            border.width: 1
        }

        contentItem: Item {
            implicitWidth: 400
            implicitHeight: columnaListasFicha.implicitHeight + 44

            ColumnLayout {
                id: columnaListasFicha
                anchors.fill: parent
                anchors.margins: 22
                spacing: 12

                Text {
                    Layout.fillWidth: true
                    text: Textos.t("ficha.listasTitulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 20
                    font.bold: true
                }
                Text {
                    Layout.fillWidth: true
                    text: Textos.t("ficha.listasAyuda")
                    color: Tema.textoMuted
                    font.family: Tema.fuente
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }

                Text {
                    visible: pagina.listasFicha.length === 0
                    Layout.fillWidth: true
                    text: Textos.t("ficha.listaVacia")
                    color: Tema.textoDim
                    font.family: Tema.fuente
                    font.pixelSize: 13
                    wrapMode: Text.WordWrap
                }

                Repeater {
                    model: pagina.listasFicha
                    delegate: Rectangle {
                        id: opcionLista
                        property var lista: modelData
                        Layout.fillWidth: true
                        Layout.preferredHeight: 44
                        radius: 10
                        color: lista && lista.contains === true ? Tema.acentoSuave
                            : (ratonOpcion.containsMouse ? Tema.elevada : Tema.fondoSuave)
                        border.color: lista && lista.contains === true ? Tema.acento : Tema.regla
                        border.width: 1

                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 12
                            anchors.rightMargin: 12
                            spacing: 10
                            Comp.Icono {
                                visible: opcionLista.lista && opcionLista.lista.contains === true
                                nombre: "visto"
                                tamano: 16
                                color: Tema.acentoClaro
                            }
                            Text {
                                Layout.fillWidth: true
                                text: opcionLista.lista ? String(opcionLista.lista.name || "") : ""
                                color: Tema.texto
                                font.family: Tema.fuente
                                font.pixelSize: 14
                                font.bold: true
                                elide: Text.ElideRight
                            }
                            Text {
                                text: opcionLista.lista && Number(opcionLista.lista.itemCount) === 1
                                    ? Textos.t("listas.resumenUno")
                                    : Textos.t("listas.resumen", { n: opcionLista.lista ? Number(opcionLista.lista.itemCount) || 0 : 0 })
                                color: Tema.textoMuted
                                font.family: Tema.fuente
                                font.pixelSize: 11
                            }
                        }

                        MouseArea {
                            id: ratonOpcion
                            objectName: "opcionListaFicha_" + index
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: pagina.alternarLista(opcionLista.lista)
                        }
                    }
                }

                Text {
                    visible: pagina.errorLista.length > 0
                    Layout.fillWidth: true
                    text: pagina.errorLista
                    color: Tema.peligro
                    font.family: Tema.fuente
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    TextField {
                        id: campoNuevaListaFicha
                        objectName: "campoNuevaListaFicha"
                        Layout.fillWidth: true
                        Layout.preferredHeight: 40
                        leftPadding: 12
                        rightPadding: 12
                        verticalAlignment: TextInput.AlignVCenter
                        placeholderText: Textos.t("ficha.listaNuevaPlaceholder")
                        color: Tema.texto
                        placeholderTextColor: Tema.textoMuted
                        selectionColor: Tema.acento
                        selectedTextColor: Tema.textoSobreAcento
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        maximumLength: 60
                        background: Rectangle {
                            radius: 10
                            color: Tema.fondoSuave
                            border.color: campoNuevaListaFicha.activeFocus ? Tema.acento : Tema.regla
                            border.width: 1
                        }
                        onAccepted: pagina.crearListaDesdeFicha()
                    }
                    Comp.Boton {
                        objectName: "botonCrearListaFicha"
                        texto: Textos.t("ficha.crearLista")
                        destacado: true
                        pequeno: true
                        enabled: !pagina.ocupadoLista
                        onPulsado: pagina.crearListaDesdeFicha()
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    Item { Layout.fillWidth: true }
                    Comp.Boton {
                        objectName: "botonCerrarListasFicha"
                        texto: Textos.t("ficha.cerrar")
                        variante: "fantasma"
                        pequeno: true
                        onPulsado: dialogoListas.close()
                    }
                }
            }
        }
    }

    onDialogoListasAbiertoChanged: {
        if (dialogoListasAbierto) {
            dialogoListas.open()
        } else if (dialogoListas.opened) {
            dialogoListas.close()
        }
    }
}
