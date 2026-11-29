/**
 * Las dos cuentas del búfer, fuera del componente para poder probarlas.
 *
 * Una dice **cuánto** lleva cargado y la otra **qué hacer** cuando se corta:
 * bajar un nivel de calidad. Las dos son decisiones puras —números dentro,
 * números fuera— y por eso no viven en `Player.tsx` ni en `usePlayer.ts`.
 */

/**
 * Los segundos que quedan por delante en el búfer.
 *
 * Es lo que el aviso suma a «Cargando en búfer…», para que la espera tenga
 * tamaño. Se mide desde la posición de reproducción, no desde el principio del
 * episodio: con el episodio ya descargado y el vídeo parado, un porcentaje sobre
 * la duración diría «100 %» y parecería atascado. `undefined` cuando algún dato
 * no es un número.
 */
export function segundosPorDelante(bufferedS: number, positionS: number): number | undefined {
  if (!Number.isFinite(bufferedS) || !Number.isFinite(positionS)) return undefined

  return Math.max(0, Math.round(bufferedS - positionS))
}

/**
 * El nivel al que bajar tras un corte, o `undefined` si no hay a dónde.
 *
 * Sólo se baja desde un nivel conocido y nunca por debajo del más bajo. Un
 * `-1` es hls.js diciendo «lo elige el ABR»: ahí no se toca nada, porque el
 * propio ABR ya está bajando con la estimación de ancho de banda y una orden
 * manual sólo lo pisaría.
 */
export function nivelInferior(actual: number, total: number): number | undefined {
  if (!Number.isInteger(total) || total < 2) return undefined
  if (!Number.isInteger(actual)) return undefined
  if (actual < 0) return undefined
  if (actual === 0) return undefined

  return Math.min(actual, total - 1) - 1
}
