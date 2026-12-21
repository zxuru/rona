/**
 * Lectura con caché: el patrón `cache-aside` del spec.
 *
 * La regla es corta y tiene tres caminos:
 *
 * ```
 * read(ref):
 *   sin fila                -> MISS  -> pedir al proveedor, escribir, servir
 *   dentro del TTL          -> HIT   -> servir sin red
 *   fuera del TTL           -> STALE -> servir ya, y refrescar por detrás
 * ```
 *
 * Lo que no es tan corto es el STALE: la respuesta sale **ya** y el refresco
 * ocurre por detrás, en la cola de revalidación, deduplicado por clave. El
 * usuario no espera por un dato que ya existía, y dos pestañas abiertas en el
 * mismo título no piden dos veces lo mismo a un sitio de terceros.
 *
 * Un refresco que falla no borra nada: se anota el error y la fila vieja se
 * queda. Cambiar un dato viejo por ninguno es empeorar.
 */

import type { RevalidateResource, Revalidator } from '@rona/catalog-store'
import type { CacheHit } from '@rona/core'

/** De dónde salió lo que se sirve. Es lo que viaja en `X-Cache`. */
export type CacheSource = 'hit' | 'miss' | 'stale'

export interface CacheOutcome<T> {
  readonly value: T
  readonly source: CacheSource
}

export interface ReadThroughOptions<T> {
  /** Clave de deduplicación del refresco. */
  readonly key: string
  readonly resource: RevalidateResource
  readonly read: () => Promise<CacheHit<T> | null>
  /**
   * La lectura al proveedor. Recibe la señal del revalidador cuando el refresco
   * es de fondo; en un `miss` se le pasa una que no aborta, porque quien espera
   * es la petición y su señal ya viaja dentro del `CallOptions` de la lectura.
   */
  readonly fetch: (signal: AbortSignal) => Promise<T>
  readonly write: (value: T) => Promise<void>
  readonly revalidator: Revalidator
  /** Se llama cuando el refresco de fondo falla. Lo normal: anotar el error. */
  readonly onError?: (key: string, message: string) => void
  /** Se llama cuando el refresco de fondo funciona. Lo normal: limpiar el error. */
  readonly onSuccess?: (key: string) => void
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * Anota un fallo de caché sin dejar que la anotación tumbe la respuesta.
 *
 * `onError` suele escribir el fallo en la base (tabla `revalidate_error`); si la
 * base es justo lo que falla, ese segundo error tampoco puede llegar al usuario.
 */
function avisar(
  onError: ((key: string, message: string) => void) | undefined,
  key: string,
  cause: unknown,
): void {
  try {
    onError?.(key, describe(cause))
  } catch {
    // El fallo original ya se contaba al no poder escribir la caché.
  }
}

const NUNCA_ABORTA = new AbortController().signal

export async function readThrough<T>(options: ReadThroughOptions<T>): Promise<CacheOutcome<T>> {
  const cached = await options.read()

  if (cached === null) {
    const value = await options.fetch(NUNCA_ABORTA)
    // Guardar en la caché es una comodidad, no parte de la respuesta: si la base
    // está bloqueada o en sólo lectura (SQLITE_READONLY), el dato recién traído
    // del proveedor se sirve igual y se anota el fallo. Antes una escritura de
    // caché fallida tumbaba la lista de episodios entera.
    try {
      await options.write(value)
    } catch (cause) {
      avisar(options.onError, options.key, cause)
    }

    return { value, source: 'miss' }
  }

  if (!cached.stale) return { value: cached.value, source: 'hit' }

  // Fuera del TTL: se sirve lo que hay y se refresca por detrás. El `catch` no
  // es decorativo: una tarea de fondo que rechaza sin nadie escuchando sale por
  // consola como rechazo no gestionado y parece un fallo de la aplicación.
  options.revalidator.schedule(options.key, async (signal) => {
    try {
      // La señal del revalidador es la que permite cerrar el servidor sin
      // esperar a un proveedor colgado. No es la del cliente: el refresco de
      // fondo sigue vivo aunque la pestaña se haya ido.
      const value = await options.fetch(signal)
      await options.write(value)
      options.onSuccess?.(options.key)
    } catch (cause) {
      // No se relanza: el error se anota aquí y el trabajo se da por terminado.
      // Relanzarlo lo contaría dos veces si el revalidador tuviera su propio
      // manejador, y el fallo de un refresco de fondo no tiene a quién avisar.
      avisar(options.onError, options.key, cause)
    }
  })

  return { value: cached.value, source: 'stale' }
}

/** El resumen de varios orígenes, para la cabecera de una respuesta agregada. */
export function summarizeSources(sources: readonly CacheSource[]): CacheSource {
  if (sources.includes('miss')) return 'miss'
  if (sources.includes('stale')) return 'stale'

  return 'hit'
}
