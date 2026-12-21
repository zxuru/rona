pragma Singleton
import QtQuick

// Tokens de la lengua visual de RoNa (sala a oscuras, tinta crema, acento coral).
// Es un singleton QML para que cambiar de tema o de idioma repinte las pantallas
// sin reiniciar: las propiedades de aquí son reactivas y `aplicar()` las cambia.
QtObject {
    property string nombre: "dark"
    property string sidebarBorde: "#191920"
    property string avisoFondo: "#cc2a1512"
    property string panelSuave: "#0b0b10"
    property string bordeControl: "#33333d"
    property string bordeFuerte: "#3a3a44"
    property string presionado: "#22222c"
    property string textoSobreAcento: "#08080a"

    property color fondo: "#08080a"
    property color superficie: "#0e0e13"
    property color elevada: "#14141b"
    property color texto: "#f5f0e6"
    property color textoDim: "#a8a094"
    property color acento: "#ff5c35"
    property color acentoFuerte: "#e8451f"
    property color peligro: "#ff8a80"
    property color exito: "#63d9a0"
    property color regla: "#23232b"

    readonly property int radio: 10
    readonly property string fuente: "Noto Sans"
    readonly property string mono: "DejaVu Sans Mono"
    // Las insignias van encima de una portada o del vídeo, no sobre la superficie
    // de la ventana: se quedan oscuras con texto claro en los dos temas.
    readonly property string insigniaFondo: "#cc08080a"
    readonly property string insigniaTexto: "#f5f0e6"
    readonly property string insigniaAcento: "#ff7a5c"
    property var paleta: ["#3a1c1a", "#1c2f3a", "#2c2438", "#1f3329", "#3a2e17", "#2a2333", "#33202c"]

    function aplicar(tema) {
        if (tema === "light") {
            nombre = "light"
            fondo = "#f7f2ea"
            superficie = "#fffdf8"
            elevada = "#ece4d7"
            texto = "#1f1c18"
            textoDim = "#655d52"
            acento = "#b83a1b"
            acentoFuerte = "#9a2e14"
            peligro = "#a4261e"
            exito = "#14724b"
            regla = "#e3d9cb"
            bordeControl = "#d2c6b5"
            bordeFuerte = "#b9ab97"
            presionado = "#ddd2c2"
            sidebarBorde = "#e3d9cb"
            avisoFondo = "#f7fff9f0"
            panelSuave = "#fbf7ef"
            textoSobreAcento = "#fffaf2"
            paleta = ["#e8b4a6", "#a9c7d6", "#c9b8dd", "#b3d2bd", "#e2c992", "#d6bcd0", "#dcc0b4"]
        } else {
            nombre = "dark"
            fondo = "#08080a"
            superficie = "#0e0e13"
            elevada = "#14141b"
            texto = "#f5f0e6"
            textoDim = "#a8a094"
            acento = "#ff5c35"
            acentoFuerte = "#e8451f"
            peligro = "#ff8a80"
            exito = "#63d9a0"
            regla = "#23232b"
            bordeControl = "#33333d"
            bordeFuerte = "#3a3a44"
            presionado = "#22222c"
            sidebarBorde = "#191920"
            avisoFondo = "#cc2a1512"
            panelSuave = "#0b0b10"
            textoSobreAcento = "#08080a"
            paleta = ["#3a1c1a", "#1c2f3a", "#2c2438", "#1f3329", "#3a2e17", "#2a2333", "#33202c"]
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
}
