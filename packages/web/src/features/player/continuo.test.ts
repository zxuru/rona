import { describe, expect, test } from 'bun:test'
import { leerContinuo, navStateDeContinuo } from './continuo'

describe('la marca de la vista continua', () => {
  test('el salto automático pide arrancar solo', () => {
    expect(leerContinuo(navStateDeContinuo())).toEqual({ autoStart: true })
  })

  /**
   * El estado de una entrada del historial puede traer cualquier cosa —una
   * extensión, una versión vieja—, así que una marca sin la forma esperada no
   * arranca nada: el episodio se abre como cualquier otro.
   */
  test('lo que no es una marca se descarta', () => {
    for (const crudo of [undefined, null, 0, 'continuo', {}, { continuo: 'sí' }, []]) {
      expect(leerContinuo(crudo), String(crudo)).toBeUndefined()
    }
  })
})
