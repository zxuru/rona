import { describe, expect, test } from 'bun:test'
import { crossQuery } from './queries'

/**
 * La consulta cruzada tiene que declarar **sólo** las variables que usa.
 *
 * AniList valida la consulta entera y rechaza una variable declarada y no usada.
 * Con la página de género omitida, `$perPage` y `$formatos` no aparecían en el
 * cuerpo y la consulta se caía entera: la búsqueda de un título devolvía cero.
 * Se mide sobre el texto porque lo que viaja a AniList es exactamente esto.
 */
describe('la consulta cruzada de AniList', () => {
  test('sin género, no declara las variables que no usa', () => {
    const query = crossQuery(false, undefined)

    expect(query).not.toContain('$perPage')
    expect(query).not.toContain('$formatos')
    expect(query).not.toContain('$genero')
    expect(query).not.toContain('porGenero')
  })

  test('con género, declara y usa las variables en la página de género', () => {
    const query = crossQuery(false, 'Action')

    expect(query).toContain('$perPage: Int')
    expect(query).toContain('$formatos: [MediaFormat]')
    expect(query).toContain('$genero: String')
    expect(query).toContain('porGenero: Page(page: 1, perPage: $perPage)')
    expect(query).toContain('genre: $genero')
  })
})
