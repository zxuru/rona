import { describe, expect, test } from 'bun:test'
import { createProviderSpeedRegistry } from './provider-speed'

describe('el orden por velocidad', () => {
  test('sin medidas se conserva el orden manual', () => {
    const velocidades = createProviderSpeedRegistry()

    expect(velocidades.order(['uno', 'dos', 'tres'])).toEqual(['uno', 'dos', 'tres'])
  })

  test('el más rápido va delante y el no medido, detrás', () => {
    const velocidades = createProviderSpeedRegistry()
    velocidades.recordApi('lento', 900)
    velocidades.recordApi('rapido', 120)

    expect(velocidades.order(['lento', 'sinMedir', 'rapido'])).toEqual([
      'rapido',
      'lento',
      'sinMedir',
    ])
  })

  test('el tiempo del medio manda sobre el de la API', () => {
    const velocidades = createProviderSpeedRegistry()
    velocidades.recordApi('api-rapida', 50)
    velocidades.recordMedia('api-rapida', 800)
    velocidades.recordApi('api-lenta', 400)
    velocidades.recordMedia('api-lenta', 120)

    // El que tarda menos en dar el primer byte del video es el que importa para
    // el búfer, aunque su API sea más lenta.
    expect(velocidades.order(['api-rapida', 'api-lenta'])).toEqual(['api-lenta', 'api-rapida'])
  })

  test('la media exponencial suaviza un pico aislado', () => {
    const velocidades = createProviderSpeedRegistry()
    velocidades.recordApi('uno', 100)
    velocidades.recordApi('uno', 1_000)

    const [medida] = velocidades.snapshot()
    expect(medida?.apiMs).toBe(370)
    expect(medida?.apiSamples).toBe(2)
  })

  test('una medida imposible no entra', () => {
    const velocidades = createProviderSpeedRegistry()
    velocidades.recordApi('uno', Number.NaN)
    velocidades.recordApi('uno', -1)
    velocidades.recordApi('uno', 10 * 60_000)

    expect(velocidades.snapshot()).toEqual([])
    expect(velocidades.scoreOf('uno')).toBe(Number.MAX_SAFE_INTEGER)
  })
})
