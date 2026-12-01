import { describe, expect, test } from 'bun:test'
import { settingsResponseSchema } from '@rona/core/api'
import { effectiveProviderPriority, orderProvidersBySpeed } from './provider-order'

function ajustes(autoSpeedPriority: boolean) {
  return settingsResponseSchema.parse({
    theme: 'system',
    providerPriority: ['lento', 'sinMedir', 'rapido'],
    autoSpeedPriority,
    providerSpeeds: [
      { id: 'lento', apiMs: 900, apiSamples: 2, mediaSamples: 0 },
      { id: 'rapido', apiMs: 120, mediaMs: 90, apiSamples: 2, mediaSamples: 3 },
    ],
    adultContent: false,
    paths: { data: '/d', config: '/c', cache: '/k' },
    mpv: { available: false },
    providers: [
      {
        id: 'lento',
        name: 'Lento',
        capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
        status: 'active',
      },
      {
        id: 'sinMedir',
        name: 'Sin medir',
        capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
        status: 'active',
      },
      {
        id: 'rapido',
        name: 'Rápido',
        capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
        status: 'active',
      },
    ],
  })
}

describe('el orden efectivo de proveedores', () => {
  test('apagado, manda el orden manual guardado', () => {
    expect(effectiveProviderPriority(ajustes(false))).toEqual(['lento', 'sinMedir', 'rapido'])
  })

  test('encendido, el más rápido va delante y el no medido detrás', () => {
    expect(effectiveProviderPriority(ajustes(true))).toEqual(['rapido', 'lento', 'sinMedir'])
  })

  test('el primer byte del video pesa más que la API', () => {
    // El lento de API pero rápido de video gana: es el que no hace esperar al
    // reproductor.
    const orden = orderProvidersBySpeed(
      ['a', 'b'],
      [
        { id: 'a', apiMs: 50, mediaMs: 800, apiSamples: 1, mediaSamples: 1 },
        { id: 'b', apiMs: 400, mediaMs: 120, apiSamples: 1, mediaSamples: 1 },
      ],
    )

    expect(orden).toEqual(['b', 'a'])
  })

  test('sin medidas se conserva el orden de entrada', () => {
    expect(orderProvidersBySpeed(['uno', 'dos', 'tres'], [])).toEqual(['uno', 'dos', 'tres'])
  })
})
