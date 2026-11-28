/**
 * La navegación en un teléfono.
 *
 * Lo que sólo se ve con un viewport estrecho y el JavaScript de verdad: que la
 * barra inferior existe, que la cabecera de texto se esconde —dos navegaciones
 * iguales serían dos respuestas a la misma pregunta— y que sus destinos navegan
 * sin recargar. El tamaño es el de un iPhone moderno: 390×844, el más estrecho
 * de los que se usan hoy con la barra de gestos.
 */

import { expect, test } from '@playwright/test'
import { entrar, esperarApp } from './fixtures'

test.use({ viewport: { width: 390, height: 844 } })

test.describe('la navegación del móvil', () => {
  test('la barra inferior sustituye a la cabecera y lleva a las pantallas', async ({ page }) => {
    await entrar(page)
    await esperarApp(page)

    const barra = page.locator('.barra')
    await expect(barra).toBeVisible()

    // La cabecera de texto no se pinta: su hoja la esconde por debajo de 640. Son
    // dos grupos —los destinos y el Perfil, que va aparte— y los dos se apagan.
    const cabecera = page.locator('.shell__nav[aria-label="Navegación principal"]')
    await expect(cabecera).toBeHidden()
    await expect(page.locator('.shell__nav--separado')).toBeHidden()

    for (const nombre of ['Inicio', 'Buscar', 'Perfil', 'Biblioteca', 'Ajustes']) {
      await expect(barra.getByRole('link', { name: nombre })).toBeVisible()
    }

    // Una pista por destino, no cinco fijas: el número de columnas calculadas
    // tiene que ser el de enlaces. Con pistas de más, los destinos se apilaban a
    // la izquierda y la barra quedaba descuadrada.
    const reparto = await barra.evaluate((nodo) => {
      const columnas = getComputedStyle(nodo)
        .gridTemplateColumns.split(' ')
        .filter((ancho) => ancho !== '')
      const enlaces = nodo.querySelectorAll('a')

      return { columnas: columnas.length, enlaces: enlaces.length }
    })
    expect(reparto.columnas).toBe(reparto.enlaces)

    // El destino actual: la pestaña encendida y el `aria-current` que lo dice
    // también sin color.
    await expect(barra.getByRole('link', { name: 'Inicio' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    await barra.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/\/search/)
    await expect(barra.getByRole('link', { name: 'Buscar' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(barra.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute(
      'aria-current',
      'page',
    )

    await barra.getByRole('link', { name: 'Biblioteca' }).click()
    await expect(page).toHaveURL(/\/library/)
    await expect(barra.getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  test('no desborda en horizontal y el contenido reserva el alto de la barra', async ({ page }) => {
    await entrar(page)
    await esperarApp(page)

    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(desborde, 'la página desborda a lo ancho en 390 px').toBeLessThanOrEqual(0)

    const medidas = await page.evaluate(() => {
      const caja = document.querySelector('.shell__main')
      const barra = document.querySelector('.barra')
      if (caja === null || barra === null) throw new Error('faltan la caja o la barra')

      return {
        reserva: Number.parseFloat(getComputedStyle(caja).paddingBlockEnd),
        alto: barra.getBoundingClientRect().height,
        recorte: Number.parseFloat(getComputedStyle(barra).paddingBlockEnd),
      }
    })

    // Una barra táctil no baja de 44 px, y el contenido aparta al menos su alto:
    // sin la reserva, lo último de cada pantalla quedaba debajo.
    expect(medidas.alto).toBeGreaterThanOrEqual(44)
    expect(medidas.reserva).toBeGreaterThanOrEqual(medidas.alto)
    expect(medidas.recorte).toBeGreaterThanOrEqual(0)

    // Los carteles del teléfono: dos columnas y la portada entera. Antes eran
    // bandas de una columna y la imagen se recortaba a una franja, así que el
    // título no se reconocía hasta leer el pie. La primera fila puede llegar
    // después de `networkidle`: se espera a que haya una pieza.
    await expect(page.locator('.home .mosaico .pz').first()).toBeVisible({ timeout: 15_000 })

    const carteles = await page.evaluate(() => {
      const pieza = document.querySelector('.home .mosaico .pz')
      if (pieza === null) return null
      const mosaico = pieza.closest('.mosaico')
      if (mosaico === null) return null

      const caja = pieza.getBoundingClientRect()
      const columnas = getComputedStyle(mosaico)
        .gridTemplateColumns.split(' ')
        .filter((ancho) => ancho !== '')

      return { columnas: columnas.length, ancho: caja.width, alto: caja.height }
    })

    expect(carteles, 'la home no tiene piezas en el mosaico').not.toBeNull()
    if (carteles === null) return
    expect(carteles.columnas).toBe(2)
    expect(carteles.alto).toBeGreaterThan(carteles.ancho)
    expect(carteles.alto / carteles.ancho).toBeGreaterThan(1.4)
  })

  test('la cabecera se guarda al bajar y vuelve al subir de verdad', async ({ page }) => {
    await entrar(page)
    await esperarApp(page)

    await page.evaluate(() => window.scrollTo(0, 800))
    await page.waitForTimeout(500)
    await expect(page.locator('.shell__header')).toHaveClass(/shell__header--oculta/)

    // Menos de 48 px de subida no la devuelve: el umbral es el que evita que
    // parpadee con el rebote del dedo.
    await page.evaluate(() => window.scrollBy(0, -20))
    await page.waitForTimeout(400)
    await expect(page.locator('.shell__header')).toHaveClass(/shell__header--oculta/)

    await page.evaluate(() => window.scrollBy(0, -120))
    await page.waitForTimeout(500)
    await expect(page.locator('.shell__header')).not.toHaveClass(/shell__header--oculta/)
  })

  test('la barra inferior deja los nombres para quien los escucha', async ({ page }) => {
    await entrar(page)
    await esperarApp(page)

    const etiqueta = page.locator('.barra__texto').first()
    await expect(etiqueta).toHaveCSS('clip-path', 'inset(50%)')
    // El nombre accesible sigue ahí: el enlace se anuncia con su texto.
    await expect(page.locator('.barra').getByRole('link', { name: 'Inicio' })).toBeVisible()
  })

  test('el filtro de formato vive en la cabecera y conserva sus tres opciones', async ({
    page,
  }) => {
    await entrar(page)
    await esperarApp(page)

    // La fila grande de la pantalla ya no ocupa sitio: el filtro es la píldora
    // de la cabecera.
    await expect(page.locator('.shell__main .formato')).toBeHidden()

    const filtro = page.locator('.filtro-compacto')
    await expect(filtro).toBeVisible()

    const selector = filtro.getByRole('combobox', { name: 'Formato' })
    await expect(selector.locator('option')).toHaveCount(3)

    await selector.selectOption('movie')
    await expect(page).toHaveURL(/formato=movie/)
    await expect(selector).toHaveValue('movie')
  })
})
