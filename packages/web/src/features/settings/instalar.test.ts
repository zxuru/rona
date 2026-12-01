import { afterEach, describe, expect, test } from 'bun:test'
import { instalarActualizacion, puenteDeInstalacion } from './instalar'

/**
 * El puente con Android para instalar una versión nueva.
 *
 * Lo que importa: sin puente, la interfaz sigue con el enlace de siempre; con
 * puente, la descarga la hace la app y no se navega fuera.
 */

const global = globalThis as { RoNaInstalador?: unknown }

afterEach(() => {
  delete global.RoNaInstalador
})

describe('instalar una actualización', () => {
  test('sin puente no se toca nada y el enlace sigue su curso', () => {
    expect(puenteDeInstalacion()).toBeUndefined()
    expect(instalarActualizacion('https://github.com/zxuru/rona/x.apk')).toBe(false)
  })

  test('un puente sin `descargar` no cuenta', () => {
    global.RoNaInstalador = {}

    expect(instalarActualizacion('https://github.com/zxuru/rona/x.apk')).toBe(false)
  })

  test('con puente, la dirección llega a Android y no se abre el navegador', () => {
    const pedidas: string[] = []
    global.RoNaInstalador = { descargar: (url: string) => pedidas.push(url) }

    expect(instalarActualizacion('https://github.com/zxuru/rona/x.apk')).toBe(true)
    expect(pedidas).toEqual(['https://github.com/zxuru/rona/x.apk'])
  })
})
