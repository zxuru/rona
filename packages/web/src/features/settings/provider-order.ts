/**
 * El orden efectivo de proveedores.
 *
 * El orden manual (`providerPriority`) sigue siendo la preferencia del usuario,
 * pero cuando la prioridad automática está encendida manda la velocidad medida:
 * primero el que responde antes y, entre los que aún no tienen medidas, el orden
 * manual de siempre. Así un proveedor nuevo no se cuela delante de uno rápido
 * hasta que se le mide, y apagar el interruptor devuelve el mando al usuario.
 *
 * La medida que manda es la del **video** (`mediaMs`) si existe; la de la API es
 * el respaldo. Un proveedor con una API rápida y un CDN lento no es rápido donde
 * importa.
 */

import type { SettingsResponse } from '@rona/core/api'

type SpeedSample = SettingsResponse['providerSpeeds'][number]

/** La puntuación de una medida: el video primero, la API después. */
export function speedOf(sample: SpeedSample | undefined): number {
  return sample?.mediaMs ?? sample?.apiMs ?? Number.MAX_SAFE_INTEGER
}

/**
 * Los ids dados, de más rápido a más lento.
 *
 * Sin medidas para ninguno se devuelve el mismo orden de entrada. Un empate
 * conserva el orden manual, que es lo que hace que la función sea estable.
 */
export function orderProvidersBySpeed(
  ids: readonly string[],
  speeds: readonly SpeedSample[],
  manual: readonly string[] = [],
): readonly string[] {
  const medidas = new Map(speeds.map((sample) => [sample.id, sample]))
  const puestos = new Map(manual.map((id, indice) => [id, indice]))

  return [...ids].sort((uno, otro) => {
    const diferencia = speedOf(medidas.get(uno)) - speedOf(medidas.get(otro))
    if (diferencia !== 0) return diferencia

    return (
      (puestos.get(uno) ?? Number.MAX_SAFE_INTEGER) - (puestos.get(otro) ?? Number.MAX_SAFE_INTEGER)
    )
  })
}

/** Los proveedores activos, en el orden con el que la búsqueda los prefiere. */
export function effectiveProviderPriority(data: SettingsResponse): readonly string[] {
  if (!data.autoSpeedPriority) return data.providerPriority

  const activos = data.providers.filter((provider) => provider.status === 'active').map((p) => p.id)
  // Sin lista de proveedores no hay a quién ordenar: se conserva el orden
  // guardado, que es lo que hacía antes de existir la prioridad automática.
  if (activos.length === 0) return data.providerPriority

  return orderProvidersBySpeed(activos, data.providerSpeeds, data.providerPriority)
}

/** Todos los proveedores, para pintar la lista de Ajustes en el mismo orden. */
export function settingsProviderOrder(data: SettingsResponse): readonly string[] {
  if (!data.autoSpeedPriority) return data.providerPriority

  return orderProvidersBySpeed(
    data.providers.map((provider) => provider.id),
    data.providerSpeeds,
    data.providerPriority,
  )
}
