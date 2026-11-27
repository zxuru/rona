package io.github.zxuru.rona

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * La actividad de Android y el único puente con el WebView.
 *
 * La app dibuja de borde a borde —lo exige Android 15 para target 35 o mayor— y
 * el WebView no rellena `env(safe-area-inset-*)`: sin ayuda, la cabecera se metía
 * debajo de la barra de notificaciones y la barra inferior, debajo del gesto del
 * sistema. Aquí se aparta la ventana con el recorte real y se pinta el hueco con
 * el fondo del tema. El tema viaja en el otro sentido para que los iconos del
 * sistema contrasten con la franja clara u oscura.
 *
 * No hay lógica de producto: sólo medidas de la ventana y el color de los iconos.
 */
class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(BarrasDelSistema(webView), "RoNaBarras")

    /*
     * El color de la franja que dejan las barras del sistema. Es el mismo
     * `--color-bg` de las hojas y el de `theme-boot.js`: si el WebView no lo
     * pinta, el hueco se queda con el fondo morado del tema de Material.
     */
    val claroInicial =
      (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) !=
        Configuration.UI_MODE_NIGHT_YES
    webView.setBackgroundColor(fondo(claroInicial))
    aplicarIconos(claroInicial)

    /*
     * El recorte se aplica como relleno del WebView, no como variable CSS.
     *
     * El WebView no rellena `env(safe-area-inset-*)` en Android y su versión no
     * siempre trae el script de arranque de `androidx.webkit`; el relleno sí
     * funciona en cualquier teléfono con API 26. El CSS queda como estaba para el
     * navegador y para iOS, donde `env()` sí trae la medida.
     */
    ViewCompat.setOnApplyWindowInsetsListener(webView) { vista, insets ->
      val barras = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      vista.setPadding(barras.left, barras.top, barras.right, barras.bottom)
      insets
    }

    ViewCompat.requestApplyInsets(webView)

    /*
     * El tema se observa desde el documento, no desde Kotlin: la preferencia vive
     * en `localStorage` y puede ser distinta del tema del sistema. `theme-boot.js`
     * la escribe en `data-theme` antes del primer pintado; aquí sólo se avisa al
     * sistema cuando cambia. Sin la función de `androidx.webkit` no se pierde
     * nada esencial: los iconos se quedan con el tema del sistema.
     */
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      WebViewCompat.addDocumentStartJavaScript(
        webView,
        OBSERVADOR_DE_TEMA,
        setOf("*"),
      )
    }
  }

  /** El tono de la franja: los mismos dos colores que `tokens.css`. */
  private fun fondo(claro: Boolean): Int =
    if (claro) Color.rgb(0xF2, 0xED, 0xE3) else Color.rgb(0x08, 0x08, 0x0A)

  /** Iconos oscuros sobre fondo claro y claros sobre fondo oscuro. */
  private fun aplicarIconos(claro: Boolean) {
    val controlador = WindowCompat.getInsetsController(window, window.decorView)
    controlador.isAppearanceLightStatusBars = claro
    controlador.isAppearanceLightNavigationBars = claro
  }

  /** El puente que usa el script del tema; no expone nada más. */
  private inner class BarrasDelSistema(private val webView: WebView) {
    @JavascriptInterface
    fun tema(claro: Boolean) {
      runOnUiThread {
        webView.setBackgroundColor(fondo(claro))
        aplicarIconos(claro)
      }
    }
  }

  private companion object {
    /**
     * Avisa al puente cada vez que cambia el tema resuelto.
     *
     * Se ejecuta en cada documento porque un `evaluateJavascript` suelto se pierde
     * al recargar la SPA; el observador de `data-theme` cubre además el cambio que
     * hace Ajustes sin recargar.
     */
    val OBSERVADOR_DE_TEMA = """
      (() => {
        const avisar = () => {
          const claro = document.documentElement?.getAttribute('data-theme') === 'light'
          window.RoNaBarras?.tema(claro)
        }
        const raiz = document.documentElement
        if (raiz !== null) {
          new MutationObserver(avisar).observe(raiz, {
            attributes: true,
            attributeFilter: ['data-theme'],
          })
        }
        document.addEventListener('DOMContentLoaded', avisar)
        avisar()
      })()
    """.trimIndent()
  }
}
