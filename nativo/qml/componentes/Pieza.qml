import QtQuick
import ".."

Item {
    id: raiz
    property var item: ({})
    property int ancho: 158
    property bool mostrarQuitar: false
    signal abierto(string proveedor, string referencia)
    signal quitar()

    readonly property string titulo: (item && item.title) ? String(item.title) : ""
    readonly property var ref: (item && item.ref) ? item.ref : ({})
    readonly property string proveedor: (ref && ref.providerId) ? String(ref.providerId) : ((item && item.providerId) ? String(item.providerId) : "")
    readonly property string referencia: (ref && ref.value) ? String(ref.value) : ""
    readonly property int anyo: (item && item.year !== undefined) ? Number(item.year) : 0
    readonly property int episodio: (item && item.episodeNumber !== undefined) ? Number(item.episodeNumber) : 0
    readonly property bool esContinuar: !!item && (item.episodeRef !== undefined || item.ratio !== undefined)
    readonly property real progreso: {
        if (!item) return 0
        if (item.ratio !== undefined) return Math.max(0, Math.min(1, Number(item.ratio) || 0))
        if (Number(item.durationS) > 0) {
            return Math.max(0, Math.min(1, (Number(item.positionS) || 0) / Number(item.durationS)))
        }
        return 0
    }
    readonly property int minutosRestantes: {
        if (!item || Number(item.durationS) <= 0) return 0
        var restante = Math.max(0, Number(item.durationS) - (Number(item.positionS) || 0))
        return restante > 0 ? Math.max(1, Math.ceil(restante / 60)) : 0
    }
    readonly property string idPortada: proveedor.length > 0 && referencia.length > 0
        ? portadas.idPara(proveedor, referencia) : ""
    property string portadaSolicitada: ""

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

    readonly property string metaLinea: {
        if (esContinuar) {
            var resto = minutosRestantes > 0
                ? Textos.t("inicio.minRestantes", { min: minutosRestantes }) : ""
            if (episodio > 0) return resto.length > 0 ? "Ep. " + episodio + " · " + resto : "Ep. " + episodio
            return resto
        }
        var partes = []
        if (anyo > 0) partes.push(String(anyo))
        var tipo = tipoDe(item)
        if (tipo.length > 0) partes.push(tipo)
        if (item && Number(item.episodeCount) > 0) {
            partes.push(Textos.t("inicio.episodios", { n: Number(item.episodeCount) }))
        }
        return partes.join(" · ")
    }

    function solicitarPortada() {
        if (idPortada.length === 0 || portadaSolicitada === idPortada) return
        portadaSolicitada = idPortada
        portadas.solicitar(proveedor, referencia)
    }

    onIdPortadaChanged: solicitarPortada()
    Component.onCompleted: solicitarPortada()

    width: ancho
    height: 252

    Rectangle {
        id: portada
        width: parent.width
        height: 204
        radius: Tema.radio
        color: Tema.colorPara(raiz.titulo)
        border.color: raton.containsMouse ? Tema.acento : Tema.regla
        border.width: 1
        clip: true

        Rectangle {
            anchors.fill: parent
            radius: parent.radius
            gradient: Gradient {
                GradientStop { position: 0.0; color: Qt.lighter(portada.color, 1.45) }
                GradientStop { position: 1.0; color: Qt.darker(portada.color, 1.5) }
            }
        }

        Text {
            anchors.centerIn: parent
            text: Tema.iniciales(raiz.titulo)
            color: Tema.texto
            opacity: 0.92
            font.family: Tema.fuente
            font.pixelSize: 46
            font.bold: true
        }

        Image {
            id: imagenPortada
            anchors.fill: parent
            visible: status === Image.Ready
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            sourceSize.width: Math.max(1, Math.round(portada.width * 2))
            sourceSize.height: Math.max(1, Math.round(portada.height * 2))
            // `revision` sólo sirve como aviso para reevaluar `cargada`: la URL
            // no lleva la revisión global, así que otra portada que llegue no
            // recarga ni parpadea las tarjetas ya pintadas.
            source: raiz.idPortada.length > 0 && portadas.revision >= 0
                && portadas.cargada(raiz.idPortada)
                ? "image://portada/" + raiz.idPortada
                : ""
        }

        Rectangle {
            visible: raiz.anyo > 0
            anchors.left: parent.left
            anchors.top: parent.top
            anchors.margins: 10
            width: textoAno.implicitWidth + 14
            height: 22
            radius: 3
            color: Tema.insigniaFondo
            Text {
                id: textoAno
                anchors.centerIn: parent
                text: raiz.anyo > 0 ? String(raiz.anyo) : ""
                color: Tema.insigniaTexto
                font.family: Tema.mono
                font.pixelSize: 11
            }
        }

        Rectangle {
            visible: raiz.episodio > 0 && !raiz.esContinuar
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            anchors.margins: 10
            width: textoEpisodio.implicitWidth + 14
            height: 22
            radius: 3
            color: Tema.insigniaFondo
            Text {
                id: textoEpisodio
                anchors.centerIn: parent
                text: raiz.episodio > 0 ? ("E" + raiz.episodio) : ""
                color: Tema.insigniaAcento
                font.family: Tema.mono
                font.pixelSize: 11
                font.bold: true
            }
        }

        // Barra de progreso de 4 px en la base de la portada: sale del ratio real
        // que guarda «continuar viendo».
        Rectangle {
            visible: raiz.esContinuar && raiz.progreso > 0
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            height: 4
            color: Tema.insigniaFondo

            Rectangle {
                anchors.left: parent.left
                anchors.top: parent.top
                anchors.bottom: parent.bottom
                width: parent.width * raiz.progreso
                color: Tema.acento
            }
        }

        MouseArea {
            id: raton
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: raiz.abierto(raiz.proveedor, raiz.referencia)
        }
    }

    // Quitar del historial: icono sobre la portada, visible al pasar el ratón o
    // al enfocarlo con teclado. No cambia el alto ni el ancho de la tarjeta.
    Boton {
        id: botonQuitar
        objectName: "botonQuitarHistorial"
        variante: "icono"
        icono: "basura"
        texto: Textos.t("inicio.quitarHistorial")
        visible: raiz.mostrarQuitar
        opacity: visible && (raton.containsMouse || botonQuitar.hovered
            || botonQuitar.activeFocus) ? 1 : 0
        anchors.top: parent.top
        anchors.topMargin: 8
        anchors.right: parent.right
        anchors.rightMargin: 8
        z: 4
        onPulsado: raiz.quitar()
    }

    Text {
        anchors.top: portada.bottom
        anchors.topMargin: 9
        width: parent.width
        text: raiz.titulo
        color: Tema.texto
        font.family: Tema.fuente
        font.pixelSize: 13
        font.bold: true
        elide: Text.ElideRight
        maximumLineCount: 1
    }

    Text {
        anchors.top: portada.bottom
        anchors.topMargin: 27
        width: parent.width
        visible: raiz.metaLinea.length > 0
        text: raiz.metaLinea
        color: Tema.textoDim
        font.family: raiz.esContinuar ? Tema.fuente : Tema.mono
        font.pixelSize: raiz.esContinuar ? 11 : 10
        elide: Text.ElideRight
        maximumLineCount: 1
    }
}
