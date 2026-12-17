import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import "componentes" as Comp
import "paginas" as Paginas

ApplicationWindow {
    id: ventana
    width: 1260
    height: 820
    minimumWidth: 940
    minimumHeight: 620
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

    readonly property string temaResuelto: resolverTema(temaPreferido)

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
        if (seccion !== "ficha" && seccion !== "reproductor") {
            seccionAnterior = seccion
        }
        // Salir del reproductor por el menú también cierra su sesión: al
        // ocultarse la pantalla, Reproductor detiene el MediaPlayer y guarda.
        if (seccion === "reproductor") fuentesActuales = []
        seccion = nombre
    }

    function abrirFicha(proveedor, referencia) {
        if (!proveedor || !referencia) return
        api.cancelarReproduccion()
        if (seccion !== "ficha" && seccion !== "reproductor") {
            seccionAnterior = seccion
        }
        if (seccion === "reproductor") fuentesActuales = []
        fichaProveedor = proveedor
        fichaRef = referencia
        seccion = "ficha"
        api.cargarFicha(proveedor, referencia)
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
            if (seccion === "reproductor") {
                fuentesActuales = []
                seccionAnterior = "inicio"
            }
            seccion = "buscar"
            buscarPagina.buscarDesdeEnlace(consulta)
            return
        }
        if (enlace.provider && enlace.ref) {
            abrirFicha(String(enlace.provider), String(enlace.ref))
        }
    }

    onVisibleChanged: {
        if (!visible) api.cancelarReproduccion()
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

    Row {
        anchors.fill: parent

        Rectangle {
            width: 208
            height: parent.height
            color: Tema.superficie
            border.color: Tema.sidebarBorde
            border.width: 1

            Column {
                anchors.top: parent.top
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.margins: 18
                spacing: 8

                Text {
                    text: "RoNa"
                    color: Tema.texto
                    font.family: Tema.fuente
                    font.pixelSize: 30
                    font.bold: true
                }
                Text {
                    text: Textos.t("app.clienteNativo")
                    color: Tema.acento
                    font.family: Tema.mono
                    font.pixelSize: 10
                    bottomPadding: 18
                }

                Repeater {
                    model: [
                        { clave: "inicio", etiqueta: Textos.t("nav.inicio") },
                        { clave: "buscar", etiqueta: Textos.t("nav.buscar") },
                        { clave: "descargas", etiqueta: Textos.t("nav.descargas") },
                        { clave: "ajustes", etiqueta: Textos.t("nav.ajustes") }
                    ]
                    delegate: Rectangle {
                        width: parent.width
                        height: 42
                        radius: 6
                        color: ventana.seccion === modelData.clave ? Tema.elevada : "transparent"
                        border.color: ventana.seccion === modelData.clave ? Tema.acento : "transparent"
                        border.width: 1

                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            anchors.left: parent.left
                            anchors.leftMargin: 12
                            text: modelData.etiqueta
                            color: ventana.seccion === modelData.clave ? Tema.texto : Tema.textoDim
                            font.family: Tema.fuente
                            font.pixelSize: 14
                            font.bold: ventana.seccion === modelData.clave
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: ventana.irA(modelData.clave)
                        }
                    }
                }
            }

            Text {
                anchors.bottom: parent.bottom
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.margins: 18
                text: "v" + versionAplicacion + "  ·  Qt 6"
                color: Tema.textoDim
                font.family: Tema.mono
                font.pixelSize: 10
            }
        }

        Item {
            width: parent.width - 208
            height: parent.height

            StackLayout {
                id: pila
                anchors.fill: parent
                currentIndex: ventana.seccion === "inicio" ? 0
                    : ventana.seccion === "buscar" ? 1
                    : ventana.seccion === "ficha" ? 2
                    : ventana.seccion === "ajustes" ? 3
                    : ventana.seccion === "reproductor" ? 4
                    : 5

                Paginas.Inicio {
                    id: inicioPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
                    }
                }

                Paginas.Buscar {
                    id: buscarPagina
                    onAbierto: function(proveedor, referencia) {
                        ventana.abrirFicha(proveedor, referencia)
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
                        ventana.pendiente = {
                            titulo: (ep.title || ("Episodio " + ep.number)) + (ventana.ficha && ventana.ficha.title ? " · " + ventana.ficha.title : ""),
                            animeRef: ep.animeRef,
                            episodeRef: ep.ref,
                            episodeNumber: ep.number,
                            mode: ep.mode,
                            startAtS: 0
                        }
                        ventana.fuentesActuales = []
                        api.reproducirEpisodio(ep.ref.providerId, ep.ref.value, ep.mode)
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
                    onVolver: {
                        ventana.fuentesActuales = []
                        ventana.seccion = "ficha"
                        if (ventana.fichaProveedor && ventana.fichaRef) {
                            api.cargarFicha(ventana.fichaProveedor, ventana.fichaRef)
                        }
                    }
                }

                Paginas.Descargas {
                    id: descargasPagina
                }
            }

            Rectangle {
                visible: !ventana.servidorListo || servidor.estado === "error"
                anchors.fill: parent
                color: Tema.fondo
                z: 10

                ColumnLayout {
                    anchors.centerIn: parent
                    width: Math.min(540, parent.width - 80)
                    spacing: 14

                    BusyIndicator {
                        running: servidor.estado === "iniciando"
                        visible: servidor.estado !== "error"
                        Layout.alignment: Qt.AlignHCenter
                    }

                    Text {
                        text: servidor.estado === "error" ? Textos.t("app.noServidor") : Textos.t("app.abriendo")
                        color: Tema.texto
                        font.family: Tema.fuente
                        font.pixelSize: 22
                        font.bold: true
                        Layout.alignment: Qt.AlignHCenter
                    }

                    Text {
                        visible: servidor.estado === "error"
                        text: servidor.error
                        color: Tema.peligro
                        font.family: Tema.fuente
                        font.pixelSize: 14
                        wrapMode: Text.WordWrap
                        horizontalAlignment: Text.AlignHCenter
                        Layout.fillWidth: true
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

            Rectangle {
                visible: ventana.aviso !== ""
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 22
                width: Math.min(640, parent.width - 60)
                height: avisoTexto.implicitHeight + 24
                radius: 8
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

            // Recorridos de desarrollo: RONA_GUION=ficha|buscar|ajustes|descargas|reproducir
            if (guion === "ficha" || guion === "reproducir") ventana.abrirFicha("fixture", "aurora-nocturna")
            else if (guion === "buscar") ventana.irA("buscar")
            else if (guion === "ajustes") ventana.irA("ajustes")
            else if (guion === "descargas") ventana.irA("descargas")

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
        }
        function onDescargaCreada(id) {
            ventana.mostrarError(Textos.t("app.descargaEncolada"))
        }
        function onError(mensaje) {
            ventana.mostrarError(mensaje)
        }
    }
}
