import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import ".."
import "../componentes" as Comp

Item {
    id: pagina
    property var ajustes: ({})
    property bool guardando: false

    readonly property var proveedores: ajustes.providers || []
    readonly property var deshabilitados: ajustes.disabledProviders || []
    readonly property var prioridadManual: ajustes.providerPriority || []
    readonly property bool automatico: ajustes.autoSpeedPriority !== false
    readonly property bool bloqueado: ajustes.locked === true
    readonly property bool adultos: ajustes.adultContent === true
    readonly property string temaActual: ajustes.theme || "system"
    readonly property string idiomaActual: ajustes.language === "en" ? "en" : "es"

    // Orden efectivo que se enseña: por velocidad medida si el modo es automático;
    // si es manual, por la prioridad guardada, y los que falten al final.
    readonly property var proveedoresOrdenados: ordenarProveedores()
    readonly property var idsActivos: proveedoresOrdenados.filter(function(p) {
        return p.status === "active"
    }).map(function(p) { return p.id })

    Connections {
        target: api
        function onAjustesListos(datos) {
            pagina.ajustes = datos
            pagina.guardando = false
        }
        function onAjustesActualizados() { pagina.guardando = false }
        function onAjustesFallidos(mensaje) { pagina.guardando = false }
        function onError(mensaje) { pagina.guardando = false }
    }

    onVisibleChanged: {
        if (visible && ventana.servidorListo) api.cargarAjustes()
    }

    function deshabilitado(id) {
        return pagina.deshabilitados.indexOf(id) !== -1
    }

    function velocidadDe(id) {
        var lista = pagina.ajustes.providerSpeeds || []
        for (var i = 0; i < lista.length; i++) {
            if (lista[i] && lista[i].id === id) return lista[i]
        }
        return null
    }

    function textoVelocidad(id) {
        var v = pagina.velocidadDe(id)
        if (!v) return ""
        var partes = []
        if (v.mediaMs !== undefined && v.mediaMs !== null) {
            partes.push(Textos.t("ajustes.velocidadVideo", { ms: v.mediaMs }))
        }
        if (v.apiMs !== undefined && v.apiMs !== null) {
            partes.push(Textos.t("ajustes.velocidadApi", { ms: v.apiMs }))
        }
        return partes.join("  ·  ")
    }

    function ordenarProveedores() {
        var lista = pagina.proveedores.slice()
        var indices = {}
        for (var i = 0; i < pagina.prioridadManual.length; i++) indices[pagina.prioridadManual[i]] = i
        var posicion = {}
        for (var j = 0; j < lista.length; j++) posicion[lista[j].id] = j

        function puntuacionManual(id) {
            return indices[id] !== undefined ? indices[id] : 100000 + posicion[id]
        }
        function puntuacionVelocidad(id) {
            var v = pagina.velocidadDe(id)
            if (v && v.mediaMs !== undefined && v.mediaMs !== null) return v.mediaMs
            if (v && v.apiMs !== undefined && v.apiMs !== null) return v.apiMs
            return Number.MAX_SAFE_INTEGER
        }

        lista.sort(function(a, b) {
            if (pagina.automatico) {
                var va = puntuacionVelocidad(a.id)
                var vb = puntuacionVelocidad(b.id)
                if (va !== vb) return va - vb
            }
            return puntuacionManual(a.id) - puntuacionManual(b.id)
        })
        return lista
    }

    function guardar(cambios) {
        if (pagina.guardando) return
        pagina.guardando = true
        api.actualizarAjustes(cambios)
    }

    function cambiarTema(tema) {
        if (pagina.guardando || pagina.temaActual === tema) return
        pagina.guardar({ theme: tema })
    }

    function cambiarIdioma(idioma) {
        if (pagina.guardando || pagina.idiomaActual === idioma) return
        pagina.guardar({ language: idioma })
    }

    function cambiarPrioridadAutomatica(valor) {
        if (pagina.guardando || pagina.automatico === valor) return
        pagina.guardar({ autoSpeedPriority: valor })
    }

    function alternarProveedor(id) {
        if (pagina.guardando) return
        var nuevos = []
        for (var i = 0; i < pagina.deshabilitados.length; i++) {
            if (pagina.deshabilitados[i] !== id) nuevos.push(pagina.deshabilitados[i])
        }
        if (!pagina.deshabilitado(id)) nuevos.push(id)
        pagina.guardar({ disabledProviders: nuevos })
    }

    function mover(id, direccion) {
        if (pagina.guardando) return
        var ids = pagina.idsActivos.slice()
        var pos = ids.indexOf(id)
        var destino = pos + direccion
        if (pos < 0 || destino < 0 || destino >= ids.length) return
        var cambiado = ids[pos]
        ids[pos] = ids[destino]
        ids[destino] = cambiado
        // Un id guardado de un proveedor que hoy no carga no se pierde al reordenar.
        for (var j = 0; j < pagina.prioridadManual.length; j++) {
            var guardado = pagina.prioridadManual[j]
            if (ids.indexOf(guardado) === -1) ids.push(guardado)
        }
        pagina.guardar({ providerPriority: ids })
    }

    function alternarAdultos() {
        if (pagina.guardando) return
        pagina.guardar({ adultContent: !pagina.adultos })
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
                    text: Textos.t("ajustes.titulo")
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 34
                    font.bold: true
                    Layout.fillWidth: true
                }
                Comp.Boton {
                    texto: Textos.t("ajustes.actualizar")
                    pequeno: true
                    onPulsado: api.cargarAjustes()
                }
            }

            // Modo restringido: lo fija el servidor al arrancar (RONA_LOCKED). El
            // cliente lo lee y lo explica; no ofrece cambiarlo porque la API no lo permite.
            Rectangle {
                visible: pagina.bloqueado
                width: parent.width
                height: contenidoBloqueado.implicitHeight + 32
                radius: Tema.radio
                color: Tema.panelSuave
                border.color: Tema.acento
                border.width: 1

                Column {
                    id: contenidoBloqueado
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 16
                    spacing: 6

                    Text {
                        text: Textos.t("ajustes.bloqueadoTitulo")
                        color: Tema.acento
                        font.family: Tema.fuente
                        font.pixelSize: 16
                        font.bold: true
                    }
                    Text {
                        width: parent.width
                        text: Textos.t("ajustes.bloqueadoTexto")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        wrapMode: Text.WordWrap
                    }
                }
            }

            // Apariencia: tema e idioma.
            Rectangle {
                width: parent.width
                height: contenidoApariencia.implicitHeight + 36
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1

                Column {
                    id: contenidoApariencia
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: Textos.t("ajustes.apariencia")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }

                    Text {
                        text: Textos.t("ajustes.tema")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        font.bold: true
                    }
                    Flow {
                        width: parent.width
                        spacing: 8
                        Comp.Boton {
                            objectName: "temaSistema"
                            texto: Textos.t("ajustes.temaSistema")
                            pequeno: true
                            destacado: pagina.temaActual === "system"
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarTema("system")
                        }
                        Comp.Boton {
                            objectName: "temaOscuro"
                            texto: Textos.t("ajustes.temaOscuro")
                            pequeno: true
                            destacado: pagina.temaActual === "dark"
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarTema("dark")
                        }
                        Comp.Boton {
                            objectName: "temaClaro"
                            texto: Textos.t("ajustes.temaClaro")
                            pequeno: true
                            destacado: pagina.temaActual === "light"
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarTema("light")
                        }
                    }

                    Text {
                        text: Textos.t("ajustes.idioma")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        font.bold: true
                        topPadding: 4
                    }
                    Flow {
                        width: parent.width
                        spacing: 8
                        Comp.Boton {
                            objectName: "idiomaEs"
                            texto: Textos.t("ajustes.idiomaEs")
                            pequeno: true
                            destacado: pagina.idiomaActual === "es"
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarIdioma("es")
                        }
                        Comp.Boton {
                            objectName: "idiomaEn"
                            texto: Textos.t("ajustes.idiomaEn")
                            pequeno: true
                            destacado: pagina.idiomaActual === "en"
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarIdioma("en")
                        }
                    }
                    Text {
                        width: parent.width
                        text: Textos.t("ajustes.idiomaAyuda")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                    }
                }
            }

            // Proveedores: orden, activación y rechazados con su motivo.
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
                        text: Textos.t("ajustes.proveedores")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        visible: pagina.proveedores.length > 0
                        width: parent.width
                        text: Textos.t("ajustes.proveedoresAyuda")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                    }

                    Text {
                        visible: pagina.proveedores.length > 0
                        text: Textos.t("ajustes.orden")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        font.bold: true
                        topPadding: 4
                    }
                    Flow {
                        visible: pagina.proveedores.length > 0
                        width: parent.width
                        spacing: 8
                        Comp.Boton {
                            objectName: "prioridadAutomatica"
                            texto: Textos.t("ajustes.ordenAuto")
                            pequeno: true
                            destacado: pagina.automatico
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarPrioridadAutomatica(true)
                        }
                        Comp.Boton {
                            objectName: "prioridadManual"
                            texto: Textos.t("ajustes.ordenManual")
                            pequeno: true
                            destacado: !pagina.automatico
                            enabled: !pagina.guardando
                            onPulsado: pagina.cambiarPrioridadAutomatica(false)
                        }
                    }
                    Text {
                        visible: pagina.proveedores.length > 0
                        width: parent.width
                        text: pagina.automatico
                            ? Textos.t("ajustes.ordenAutoAyuda") : Textos.t("ajustes.ordenManualAyuda")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                    }

                    Text {
                        visible: pagina.proveedores.length === 0
                        text: Textos.t("ajustes.proveedoresVacio")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 13
                    }

                    Repeater {
                        model: pagina.proveedoresOrdenados
                        delegate: Rectangle {
                            id: filaProveedor
                            property var proveedor: modelData
                            readonly property bool esActivo: proveedor.status === "active"
                            readonly property bool apagado: pagina.deshabilitado(proveedor.id)
                            readonly property int posicionActiva: pagina.idsActivos.indexOf(proveedor.id)
                            width: parent.width
                            height: contenidoProveedor.implicitHeight + 24
                            radius: 8
                            color: Tema.panelSuave
                            border.color: Tema.regla
                            border.width: 1

                            ColumnLayout {
                                id: contenidoProveedor
                                anchors.left: parent.left
                                anchors.right: parent.right
                                anchors.top: parent.top
                                anchors.margins: 12
                                spacing: 6

                                RowLayout {
                                    Layout.fillWidth: true
                                    spacing: 12

                                    ColumnLayout {
                                        Layout.fillWidth: true
                                        spacing: 2

                                        Text {
                                            text: filaProveedor.proveedor.name || filaProveedor.proveedor.id || "?"
                                            color: Tema.texto
                                            font.family: Tema.fuente
                                            font.pixelSize: 14
                                            font.bold: true
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                        Text {
                                            text: filaProveedor.proveedor.id || ""
                                            color: Tema.textoDim
                                            font.family: Tema.mono
                                            font.pixelSize: 11
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                    }

                                    Text {
                                        objectName: "estadoProveedor"
                                        text: !filaProveedor.esActivo ? Textos.t("ajustes.rechazado")
                                            : (filaProveedor.apagado ? Textos.t("ajustes.desactivado")
                                                : Textos.t("ajustes.activo"))
                                        color: !filaProveedor.esActivo ? Tema.peligro
                                            : (filaProveedor.apagado ? Tema.textoDim : Tema.exito)
                                        font.family: Tema.mono
                                        font.pixelSize: 11
                                        font.bold: true
                                    }

                                    Comp.Boton {
                                        objectName: "proveedorSubir_" + filaProveedor.proveedor.id
                                        visible: filaProveedor.esActivo && !pagina.automatico
                                        texto: Textos.t("ajustes.subir")
                                        pequeno: true
                                        enabled: !pagina.guardando && filaProveedor.posicionActiva > 0
                                        onPulsado: pagina.mover(filaProveedor.proveedor.id, -1)
                                    }
                                    Comp.Boton {
                                        objectName: "proveedorBajar_" + filaProveedor.proveedor.id
                                        visible: filaProveedor.esActivo && !pagina.automatico
                                        texto: Textos.t("ajustes.bajar")
                                        pequeno: true
                                        enabled: !pagina.guardando
                                            && filaProveedor.posicionActiva >= 0
                                            && filaProveedor.posicionActiva < pagina.idsActivos.length - 1
                                        onPulsado: pagina.mover(filaProveedor.proveedor.id, 1)
                                    }
                                    Comp.Boton {
                                        objectName: "proveedorActivar_" + filaProveedor.proveedor.id
                                        visible: filaProveedor.esActivo
                                        texto: filaProveedor.apagado ? Textos.t("ajustes.activar")
                                            : Textos.t("ajustes.desactivar")
                                        pequeno: true
                                        destacado: filaProveedor.apagado
                                        enabled: !pagina.guardando
                                        onPulsado: pagina.alternarProveedor(filaProveedor.proveedor.id)
                                    }
                                }

                                Text {
                                    visible: filaProveedor.esActivo
                                        && pagina.textoVelocidad(filaProveedor.proveedor.id) !== ""
                                    text: pagina.textoVelocidad(filaProveedor.proveedor.id)
                                    color: Tema.textoDim
                                    font.family: Tema.mono
                                    font.pixelSize: 11
                                }

                                Text {
                                    visible: filaProveedor.esActivo
                                        && String(filaProveedor.proveedor.lastError || "").length > 0
                                    Layout.fillWidth: true
                                    text: Textos.t("ajustes.ultimoError", { mensaje: filaProveedor.proveedor.lastError || "" })
                                    color: Tema.peligro
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    wrapMode: Text.WordWrap
                                }

                                Text {
                                    visible: filaProveedor.esActivo
                                        && String(filaProveedor.proveedor.warning || "").length > 0
                                    Layout.fillWidth: true
                                    text: Textos.t("ajustes.aviso", { mensaje: filaProveedor.proveedor.warning || "" })
                                    color: Tema.textoDim
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    wrapMode: Text.WordWrap
                                }

                                Text {
                                    visible: !filaProveedor.esActivo
                                    Layout.fillWidth: true
                                    text: filaProveedor.proveedor.reason || filaProveedor.proveedor.lastError || ""
                                    color: Tema.peligro
                                    font.family: Tema.fuente
                                    font.pixelSize: 12
                                    wrapMode: Text.WordWrap
                                }
                            }
                        }
                    }
                }
            }

            // Contenido para adultos: lo decide el servidor y afecta a lo que pide
            // y sirve AniList, no es un filtro de pintado del cliente.
            Rectangle {
                width: parent.width
                height: contenidoAdultos.implicitHeight + 36
                radius: Tema.radio
                color: Tema.superficie
                border.color: Tema.regla
                border.width: 1

                Column {
                    id: contenidoAdultos
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: Textos.t("ajustes.adultos")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        width: parent.width
                        text: Textos.t("ajustes.adultosAyuda")
                        color: Tema.textoDim
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                    }
                    Comp.Boton {
                        objectName: "botonAdultos"
                        texto: pagina.adultos ? Textos.t("ajustes.adultosOcultar") : Textos.t("ajustes.adultosMostrar")
                        pequeno: true
                        destacado: pagina.adultos
                        enabled: !pagina.guardando
                        onPulsado: pagina.alternarAdultos()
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
                        text: Textos.t("ajustes.rutas")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Repeater {
                        model: [
                            { etiqueta: Textos.t("ajustes.rutaDatos"), valor: (pagina.ajustes.paths || {}).data || "—" },
                            { etiqueta: Textos.t("ajustes.rutaConfig"), valor: (pagina.ajustes.paths || {}).config || "—" },
                            { etiqueta: Textos.t("ajustes.rutaCache"), valor: (pagina.ajustes.paths || {}).cache || "—" }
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
                        text: Textos.t("ajustes.cliente")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        text: Textos.t("ajustes.clienteTexto")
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
