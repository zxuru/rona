/**
 * La resolución de un medio por la cáscara.
 *
 * En escritorio el `<video>` pide `/stream/:ticket` al servidor y el servidor
 * proxy­a los bytes. En el WebView no hay servidor detrás del origen, así que una
 * fuente directa (MP4) no se puede poner tal cual en `src`: se pide por el
 * transporte, se convierte en `blob:` y el elemento reproduce ese blob.
 *
 * HLS no pasa por aquí: hls.js usa `fetch` y el arranque móvil lo redirige al
 * transporte, así que sus segmentos sí se piden a la API en proceso.
 */

/** Convierte una ruta de medio en una URL que el `<video>` pueda abrir. */
export type MediaLoader = (path: string) => Promise<string>

let cargador: MediaLoader | undefined

/** Instala el cargador de la cáscara. `undefined` deja el camino de escritorio. */
export function setMediaLoader(value: MediaLoader | undefined): void {
  cargador = value
}

/** El cargador vigente, si la cáscara puso uno. */
export function mediaLoader(): MediaLoader | undefined {
  return cargador
}
