import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "componentes" as Comp
import "paginas" as Paginas

ApplicationWindow {
    id: ventana
    width: 1260
    height: 820
    minimumWidth: 960
    minimumHeight: 640
    visible: true
    title: "RoNa"
    color: Tema.fondo

    property string seccion: "inicio"
    property string seccionAnterior: "inicio"
    property bool servidorListo: false
    property string fichaProveedor: ""
    property string fichaRef: ""
    property var fuentesActuales: []
    property var pendiente: ({})
    property string aviso: ""
    property bool reproIniciada: false
    property string temaPreferido: "system"
    property bool adultosActivo: false
    property bool barraExpandida: true
    property string busquedaSuperior: ""
    property int listaActualId: 0
    property string listaActualNombre: ""

    readonly property string temaResuelto: resolverTema(temaPreferido)
    readonly property bool enReproductor: seccion === "reproductor"
    readonly property int anchoLateral: enReproductor ? 0 : (barraExpandida ? 232 : 72)

    function salirPantallaCompleta() {
        if (visibility === Window.FullScreen) showNormal()
    }

    function reproducirDesdeFicha(ep) {
        if (!ep || !ep.ref) return
        ventana.pendiente = {
            titulo: (ep.title || ("Episodio " + ep.number)) + (fichaPagina.ficha && fichaPagina.ficha.title ? " · " + fichaPagina.ficha.title : ""),
            animeRef: ep.animeRef,
            episodeRef: ep.ref,
            episodeNumber: ep.number,
            mode: ep.mode,
            startAtS: 0,
            siguiente: fichaPagina.siguienteDe(ep)
        }
        ventana.fuentesActuales = []
        api.reproducirEpisodio(ep.ref.providerId, ep.ref.value, ep.mode)
    }

    function resolverTema(preferido) {
        if (preferido === "light" || preferido === "dark") return preferido
        // «Sistema» sigue al esquema claro/oscuro que anuncia el escritorio.
        if (typeof Qt.styleHints !== "undefined" && Qt.styleHints
                && Qt.styleHints.colorScheme === Qt.ColorScheme.Light) {
            return "light"
        }
        return "dark"
    }

    function irA(nombre) {
        if (seccion === nombre) return
        api.cancelarReproduccion()
        if (seccion !== "ficha" && seccion !== "reproductor" && seccion !== "listaDetalle") {
            seccionAnterior = seccion
        } else if (seccion === "listaDetalle" && nombre !== "ficha" && nombre !== "reproductor") {
            seccionAnterior = "listas"
        }
        // Salir del reproductor por el menú también cierra su sesión: al
        // ocultarse la pantalla, Reproductor detiene el MediaPlayer y guarda.
        if (seccion === "reproductor") {
            fuentesActuales = []
            salirPantallaCompleta()
        }
        seccion = nombre
    }

    function abrirFicha(proveedor, referencia) {
        if (!proveedor || !referencia) return
        api.cancelarReproduccion()
        if (seccion !== "ficha" && seccion !== "reproductor") {
            seccionAnterior = seccion
        }
        if (seccion === "reproductor") {
            fuentesActuales = []
            salirPantallaCompleta()
        }
        fichaProveedor = proveedor
        fichaRef = referencia
        seccion = "ficha"
        api.cargarFicha(proveedor, referencia)
    }

    function abrirLista(id, nombre) {
        if (!id || id <= 0) return
        api.cancelarReproduccion()
        if (seccion !== "listaDetalle" && seccion !== "ficha" && seccion !== "reproductor") {
            seccionAnterior = seccion
        }
        listaActualId = id
        listaActualNombre = nombre || ""
        seccion = "listaDetalle"
    }

    function buscarDesdeTexto(texto) {
        var limpio = texto ? String(texto) : ""
        busquedaSuperior = limpio
        if (seccion === "reproductor") {
            fuentesActuales = []
            salirPantallaCompleta()
        }
        if (seccion !== "buscar") {
            if (seccion !== "ficha") seccionAnterior = seccion
            seccion = "buscar"
        }
        buscarPagina.buscarDesdeEnlace(limpio)
    }

    function buscarDesdeSuperior() {
        var limpio = busquedaSuperior.trim()
        if (limpio.length === 0) {
            campoBusquedaSuperior.forceActiveFocus()
            return
        }
        buscarDesdeTexto(limpio)
    }

    // Punto único de limpieza al terminar la aplicación: lo llama main.cpp
    // antes de parar el servidor y salir (bandeja, cierre de ventana, señales).
    function prepararSalida() {
        reproductorPagina.prepararSalida()
    }

    // Enlace local recibido por instancia única o al arrancar con `--query`:
    // sólo navega a Buscar o a Ficha con las rutas reales que ya usa la ventana.
    function aplicarEnlace(enlace) {
        if (!enlace) return
        api.cancelarReproduccion()
        var consulta = enlace.query ? String(enlace.query) : ""
        if (consulta.length > 0) {
            buscarDesdeTexto(consulta)
            return
        }
        if (enlace.provider && enlace.ref) {
            abrirFicha(String(enlace.provider), String(enlace.ref))
        }
    }

    onVisibleChanged: {
        if (!visible) {
            api.cancelarReproduccion()
            salirPantallaCompleta()
            // Aviso único de «sigue en segundo plano» al ocultarse a la bandeja:
            // Bandeja::avisarOculto lo muestra una sola vez por ejecución.
            if (typeof bandeja !== "undefined" && bandeja && bandeja.disponible
                    && typeof bandeja.avisarOculto === "function") {
                bandeja.avisarOculto(Textos.t("app.avisoBandeja"))
            }
        }
    }

    onClosing: function(close) {
        api.cancelarReproduccion()
        if (typeof bandeja !== "undefined" && bandeja && bandeja.disponible) {
            close.accepted = false
            bandeja.ocultar()
        } else {
            reproductorPagina.prepararSalida()
        }
    }

    function mostrarError(mensaje) {
        aviso = mensaje
        avisoTimer.restart()
    }

    onTemaResueltoChanged: Tema.aplicar(temaResuelto)
    Component.onCompleted: Tema.aplicar(temaResuelto)

    // Fondo con el degradado ciruela de la app WinUI.
    Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            GradientStop { position: 0.0; color: Tema.gradiente0 }
            GradientStop { position: 0.5; color: Tema.gradiente1 }
            GradientStop { position: 1.0; color: Tema.gradiente2 }
        }
    }

    Row {
        anchors.fill: parent

        // Barra lateral agrupada, colapsable a iconos de 44×44.
        Rectangle {
            id: barraLateral
            visible: !ventana.enReproductor
            width: ventana.anchoLateral
            height: parent.height
            color: Tema.sidebarFondo
            border.color: Tema.sidebarBorde
            border.width: visible ? 1 : 0
            clip: true

            Behavior on width { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }

            Row {
                id: cabeceraLateral
                x: 14
                y: 12
                height: 40
                spacing: 8

                Comp.Boton {
                    objectName: "botonMenuLateral"
                    variante: "icono"
                    icono: "menu"
                    iconoTamano: 18
                    texto: Textos.t("app.menuMostrar")
                    onPulsado: ventana.barraExpandida = !ventana.barraExpandida
                }

                Row {
                    visible: ventana.barraExpandida
                    spacing: 10
                    anchors.verticalCenter: parent.verticalCenter
                    Image {
                        width: 30
                        height: 30
                        source: Qt.resolvedUrl("iconos/marca.png")
                        sourceSize.width: 60
                        sourceSize.height: 60
                        smooth: true
                        fillMode: Image.PreserveAspectFit
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: "RoNa"
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 20
                        font.bold: true
                    }
                }
            }

            ScrollView {
                id: scrollNavegacion
                anchors.top: cabeceraLateral.bottom
                anchors.topMargin: 14
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: ventana.barraExpandida ? tarjetaLateral.top : textoVersion.top
                anchors.bottomMargin: 8
                clip: true
                contentWidth: availableWidth

                Column {
                    width: scrollNavegacion.availableWidth
                    spacing: 6

                    Text {
                        visible: ventana.barraExpandida
                        width: parent.width
                        leftPadding: 12
                        topPadding: 2
                        bottomPadding: 2
                        text: Textos.t("nav.explorar")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 11
                        font.bold: true
                        font.letterSpacing: 0.9
                    }
                    Comp.ItemNavegacion {
                        objectName: "nav_inicio"
                        clave: "inicio"
                        etiqueta: Textos.t("nav.inicio")
                        icono: "inicio"
                        activo: ventana.seccion === "inicio"
                        expandido: ventana.barraExpandida
                        onPulsado: ventana.irA("inicio")
                    }

                    Text {
                        visible: ventana.barraExpandida
                        width: parent.width
                        leftPadding: 12
                        topPadding: 10
                        bottomPadding: 2
                        text: Textos.t("nav.biblioteca")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 11
                        font.bold: true
                        font.letterSpacing: 0.9
                    }
                    Comp.ItemNavegacion {
                        objectName: "nav_historial"
                        clave: "historial"
                        etiqueta: Textos.t("nav.historial")
                        icono: "reloj"
                        activo: ventana.seccion === "historial"
                        expandido: ventana.barraExpandida
                        onPulsado: ventana.irA("historial")
                    }
                    Comp.ItemNavegacion {
                        objectName: "nav_descargas"
                        clave: "descargas"
                        etiqueta: Textos.t("nav.descargas")
                        icono: "descargas"
                        activo: ventana.seccion === "descargas"
                        expandido: ventana.barraExpandida
                        onPulsado: ventana.irA("descargas")
                    }
                    Comp.ItemNavegacion {
                        objectName: "nav_listas"
                        clave: "listas"
                        etiqueta: Textos.t("nav.listas")
                        icono: "lista"
                        activo: ventana.seccion === "listas" || ventana.seccion === "listaDetalle"
                        expandido: ventana.barraExpandida
                        onPulsado: ventana.irA("listas")
                    }
                    Comp.ItemNavegacion {
                        objectName: "nav_perfil"
                        clave: "perfil"
                        etiqueta: Textos.t("nav.perfil")
                        icono: "perfil"
                        activo: ventana.seccion === "perfil"
                        expandido: ventana.barraExpandida
                        onPulsado: ventana.irA("perfil")
                    }

                    Text {
                        visible: ventana.barraExpandida
                        width: parent.width
                        leftPadding: 12
                        topPadding: 10
                        bottomPadding: 2
                        text: Textos.t("nav.sistema")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 11
                        font.bold: true
                        font.letterSpacing: 0.9
                    }
                    Comp.ItemNavegacion {
                        objectName: "nav_ajustes"
                        clave: "ajustes"
                        etiqueta: Textos.t("nav.ajustes")
                        icono: "ajustes"
                        activo: ventana.seccion === "ajustes"
                        expandido: ventana.barraExpandida
                        onPulsado: ventana.irA("ajustes")
                    }
                }
            }

            Rectangle {
                id: tarjetaLateral
                visible: ventana.barraExpandida
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: textoVersion.top
                anchors.leftMargin: 14
                anchors.rightMargin: 14
                anchors.bottomMargin: 8
                height: 116
                radius: 14
                color: Tema.tarjetaLateralFondo
                border.color: Tema.sidebarBorde
                border.width: 1

                Column {
                    anchors.fill: parent
                    anchors.margins: 14
                    spacing: 6
                    Comp.Icono {
                        nombre: "reloj"
                        tamano: 16
                        color: Tema.acentoClaro
                    }
                    Text {
                        width: parent.width
                        text: Textos.t("app.progresoTitulo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        font.bold: true
                        wrapMode: Text.WordWrap
                    }
                    Text {
                        width: parent.width
                        text: Textos.t("app.progresoTexto")
                        color: Tema.textoMuted
                        font.family: Tema.fuente
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                        lineHeight: 1.25
                    }
                }
            }

            Text {
                id: textoVersion
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                anchors.margins: 16
                horizontalAlignment: ventana.barraExpandida ? Text.AlignLeft : Text.AlignHCenter
                text: ventana.barraExpandida ? ("v" + versionAplicacion + "  ·  Qt 6") : ("v" + versionAplicacion)
                color: Tema.textoMuted
                font.family: Tema.mono
                font.pixelSize: 10
            }
        }

        Item {
            width: parent.width - ventana.anchoLateral
            height: parent.height

            // Barra superior con el buscador, como la TitleBar de WinUI.
            Rectangle {
                id: barraSuperior
                visible: !ventana.enReproductor
                width: parent.width
                height: visible ? 54 : 0
                color: "transparent"
                z: 5

                Rectangle {
                    id: cajaBusquedaSuperior
                    x: 40
                    anchors.verticalCenter: parent.verticalCenter
                    width: Math.min(460, Math.max(220, barraSuperior.width - 80))
                    height: 38
                    radius: 12
                    color: Tema.superficie
                    border.color: campoBusquedaSuperior.activeFocus ? Tema.acento : Tema.regla
                    border.width: 1

                    Rectangle {
                        id: lupaSuperior
                        anchors.left: parent.left
                        anchors.leftMargin: 4
                        anchors.verticalCenter: parent.verticalCenter
                        width: 30
                        height: 30
                        radius: 8
                        color: ratonLupa.containsMouse ? Tema.hover : "transparent"
                        Comp.Icono {
                            anchors.centerIn: parent
                            nombre: "buscar"
                            tamano: 14
                            color: ratonLupa.containsMouse ? Tema.acentoClaro : Tema.textoMuted
                        }
                        MouseArea {
                            id: ratonLupa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: ventana.buscarDesdeSuperior()
                        }
                    }

                    TextField {
                        id: campoBusquedaSuperior
                        objectName: "campoBusquedaSuperior"
                        anchors.left: lupaSuperior.right
                        anchors.leftMargin: 2
                        anchors.right: limpiarSuperior.left
                        anchors.rightMargin: 2
                        anchors.top: parent.top
                        anchors.bottom: parent.bottom
                        verticalAlignment: TextInput.AlignVCenter
                        leftPadding: 2
                        rightPadding: 2
                        topPadding: 0
                        bottomPadding: 0
                        text: ventana.busquedaSuperior
                        placeholderText: Textos.t("buscar.placeholderSuperior")
                        color: Tema.texto
                        placeholderTextColor: Tema.textoMuted
                        selectionColor: Tema.acento
                        selectedTextColor: Tema.textoSobreAcento
                        font.family: Tema.fuente
                        font.pixelSize: 13
                        selectByMouse: true
                        background: Item {}
                        onTextEdited: ventana.busquedaSuperior = text
                        onAccepted: ventana.buscarDesdeSuperior()
                    }

                    Rectangle {
                        id: limpiarSuperior
                        visible: campoBusquedaSuperior.text.length > 0
                        anchors.right: parent.right
                        anchors.rightMargin: 7
                        anchors.verticalCenter: parent.verticalCenter
                        width: 24
                        height: 24
                        radius: 12
                        color: ratonLimpiar.containsMouse ? Tema.hover : "transparent"
                        Comp.Icono {
                            anchors.centerIn: parent
                            nombre: "cerrar"
                            tamano: 11
                            color: Tema.textoMuted
                        }
                        MouseArea {
                            id: ratonLimpiar
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                ventana.busquedaSuperior = ""
                                buscarPagina.borrarBusqueda()
                                campoBusquedaSuperior.forceActiveFocus()
                            }
                        }
                    }
                }
            }

            StackLayout {
                id: pila
                anchors.top: barraSuperior.visible ? barraSuperior.bottom : parent.top
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                currentIndex: ventana.seccion === "inicio" ? 0
                    : ventana.seccion === "buscar" ? 1
                    : ventana.seccion === "ficha" ? 2
                    : ventana.seccion === "ajustes" ? 3
                    : ventana.seccion === "reproductor" ? 4
                    : ventana.seccion === "descargas" ? 5
                    : ventana.seccion === "historial" ? 6
                    : ventana.seccion === "listas" ? 7
                    : ventana.seccion === "listaDetalle" ? 8
                    : 9

                Paginas.Inicio {
                    id: inicioPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                    onBuscarTexto: function(texto) {
                        ventana.buscarDesdeTexto(texto)
                    }
                    onNavegar: function(destino) {
                        ventana.irA(destino)
                    }
                    onAbrirLista: function(id, nombre) {
                        ventana.abrirLista(id, nombre)
                    }
                }

                Paginas.Buscar {
                    id: buscarPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                    onAjustesSolicitados: ventana.irA("ajustes")
                    onConsultaCambiada: function(texto) {
                        ventana.busquedaSuperior = texto
                    }
                }

                Paginas.Ficha {
                    id: fichaPagina
                    proveedor: ventana.fichaProveedor
                    referencia: ventana.fichaRef
                    onVolver: {
                        api.cancelarReproduccion()
                        ventana.seccion = ventana.seccionAnterior
                    }
                    onReproducir: function(ep) {
                        ventana.reproducirDesdeFicha(ep)
                    }
                    onAbrirOtraFicha: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                }

                Paginas.Ajustes {
                    id: ajustesPagina
                }

                Paginas.Reproductor {
                    id: reproductorPagina
                    fuentes: ventana.fuentesActuales
                    titulo: ventana.pendiente.titulo || ""
                    animeRef: ventana.pendiente.animeRef || null
                    episodeRef: ventana.pendiente.episodeRef || null
                    episodeNumber: ventana.pendiente.episodeNumber || 0
                    modo: ventana.pendiente.mode || "sub"
                    inicioS: ventana.pendiente.startAtS || 0
                    siguienteEpisodio: ventana.pendiente.siguiente || null
                    onSiguiente: function(ep) {
                        ventana.reproducirDesdeFicha(ep)
                    }
                    onVolver: {
                        ventana.fuentesActuales = []
                        ventana.salirPantallaCompleta()
                        // Mismo destino que «Volver»: la ficha de origen si se abrió
                        // desde ella; si no, la sección anterior.
                        if (ventana.fichaProveedor && ventana.fichaRef) {
                            ventana.seccion = "ficha"
                            if (ventana.servidorListo) {
                                api.cargarFicha(ventana.fichaProveedor, ventana.fichaRef)
                            }
                        } else {
                            ventana.seccion = ventana.seccionAnterior !== "reproductor"
                                ? ventana.seccionAnterior : "inicio"
                        }
                    }
                }

                Paginas.Descargas {
                    id: descargasPagina
                }

                Paginas.Historial {
                    id: historialPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                    onIrInicio: ventana.irA("inicio")
                }

                Paginas.Listas {
                    id: listasPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                    onAbrirLista: function(id, nombre) {
                        ventana.abrirLista(id, nombre)
                    }
                    onIrInicio: ventana.irA("inicio")
                }

                Paginas.ListaDetalle {
                    id: listaDetallePagina
                    listaId: ventana.listaActualId
                    listaNombre: ventana.listaActualNombre
                    onVolver: ventana.irA("listas")
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                    onIrInicio: ventana.irA("inicio")
                    onEliminada: ventana.irA("listas")
                }

                Paginas.Perfil {
                    id: perfilPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                    onIrInicio: ventana.irA("inicio")
                    onAbrirHistorial: ventana.irA("historial")
                }
            }
        }
    }

    // Aviso flotante de errores o confirmaciones.
    Rectangle {
        visible: ventana.aviso !== ""
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 22
        width: Math.min(640, parent.width - 60)
        height: avisoTexto.implicitHeight + 24
        radius: 10
        color: Tema.avisoFondo
        border.color: Tema.acento
        border.width: 1
        z: 20
        Text {
            id: avisoTexto
            anchors.centerIn: parent
            width: parent.width - 28
            text: ventana.aviso
            color: Tema.texto
            font.family: Tema.fuente
            font.pixelSize: 13
            wrapMode: Text.WordWrap
            horizontalAlignment: Text.AlignHCenter
        }
        MouseArea {
            anchors.fill: parent
            onClicked: ventana.aviso = ""
        }
    }

    // Arranque del servidor: misma composición centrada que la app WinUI.
    Rectangle {
        visible: !ventana.servidorListo || servidor.estado === "error"
        anchors.fill: parent
        color: "transparent"
        z: 30
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0.0; color: Tema.gradiente0 }
                GradientStop { position: 0.5; color: Tema.gradiente1 }
                GradientStop { position: 1.0; color: Tema.gradiente2 }
            }
        }
        ColumnLayout {
            anchors.centerIn: parent
            width: Math.min(460, parent.width - 80)
            spacing: 12
            Image {
                Layout.alignment: Qt.AlignHCenter
                width: 92
                height: 92
                source: Qt.resolvedUrl("iconos/marca.png")
                sourceSize.width: 184
                sourceSize.height: 184
                smooth: true
                fillMode: Image.PreserveAspectFit
            }
            Text {
                Layout.alignment: Qt.AlignHCenter
                text: "RoNa"
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 34
                font.bold: true
            }
            Text {
                Layout.alignment: Qt.AlignHCenter
                text: servidor.estado === "error"
                    ? Textos.t("app.noServidor") : Textos.t("app.cargandoTitulo")
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 15
                font.bold: true
                horizontalAlignment: Text.AlignHCenter
                Layout.fillWidth: true
                wrapMode: Text.WordWrap
            }
            BusyIndicator {
                running: servidor.estado === "iniciando"
                visible: servidor.estado !== "error"
                Layout.alignment: Qt.AlignHCenter
                Layout.preferredWidth: 30
                Layout.preferredHeight: 30
            }
            Text {
                Layout.fillWidth: true
                text: servidor.estado === "error" ? servidor.error : Textos.t("app.cargandoDetalle")
                color: servidor.estado === "error" ? Tema.peligro : Tema.textoMuted
                font.family: Tema.fuente
                font.pixelSize: 13
                wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter
            }
            Comp.Boton {
                visible: servidor.estado === "error"
                texto: Textos.t("app.reintentar")
                destacado: true
                Layout.alignment: Qt.AlignHCenter
                onPulsado: servidor.iniciar("")
            }
        }
    }

    Timer {
        id: avisoTimer
        interval: 5000
        onTriggered: ventana.aviso = ""
    }

    Connections {
        target: servidor
        function onListo() {
            // La API y las portadas tienen que estar configuradas antes de que
            // Inicio vea `servidorListo` y pida su única carga inicial de visita.
            api.configurar(servidor.baseUrl, servidor.cookie)
            portadas.configurar(servidor.baseUrl, servidor.cookie)
            ventana.servidorListo = true
            // Los ajustes se leen al arrancar para aplicar tema e idioma guardados
            // antes de que el usuario entre en Ajustes.
            api.cargarAjustes()

            // Recorridos de desarrollo: RONA_GUION=ficha|buscar|ajustes|descargas|
            // historial|listas|perfil|reproducir
            if (guion === "ficha" || guion === "reproducir") ventana.abrirFicha("fixture", "aurora-nocturna")
            else if (guion === "buscar") ventana.buscarDesdeTexto("aurora")
            else if (guion === "ajustes") ventana.irA("ajustes")
            else if (guion === "descargas") ventana.irA("descargas")
            else if (guion === "historial") ventana.irA("historial")
            else if (guion === "listas") ventana.irA("listas")
            else if (guion === "perfil") ventana.irA("perfil")

            if (enlaceArranque && (enlaceArranque.query
                    || (enlaceArranque.provider && enlaceArranque.ref))) {
                ventana.aplicarEnlace(enlaceArranque)
            }
        }
    }

    Connections {
        target: api
        function onFuentesListas(fuentes) {
            ventana.fuentesActuales = fuentes
            ventana.seccion = "reproductor"
        }
        function onEpisodiosListos(lista) {
            if (guion === "reproducir" && !ventana.reproIniciada && lista.length > 0 && ventana.seccion === "ficha") {
                ventana.reproIniciada = true
                fichaPagina.reproducir(lista[0])
            }
        }
        function onAjustesListos(datos) {
            ventana.temaPreferido = datos.theme || "system"
            Textos.idioma = datos.language === "en" ? "en" : "es"
            ventana.adultosActivo = datos.adultContent === true
        }
        function onDescargaCreada(id) {
            ventana.mostrarError(Textos.t("app.descargaEncolada"))
        }
        function onError(mensaje) {
            ventana.mostrarError(mensaje)
        }
    }
}
