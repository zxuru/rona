import { afterEach, describe, expect, test } from 'bun:test'
import { soporteDeVentanaFlotante } from './usePictureInPicture'

/**
 * La cáscara Android no tiene `document.pictureInPictureEnabled`: el PiP es de
 * la actividad. El puente `RoNaPip` es la única señal, y el mando del
 * reproductor no debe existir si dice que no.
 */
describe('el soporte de la ventana flotante', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window')
  })

  test('el puente Android que dice que sí habilita el mando', () => {
    Reflect.set(globalThis, 'window', {
      RoNaPip: { disponible: () => true, entrar: () => {} },
    })

    expect(soporteDeVentanaFlotante(null)).toBe(true)
  })

  test('sin el puente y sin WebKit no hay mando', () => {
    expect(soporteDeVentanaFlotante(null)).toBe(false)
  })

  test('un puente que dice que no no habilita nada', () => {
    Reflect.set(globalThis, 'window', {
      RoNaPip: { disponible: () => false, entrar: () => {} },
    })

    expect(soporteDeVentanaFlotante(null)).toBe(false)
  })
})
