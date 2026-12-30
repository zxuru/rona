pragma Singleton
import QtQuick

// Tokens de la lengua visual de RoNa, alineados con el cliente WinUI de Windows:
// tinta ciruela, crema y el naranja del anillo del icono. El tema claro mantiene
// los mismos nombres para que las pantallas no dupliquen colores.
QtObject {
    property string nombre: "dark"
    property string sidebarBorde: "#1E1628"
    property string sidebarFondo: "#0F0A16"
    property string tarjetaLateralFondo: "#15101D"
    property string avisoFondo: "#f21a111b"
    property string panelSuave: "#120D19"
    property string bordeControl: "#2C2236"
    property string bordeFuerte: "#3B2D48"
    property string presionado: "#2E223B"
    property string hover: "#261C31"
    property string textoSobreAcento: "#200E07"
    property string fondoSuave: "#120D19"
    property string acentoSuave: "#2B1A1D"
    property string crema: "#F6D9C6"
    property string gradiente0: "#171020"
    property string gradiente1: "#0D0912"
    property string gradiente2: "#0B080F"
    property string sombraInferior: "#cc0B080F"

    property color fondo: "#0B080F"
    property color superficie: "#17111F"
    property color elevada: "#201827"
    property color texto: "#FDF3E7"
    property color textoDim: "#B5A7BD"
    property color textoMuted: "#81748C"
    property color acento: "#FF6A3D"
    property color acentoClaro: "#FF8A4A"
    property color acentoFuerte: "#F4552A"
    property color peligro: "#FF7A7A"
    property color exito: "#5ED39B"
    property color regla: "#2C2236"
    property color bordeHover: "#5A4468"
    property color superficiePulsada: "#2E223B"

    readonly property int radio: 14
    readonly property int radioControl: 10
    readonly property string fuente: "Noto Sans"
    readonly property string mono: "DejaVu Sans Mono"
    // Las insignias van encima de una portada o del vídeo, no sobre la superficie
    // de la ventana: se quedan oscuras con texto claro en los dos temas.
    readonly property string insigniaFondo: "#cc0B080F"
    readonly property string insigniaTexto: "#FDF3E7"
    readonly property string insigniaAcento: "#FF8A4A"
    property var paleta: ["#3d2350", "#243457", "#4a2740", "#23443d", "#493522", "#322b5c", "#3b243f"]

    function aplicar(tema) {
        if (tema === "light") {
            nombre = "light"
            fondo = "#F7F2EA"
            fondoSuave = "#F1E8DC"
            superficie = "#FFFDF8"
            elevada = "#F0E5D7"
            texto = "#1F1927"
            textoDim = "#5F5269"
            textoMuted = "#81748C"
            acento = "#C94620"
            acentoClaro = "#A93718"
            acentoFuerte = "#A43215"
            acentoSuave = "#F7E2D8"
            peligro = "#A4261E"
            exito = "#14724B"
            regla = "#E3D6C7"
            bordeControl = "#E3D6C7"
            bordeFuerte = "#CDBDAE"
            bordeHover = "#B99BB0"
            presionado = "#E4D5C4"
            hover = "#F4EADF"
            superficiePulsada = "#EADBCB"
            sidebarBorde = "#E3D6C7"
            sidebarFondo = "#F2EADF"
            tarjetaLateralFondo = "#F7E8E0"
            avisoFondo = "#f7fff9f0"
            panelSuave = "#FBF7EF"
            textoSobreAcento = "#FFFAF2"
            crema = "#8C3B20"
            gradiente0 = "#FBF4EA"
            gradiente1 = "#F7F2EA"
            gradiente2 = "#F4EDE4"
            sombraInferior = "#ccF7F2EA"
            paleta = ["#D9B8D9", "#B7CAE3", "#E6BCCB", "#B9D7CD", "#E6CDA6", "#C8BEE6", "#DDBBD6"]
        } else {
            nombre = "dark"
            fondo = "#0B080F"
            fondoSuave = "#120D19"
            superficie = "#17111F"
            elevada = "#201827"
            texto = "#FDF3E7"
            textoDim = "#B5A7BD"
            textoMuted = "#81748C"
            acento = "#FF6A3D"
            acentoClaro = "#FF8A4A"
            acentoFuerte = "#F4552A"
            acentoSuave = "#2B1A1D"
            peligro = "#FF7A7A"
            exito = "#5ED39B"
            regla = "#2C2236"
            bordeControl = "#2C2236"
            bordeFuerte = "#3B2D48"
            bordeHover = "#5A4468"
            presionado = "#2E223B"
            hover = "#261C31"
            superficiePulsada = "#2E223B"
            sidebarBorde = "#1E1628"
            sidebarFondo = "#0F0A16"
            tarjetaLateralFondo = "#15101D"
            avisoFondo = "#f21a111b"
            panelSuave = "#120D19"
            textoSobreAcento = "#200E07"
            crema = "#F6D9C6"
            gradiente0 = "#171020"
            gradiente1 = "#0D0912"
            gradiente2 = "#0B080F"
            sombraInferior = "#cc0B080F"
            paleta = ["#3d2350", "#243457", "#4a2740", "#23443d", "#493522", "#322b5c", "#3b243f"]
        }
    }

    function colorPara(titulo) {
        var t = String(titulo || "?")
        var suma = 0
        for (var i = 0; i < t.length; i++) suma = (suma * 31 + t.charCodeAt(i)) % 100003
        return paleta[suma % paleta.length]
    }

    function iniciales(titulo) {
        var t = String(titulo || "?").trim()
        if (t === "") return "?"
        var partes = t.split(/\s+/)
        if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
        return (partes[0].charAt(0) + partes[1].charAt(0)).toUpperCase()
    }

    function duracion(segundos) {
        var total = Math.max(0, Math.floor(Number(segundos) || 0))
        var h = Math.floor(total / 3600)
        var m = Math.floor((total % 3600) / 60)
        var s = total % 60
        function dos(n) { return (n < 10 ? "0" : "") + n }
        return h > 0 ? h + ":" + dos(m) + ":" + dos(s) : dos(m) + ":" + dos(s)
    }

    // Tamaño en bytes legible: 0 B, 1.4 MB, 12.0 GB.
    function bytes(cantidad) {
        var n = Math.max(0, Number(cantidad) || 0)
        if (n < 1024) return Math.round(n) + " B"
        var unidades = ["KB", "MB", "GB", "TB"]
        var valor = n
        var i = -1
        do {
            valor = valor / 1024
            i++
        } while (valor >= 1024 && i < unidades.length - 1)
        return valor.toFixed(1) + " " + unidades[i]
    }

    // Fecha corta y legible para el historial: «Hoy, 14:05» o «22/12/2026».
    function fecha(iso) {
        var fecha = new Date(String(iso || ""))
        if (isNaN(fecha.getTime())) return ""
        var ahora = new Date()
        function dos(n) { return (n < 10 ? "0" : "") + n }
        var hora = dos(fecha.getHours()) + ":" + dos(fecha.getMinutes())
        if (fecha.toDateString() === ahora.toDateString()) {
            return Textos.idioma === "en" ? ("Today, " + hora) : ("Hoy, " + hora)
        }
        return dos(fecha.getDate()) + "/" + dos(fecha.getMonth() + 1) + "/" + fecha.getFullYear()
    }
}
