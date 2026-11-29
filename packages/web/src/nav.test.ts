/**
 * La lista de destinos.
 *
 * La cabecera y la barra del móvil pintan estos mismos datos, así que lo que se
 * mide aquí es el contrato que las dos comparten: cinco destinos únicos, cada uno
 * con su dibujo, sus rutas y —en la home y la búsqueda— la mitad que se está
 * mirando. Si una de las dos listas se separara, esto lo diría antes que la
 * pantalla.
 */

import { describe, expect, test } from 'bun:test'
import { resolveFeatures } from '@rona/core/capabilities'
import { destinoDeNav, esNavActual, NAV_ITEMS, visibleNavItems } from './nav'

describe('los destinos de la navegación', () => {
  test('son cinco, con dirección propia y su dibujo', () => {
    expect(NAV_ITEMS).toHaveLength(5)
    expect(new Set(NAV_ITEMS.map((item) => item.to)).size).toBe(5)

    for (const item of NAV_ITEMS) {
      expect(item.icon).toBeDefined()
      expect(item.label.startsWith('nav.')).toBe(true)
      expect(item.routes.length).toBeGreaterThan(0)
    }
  })

  test('la home y la búsqueda arrastran la vista que se mira; los demás no', () => {
    const inicio = NAV_ITEMS.find((item) => item.to === '/')
    const buscar = NAV_ITEMS.find((item) => item.to === '/search')
    const perfil = NAV_ITEMS.find((item) => item.to === '/profile')

    if (inicio === undefined || buscar === undefined || perfil === undefined) {
      throw new Error('faltan destinos en NAV_ITEMS')
    }

    expect(destinoDeNav(inicio, 'movie')).toBe('/?formato=movie')
    expect(destinoDeNav(buscar, undefined)).toBe('/search')
    expect(destinoDeNav(perfil, 'movie')).toBe('/profile')
  })

  /**
   * El Perfil se pinta aparte en la cabecera, no fuera de la lista.
   *
   * La lista es la misma para la cabecera y la barra inferior; lo que cambia es
   * dónde lo coloca la cabecera. Si alguien lo sacara de `NAV_ITEMS` para
   * moverlo, la barra del móvil se quedaría sin él y esta prueba lo diría.
   */
  test('sólo el Perfil se pinta al final de la cabecera', () => {
    expect(NAV_ITEMS.filter((item) => item.separado === true).map((item) => item.to)).toEqual([
      '/profile',
    ])
    // La barra inferior recibe la lista entera, en el mismo orden.
    expect(NAV_ITEMS.map((item) => item.to)).toContain('/profile')
  })

  test('la biblioteca se enciende también en su dirección vieja', () => {
    const biblioteca = NAV_ITEMS.find((item) => item.to === '/library')

    if (biblioteca === undefined) throw new Error('falta el destino de la biblioteca')

    expect(esNavActual(biblioteca, 'library')).toBe(true)
    expect(esNavActual(biblioteca, 'downloads')).toBe(true)
    expect(esNavActual(biblioteca, 'settings')).toBe(false)
  })

  test('una ficha o el reproductor no encienden ningún destino', () => {
    for (const name of ['detail', 'watch', 'not-found'] as const) {
      expect(NAV_ITEMS.filter((item) => esNavActual(item, name))).toHaveLength(0)
    }
  })

  test('sin descargas no se ofrece la Biblioteca; con ellas vuelve', () => {
    const movil = visibleNavItems(resolveFeatures('mobile')).map((item) => item.to)
    const escritorio = visibleNavItems(resolveFeatures('desktop')).map((item) => item.to)

    expect(movil).not.toContain('/library')
    expect(escritorio).toContain('/library')
    expect(movil).toContain('/')
    expect(movil).toContain('/settings')
  })
})
