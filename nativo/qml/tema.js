.pragma library

// Tokens de la lengua visual de RoNa (sala a oscuras, tinta crema, acento coral).
var fondo = "#08080a"
var superficie = "#0e0e13"
var elevada = "#14141b"
var texto = "#f5f0e6"
var textoDim = "#a8a094"
var acento = "#ff5c35"
var acentoFuerte = "#e8451f"
var peligro = "#ff8a80"
var exito = "#63d9a0"
var regla = "#23232b"
var radio = 10
var fuente = "Noto Sans"
var mono = "DejaVu Sans Mono"

var paleta = ["#3a1c1a", "#1c2f3a", "#2c2438", "#1f3329", "#3a2e17", "#2a2333", "#33202c"]

function colorPara(titulo) {
    var texto = String(titulo || "?")
    var suma = 0
    for (var i = 0; i < texto.length; i++) suma = (suma * 31 + texto.charCodeAt(i)) % 100003
    return paleta[suma % paleta.length]
}

function iniciales(titulo) {
    var texto = String(titulo || "?").trim()
    if (texto === "") return "?"
    var partes = texto.split(/\s+/)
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
