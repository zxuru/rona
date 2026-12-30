import QtQuick
import ".."

// Tarjeta de obra del mismo tipo que la WinUI de Windows: portada 170×244,
// título de cuatro líneas fijas y pie con año, formato y nota. Si la obra viene
// de AniList sin ficha local, al pulsarla se busca su título en los proveedores.
Item {
    id: raiz
    property var item: ({})
    property int ancho: 170
    property bool mostrarQuitar: false
    property bool mostrarRango: false
    property int rango: 0
    signal abierto(string proveedor, string referencia)
    signal descubrir()
    signal quitar()

    readonly property string titulo: (item && item.title) ? String(item.title) : ""
    readonly property var ref: (item && item.ref) ? item.ref : ({})
    readonly property string proveedor: (ref && ref.providerId) ? String(ref.providerId)
        : ((item && item.providerId) ? String(item.providerId) : "")
    readonly property string referencia: (ref && ref.value) ? String(ref.value)
        : ((item && item.value) ? String(item.value) : "")
    readonly property string rutaPortada: (item && item.cover) ? String(item.cover) : ""
    readonly property real anchoPortada: ancho
    readonly property real altoPortada: Math.round(ancho * 244 / 170)
    readonly property real altoTotal: altoPortada + 8 + 72 + 2 + 17

    readonly property string pie: {
        if (!item) return ""
        var partes = []
        if (Number(item.year) > 0) partes.push(String(item.year))
        var formato = String(item.format || "").toUpperCase()
        var clase = String(item.kind || "")
        var tipo = ""
        if (formato === "MOVIE" || clase === "movie") tipo = Textos.t("tipo.pelicula")
        else if (formato === "TV" || formato === "TV_SHORT" || clase === "tv") tipo = Textos.t("tipo.serie")
        else if (formato === "OVA") tipo = "OVA"
        else if (formato === "ONA") tipo = "ONA"
        else if (formato === "SPECIAL") tipo = Textos.t("tipo.especial")
        if (tipo.length > 0) partes.push(tipo)
        if (Number(item.score) > 0) partes.push((Number(item.score) / 10).toFixed(1) + " ★")
        return partes.join("  ·  ")
    }

    readonly property string idPortada: {
        if (proveedor.length > 0 && referencia.length > 0) {
            return portadas.idPara(proveedor, referencia)
        }
        if (rutaPortada.startsWith("/api/anilist/image/")
                && typeof portadas.idParaRuta === "function") {
            return portadas.idParaRuta(rutaPortada)
        }
        return ""
    }
    property string portadaSolicitada: ""

    function solicitarPortada() {
        if (idPortada.length === 0 || portadaSolicitada === idPortada) return
        portadaSolicitada = idPortada
        if (proveedor.length > 0 && referencia.length > 0) {
            portadas.solicitar(proveedor, referencia)
        } else if (rutaPortada.length > 0 && typeof portadas.solicitarRuta === "function") {
            portadas.solicitarRuta(rutaPortada)
        }
    }

    onIdPortadaChanged: solicitarPortada()
    Component.onCompleted: solicitarPortada()

    width: ancho
    height: altoTotal

    Rectangle {
        id: marco
        width: parent.width
        height: raiz.altoPortada
        radius: 14
        color: raton.containsMouse ? Tema.elevada : Tema.superficie
        border.color: raton.containsMouse ? Tema.bordeHover : Tema.regla
        border.width: 1
        clip: true

        Rectangle {
            anchors.fill: parent
            radius: parent.radius
            gradient: Gradient {
                GradientStop { position: 0.0; color: Qt.lighter(Tema.colorPara(raiz.titulo), 1.25) }
                GradientStop { position: 1.0; color: Qt.darker(Tema.colorPara(raiz.titulo), 1.55) }
            }
        }

        Text {
            anchors.centerIn: parent
            visible: imagenPortada.status !== Image.Ready
            text: Tema.iniciales(raiz.titulo)
            color: Tema.texto
            opacity: 0.55
            font.family: Tema.fuente
            font.pixelSize: 26
            font.bold: true
        }

        Image {
            id: imagenPortada
            anchors.fill: parent
            visible: status === Image.Ready
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: false
            sourceSize.width: Math.max(1, Math.round(marco.width * 2))
            sourceSize.height: Math.max(1, Math.round(marco.height * 2))
            source: raiz.idPortada.length > 0 && portadas.revision >= 0
                && portadas.cargada(raiz.idPortada)
                ? "image://portada/" + raiz.idPortada : ""
        }

        Rectangle {
            visible: raiz.mostrarRango && raiz.rango > 0
            anchors.left: parent.left
            anchors.top: parent.top
            anchors.margins: 7
            width: rangoTexto.implicitWidth + 16
            height: 25
            radius: 8
            color: Qt.rgba(0.043, 0.031, 0.059, 0.9)
            border.color: Qt.rgba(0.24, 0.17, 0.28, 0.45)
            border.width: 1
            Text {
                id: rangoTexto
                anchors.centerIn: parent
                text: "#" + raiz.rango
                color: Tema.acentoClaro
                font.family: Tema.fuente
                font.pixelSize: 12
                font.bold: true
            }
        }

        Rectangle {
            visible: raiz.pie.indexOf("★") !== -1
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.margins: 7
            width: notaTexto.implicitWidth + 14
            height: 23
            radius: 7
            color: Qt.rgba(0.043, 0.031, 0.059, 0.86)
            Text {
                id: notaTexto
                anchors.centerIn: parent
                text: {
                    var i = raiz.pie.indexOf("★")
                    if (i < 0) return ""
                    var partes = raiz.pie.slice(0, i).trim().split("  ·  ")
                    return partes[partes.length - 1] + " ★"
                }
                color: Tema.texto
                font.family: Tema.fuente
                font.pixelSize: 11
                font.bold: true
            }
        }

        MouseArea {
            id: raton
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: {
                if (raiz.proveedor.length > 0 && raiz.referencia.length > 0) {
                    raiz.abierto(raiz.proveedor, raiz.referencia)
                } else {
                    raiz.descubrir()
                }
            }
        }
    }

    Rectangle {
        visible: raiz.mostrarQuitar
        opacity: visible && (raton.containsMouse || botonQuitar.containsMouse) ? 1 : 0
        anchors.top: parent.top
        anchors.topMargin: 8
        anchors.right: parent.right
        anchors.rightMargin: 8
        width: 30
        height: 30
        radius: 15
        color: botonQuitar.containsMouse ? Tema.acento : Qt.rgba(0.043, 0.031, 0.059, 0.88)
        z: 4
        Text {
            anchors.centerIn: parent
            text: "×"
            color: Tema.texto
            font.family: Tema.fuente
            font.pixelSize: 18
            font.bold: true
        }
        MouseArea {
            id: botonQuitar
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: raiz.quitar()
        }
    }

    Text {
        anchors.top: marco.bottom
        anchors.topMargin: 8
        width: parent.width
        height: 72
        text: raiz.titulo
        color: Tema.texto
        font.family: Tema.fuente
        font.pixelSize: 13
        font.bold: true
        wrapMode: Text.WordWrap
        maximumLineCount: 4
        elide: Text.ElideRight
        lineHeight: 1.3
    }

    Text {
        anchors.top: marco.bottom
        anchors.topMargin: 82
        width: parent.width
        text: raiz.pie
        color: Tema.textoMuted
        font.family: Tema.fuente
        font.pixelSize: 11
        elide: Text.ElideRight
        maximumLineCount: 1
    }
}
