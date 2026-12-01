package io.github.zxuru.rona

import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.Rational
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import java.io.File
import java.net.URL
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * La actividad de Android y el único puente con el WebView.
 *
 * La app dibuja de borde a borde —lo exige Android 15 para target 35 o mayor— y
 * el WebView no rellena `env(safe-area-inset-*)`: sin ayuda, la cabecera se metía
 * debajo de la barra de notificaciones y la barra inferior, debajo del gesto del
 * sistema. Aquí se leen los recortes de verdad y se escriben como `--inset-*`,
 * que es lo que suman las hojas. El tema viaja en el otro sentido para que los
 * iconos del sistema contrasten con la cabecera clara u oscura.
 *
 * No hay lógica de producto: sólo medidas de la ventana y el color de los iconos.
 */
class MainActivity : TauriActivity() {
  /** El último recorte, en píxeles físicos: `arriba, abajo, izquierda, derecha`. */
  private var ultimoRecorte = intArrayOf(0, 0, 0, 0)

  /** El WebView, para avisar del cambio de modo cuando entra o sale del PiP. */
  private var webView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  /**
   * El sistema entró o salió del PiP: se avisa a la página.
   *
   * El botón del reproductor no puede saberlo por su cuenta —el PiP de Android no
   * es el `requestPictureInPicture` del navegador—, y el estado del mando tiene
   * que decir la verdad. El evento lo escucha `usePictureInPicture`.
   */
  override fun onPictureInPictureModeChanged(
    isInPictureInPictureMode: Boolean,
    newConfig: Configuration,
  ) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)

    val vista = webView ?: return

    // El WebView se pausa con la actividad al entrar en PiP; sin reanudarlo, el
    // vídeo se queda congelado aunque el sistema siga pintando la ventana.
    if (isInPictureInPictureMode) vista.onResume()

    vista.evaluateJavascript(
      """
      (() => {
        window.dispatchEvent(new CustomEvent('rona:pip', { detail: { activo: $isInPictureInPictureMode } }))
        if ($isInPictureInPictureMode && document.documentElement.dataset.pipEstaba === '1') {
          document.querySelector('video')?.play?.().catch(() => {})
        }
      })()
      """.trimIndent(),
      null,
    )
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(BarrasDelSistema(webView), "RoNaBarras")
    webView.addJavascriptInterface(PipDelSistema(), "RoNaPip")
    webView.addJavascriptInterface(InstaladorDeActualizacion(), "RoNaInstalador")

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
     * El recorte se escribe como variable CSS, no como relleno del WebView.
     *
     * `setPadding` no aparta el contenido del WebView: la barra inferior, que es
     * `position: fixed`, seguía pegada al borde y el tirador del sistema le
     * tapaba las etiquetas. Las hojas ya suman `--inset-*`, así que la medida
     * entra por ahí. `systemBars()` trae la barra de estado y la de navegación;
     * con navegación por gestos la segunda vale cero y el tirador vive en
     * `systemGestures()`, por eso el fondo toma el mayor de los dos. Los gestos
     * laterales no se suman: son el borde de atrás y no deben encoger la página.
     */
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
      val barras = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      val gestos = insets.getInsets(WindowInsetsCompat.Type.systemGestures())
      guardarRecorte(
        webView,
        barras.top,
        maxOf(barras.bottom, gestos.bottom),
        barras.left,
        barras.right,
      )
      insets
    }

    ViewCompat.requestApplyInsets(webView)

    /*
     * El recorte se aplica en cada documento desde el arranque, no desde el aviso
     * de insets: ese aviso llega cuando la página ya empezó a cargar, así que el
     * script de arranque se registraba tarde y una recarga se quedaba sin las
     * medidas. El puente devuelve el último recorte guardado y el script lo
     * escribe en cuanto hay `documentElement`.
     */
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      WebViewCompat.addDocumentStartJavaScript(webView, APLICAR_RECORTE, setOf("*"))
    }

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

    /*
     * El reproductor en modo extendido ocupa toda la ventana, y ahí la barra de
     * estado y la de gestos sólo estorban. Se observa `data-extendido` del
     * `.player` y se piden o devuelven las barras al sistema. Al ser un script de
     * arranque, sobrevive a las recargas de la SPA.
     */
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      WebViewCompat.addDocumentStartJavaScript(
        webView,
        OBSERVADOR_DE_EXTENDIDO,
        setOf("*"),
      )
    }
  }

  /**
   * Oculta o devuelve las barras del sistema.
   *
   * En modo inmersivo la barra de estado y la de navegación se esconden; el
   * primer gesto desde el borde las muestra un momento y se vuelven a ir, que es
   * el comportamiento de `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`.
   */
  private fun aplicarInmersivo(activo: Boolean) {
    runOnUiThread {
      val controlador = WindowCompat.getInsetsController(window, window.decorView)
      if (activo) {
        controlador.systemBarsBehavior =
          WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controlador.hide(WindowInsetsCompat.Type.systemBars())
      } else {
        controlador.show(WindowInsetsCompat.Type.systemBars())
      }
    }
  }

  /**
   * Guarda el recorte y lo aplica al documento que ya está cargado.
   *
   * El valor se guarda para que el script de arranque lo encuentre al recargar o
   * al abrir un documento nuevo; la escritura inmediata cubre el caso de que el
   * aviso del sistema llegue con la página ya montada (rotación, barra de estado
   * que cambia de alto). Si los números no cambian, no se toca el DOM.
   */
  private fun guardarRecorte(
    webView: WebView,
    arriba: Int,
    abajo: Int,
    izquierda: Int,
    derecha: Int,
  ) {
    if (ultimoRecorte.contentEquals(intArrayOf(arriba, abajo, izquierda, derecha))) return
    ultimoRecorte = intArrayOf(arriba, abajo, izquierda, derecha)

    webView.evaluateJavascript(APLICAR_RECORTE, null)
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

  /**
   * El puente del PiP de actividad.
   *
   * No entra si el sistema no lo ofrece o si la versión es anterior a Android 8:
   * el mando del reproductor sólo se pinta cuando `disponible()` dice la verdad.
   * El modo lo pide la actividad, no el `<video>`: el PiP web no existe en el
   * WebView de Android.
   */
  private inner class PipDelSistema {
    @JavascriptInterface
    fun disponible(): Boolean =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

    @JavascriptInterface
    fun entrar() {
      if (!disponible()) return

      runOnUiThread {
        try {
          val parametros = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(16, 9))
            .build()
          enterPictureInPictureMode(parametros)
        } catch (_: Throwable) {
          // El sistema puede rechazarlo —permisos, otra actividad delante—: el
          // evento no llegará y el botón seguirá diciendo la verdad.
        }
      }
    }
  }

  /** El puente que usan los scripts del tema y del recorte; no expone nada más. */
  private inner class BarrasDelSistema(private val webView: WebView) {
    @JavascriptInterface
    fun tema(claro: Boolean) {
      runOnUiThread {
        webView.setBackgroundColor(fondo(claro))
        aplicarIconos(claro)
      }
    }

    /** Oculta o devuelve las barras del sistema para el modo extendido. */
    @JavascriptInterface
    fun inmersivo(activo: Boolean) {
      aplicarInmersivo(activo)
    }

    /** El recorte en píxeles CSS: `arriba,abajo,izquierda,derecha`. */
    @JavascriptInterface
    fun recorte(): String {
      val densidad = resources.displayMetrics.density
      return "${ultimoRecorte[0] / densidad},${ultimoRecorte[1] / densidad}," +
        "${ultimoRecorte[2] / densidad},${ultimoRecorte[3] / densidad}"
    }
  }

  /**
   * Descarga el APK de una versión nueva y abre el instalador de Android.
   *
   * El camino del navegador obliga a salir de la app, esperar la descarga y
   * buscar el archivo en Notificaciones. Aquí se descarga al caché de la propia
   * app y se lanza el instalador del sistema, que es quien pregunta «¿Actualizar
   * aplicación?». El reemplazo lo decide Android: no se puede evitar ese paso.
   *
   * Sólo se acepta HTTPS de GitHub, que es donde viven las releases. Un método
   * que instalara lo que le pidiera cualquier página sería una puerta abierta en
   * un WebView que, aunque hoy sólo carga la app, no debería poder hacerlo.
   */
  private inner class InstaladorDeActualizacion {
    @JavascriptInterface
    fun descargar(url: String) {
      if (!esDelRepositorio(url)) {
        Log.w("RoNa", "actualización rechazada: la dirección no es de GitHub")
        return
      }

      Thread {
        try {
          val destino = File(cacheDir, NOMBRE_APK)
          val conexion = URL(url).openConnection()
          conexion.connectTimeout = 20_000
          conexion.readTimeout = 60_000
          conexion.getInputStream().use { entrada ->
            destino.outputStream().use { salida -> entrada.copyTo(salida, 64 * 1024) }
          }

          val uri = FileProvider.getUriForFile(
            this@MainActivity,
            "$packageName.fileprovider",
            destino,
          )

          val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
          }

          runOnUiThread { startActivity(intent) }
        } catch (error: Exception) {
          Log.e("RoNa", "no se pudo preparar la actualización", error)
        }
      }.start()
    }

    /** `https://github.com/...` o el CDN donde GitHub redirige las descargas. */
    private fun esDelRepositorio(url: String): Boolean {
      val analizada = runCatching { Uri.parse(url) }.getOrNull() ?: return false
      if (analizada.scheme != "https") return false

      val anfitrion = analizada.host?.lowercase() ?: return false

      return anfitrion == "github.com" || anfitrion.endsWith(".githubusercontent.com")
    }
  }

  private companion object {
    /** El archivo de la actualización: uno solo, se sobrescribe en cada intento. */
    const val NOMBRE_APK = "rona-actualizacion.apk"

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

    /**
     * Lleva el recorte guardado a las variables CSS de cada documento.
     *
     * Se registra antes de que cargue la página y se repite en
     * `DOMContentLoaded`, porque en el arranque del documento el puente ya
     * responde con la última medida pero `documentElement` puede no existir aún.
     */
    /**
     * Lleva el reproductor en horizontal a las barras del sistema.
     *
     * En la app móvil el reproductor debe ocupar la pantalla completa en cuanto
     * se monta en horizontal, sin esperar al modo extendido: la barra de estado y
     * la de gestos sólo estorban. Se observa el DOM para saber cuándo el
     * `.player` está montado y `matchMedia` para reaccionar al giro. El modo
     * extendido sigue ocultando las barras también en vertical.
     *
     * Sólo se ocultan en táctil (`pointer: coarse`), que es la versión móvil; en
     * escritorio la barra de título y el ratón mandan.
     */
    val OBSERVADOR_DE_EXTENDIDO = """
      (() => {
        const esTactil = window.matchMedia('(pointer: coarse)')

        const aplicar = () => {
          const reproductor = document.querySelector('.player[data-extendido]')
          const montado = reproductor !== null
          const extendido = reproductor?.getAttribute('data-extendido') === 'true'
          const horizontal = window.innerWidth > window.innerHeight
          const inmersivo = montado && esTactil.matches && (horizontal || extendido)
          window.RoNaBarras?.inmersivo?.(inmersivo === true)
        }

        const observador = new MutationObserver(aplicar)
        observador.observe(document.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['data-extendido'],
        })
        window.addEventListener('resize', aplicar)
        window.addEventListener('orientationchange', aplicar)
        esTactil.addEventListener?.('change', aplicar)
        document.addEventListener('DOMContentLoaded', aplicar)
        aplicar()
      })()
    """.trimIndent()

    val APLICAR_RECORTE = """
      (() => {
        const aplicar = () => {
          const medidas = window.RoNaBarras?.recorte?.()
          const raiz = document.documentElement
          if (!medidas || raiz === null) return
          const [arriba, abajo, izquierda, derecha] = medidas.split(',')
          raiz.style.setProperty('--inset-top', arriba + 'px')
          raiz.style.setProperty('--inset-bottom', abajo + 'px')
          raiz.style.setProperty('--inset-left', izquierda + 'px')
          raiz.style.setProperty('--inset-right', derecha + 'px')
        }
        aplicar()
        document.addEventListener('DOMContentLoaded', aplicar)
      })()
    """.trimIndent()
  }
}
