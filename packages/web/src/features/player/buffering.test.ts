import { describe, expect, test } from 'bun:test'
import { nivelInferior, segundosPorDelante } from './buffering'

describe('los segundos por delante del búfer', () => {
  test('cuenta desde la posición de reproducción', () => {
    expect(segundosPorDelante(60, 0)).toBe(60)
    expect(segundosPorDelante(90, 30)).toBe(60)
    expect(segundosPorDelante(90.6, 30)).toBe(61)
  })

  test('con el búfer por detrás de la posición no hay espera que medir', () => {
    expect(segundosPorDelante(30, 60)).toBe(0)
    expect(segundosPorDelante(0, 0)).toBe(0)
  })

  test('sin números no hay cuenta', () => {
    expect(segundosPorDelante(Number.NaN, 30)).toBeUndefined()
    expect(segundosPorDelante(30, Number.POSITIVE_INFINITY)).toBeUndefined()
  })
})

describe('la bajada de nivel tras un corte', () => {
  test('baja uno desde un nivel conocido', () => {
    expect(nivelInferior(2, 4)).toBe(1)
    expect(nivelInferior(3, 4)).toBe(2)
  })

  test('en el más bajo no hay a dónde bajar', () => {
    expect(nivelInferior(0, 4)).toBeUndefined()
  })

  test('sin niveles entre los que elegir no se toca nada', () => {
    expect(nivelInferior(1, 1)).toBeUndefined()
    expect(nivelInferior(1, 0)).toBeUndefined()
  })

  test('con el nivel en automático manda el ABR', () => {
    expect(nivelInferior(-1, 4)).toBeUndefined()
  })
})
