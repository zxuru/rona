/**
 * El puente con la actividad de Android para instalar una versión nueva.
 *
 * En el teléfono la app expone `window.RoNaInstalador.descargar(url)`: baja el
 * APK al caché de la propia app y abre el instalador del sistema, que es quien
 * pregunta «¿Actualizar aplicación?». Es más cómodo que mandar al navegador:
 * allí hay que salir de RoNa, esperar la descarga y buscar el archivo.
 *
 * Cuando el puente no existe —escritorio, un WebView viejo— la interfaz cae al
 * enlace normal, que sigue funcionando. Por eso esto devuelve un booleano en vez
 * de lanzar: quien llama decide si cancela la navegación.
 */

export interface PuenteDeInstalacion {
  readonly descargar: (url: string) => void
}

/** El puente, si esta cáscara lo expone. */
export function puenteDeInstalacion(): PuenteDeInstalacion | undefined {
  const global = globalThis as { readonly RoNaInstalador?: Partial<PuenteDeInstalacion> }
  const puente = global.RoNaInstalador

  return typeof puente?.descargar === 'function' ? (puente as PuenteDeInstalacion) : undefined
}

/**
 * Pide a Android descargar e instalar `url`.
 *
 * `true` cuando el puente lo tomó; `false` cuando hay que seguir con el enlace.
 */
export function instalarActualizacion(url: string): boolean {
  const puente = puenteDeInstalacion()
  if (puente === undefined) return false

  puente.descargar(url)

  return true
}
