/**
 * La velocidad medida de cada proveedor.
 *
 * Hay dos medidas y no una, porque miden cosas distintas:
 *
 * - **API**: lo que tarda el proveedor en contestar una llamada del contrato
 *   —buscar, la ficha, los episodios, resolver un stream—. Es lo que decide qué
 *   proveedor abre una tarjeta y cuál se consulta primero.
 * - **Medio**: lo que tarda en llegar el primer byte del video cuando el
 *   reproductor lo pide a través del proxy. Es lo que se parece al búfer: un
 *   proveedor con una API rápida puede servir sus segmentos desde un CDN lento.
 *
 * Las dos son medias exponenciales (EWMA) para que un pico aislado no cambie el
 * orden y para que la medida se adapte si el sitio empeora. Vive en memoria: se
 * aprende otra vez al arrancar, y no se escribe en la base en cada reproducción.
 */

/** Las operaciones del contrato que se miden. */
export type ProviderOperation = 'search' | 'anime' | 'episodes' | 'stream' | 'feed' | 'trending'

/** Lo que se guarda de cada proveedor. */
export interface ProviderSpeed {
  readonly id: string
  /** Media de las llamadas del contrato, en milisegundos. */
  readonly apiMs?: number
  /** Media del primer byte del video, en milisegundos. */
  readonly mediaMs?: number
  /** Llamadas del contrato medidas. */
  readonly apiSamples: number
  /** Reproducciones medidas. */
  readonly mediaSamples: number
}

/** La puntuación de un proveedor sin medidas: detrás de cualquiera medido. */
const SIN_MEDIDA = Number.MAX_SAFE_INTEGER

export interface ProviderSpeedRegistry {
  /** Anota una llamada del contrato. */
  recordApi(id: string, ms: number): void
  /** Anota el primer byte de un segmento o de una playlist. */
  recordMedia(id: string, ms: number): void
  /** La foto actual, ordenada por id para que sea estable. */
  snapshot(): readonly ProviderSpeed[]
  /**
   * Los ids dados, de más rápido a más lento.
   *
   * Un proveedor sin medidas va detrás de todos los medidos, y entre los no
   * medidos se conserva el orden de entrada —el manual del usuario—. Así la
   * velocidad **añade** un criterio y no borra el que ya existía.
   */
  order(ids: readonly string[]): readonly string[]
  /** La puntuación de un proveedor: el medio si lo hay, si no la API; `Infinity` sin datos. */
  scoreOf(id: string): number
  /** La olvida toda. Sólo para las pruebas. */
  reset(): void
}

/** Cuánto pesa la medida nueva sobre la anterior. */
const ALPHA = 0.3

/** Un número mayor que esto no es una medida: es un plazo agotado o un reloj roto. */
const MAX_MS = 120_000

/** Tope de muestras para que una racha vieja no pese para siempre en la media. */
const MAX_SAMPLES = 1_000

interface Measure {
  apiMs?: number
  mediaMs?: number
  apiSamples: number
  mediaSamples: number
}

/** La media exponencial, con la primera medida como punto de partida. */
function mezclar(anterior: number | undefined, nueva: number): number {
  if (anterior === undefined) return nueva

  return anterior * (1 - ALPHA) + nueva * ALPHA
}

function valida(ms: number): boolean {
  return Number.isFinite(ms) && ms >= 0 && ms <= MAX_MS
}

export function createProviderSpeedRegistry(): ProviderSpeedRegistry {
  const medidas = new Map<string, Measure>()

  function de(id: string): Measure {
    const actual = medidas.get(id)
    if (actual !== undefined) return actual

    const nueva: Measure = { apiSamples: 0, mediaSamples: 0 }
    medidas.set(id, nueva)

    return nueva
  }

  function puntuacion(id: string): number {
    const medida = medidas.get(id)
    if (medida === undefined) return SIN_MEDIDA

    return medida.mediaMs ?? medida.apiMs ?? SIN_MEDIDA
  }

  return {
    recordApi(id, ms) {
      if (!valida(ms)) return

      const medida = de(id)
      medida.apiMs = mezclar(medida.apiMs, ms)
      medida.apiSamples = Math.min(medida.apiSamples + 1, MAX_SAMPLES)
    },

    recordMedia(id, ms) {
      if (!valida(ms)) return

      const medida = de(id)
      medida.mediaMs = mezclar(medida.mediaMs, ms)
      medida.mediaSamples = Math.min(medida.mediaSamples + 1, MAX_SAMPLES)
    },

    snapshot() {
      return [...medidas.entries()]
        .sort(([uno], [otro]) => uno.localeCompare(otro))
        .map(([id, medida]) => ({
          id,
          ...(medida.apiMs === undefined ? {} : { apiMs: Math.round(medida.apiMs) }),
          ...(medida.mediaMs === undefined ? {} : { mediaMs: Math.round(medida.mediaMs) }),
          apiSamples: medida.apiSamples,
          mediaSamples: medida.mediaSamples,
        }))
    },

    order(ids) {
      const puestos = new Map(ids.map((id, indice) => [id, indice]))

      return [...ids].sort((uno, otro) => {
        const diferencia = puntuacion(uno) - puntuacion(otro)
        if (diferencia !== 0) return diferencia

        return (
          (puestos.get(uno) ?? Number.MAX_SAFE_INTEGER) -
          (puestos.get(otro) ?? Number.MAX_SAFE_INTEGER)
        )
      })
    },

    scoreOf(id) {
      return puntuacion(id)
    },

    reset() {
      medidas.clear()
    },
  }
}
