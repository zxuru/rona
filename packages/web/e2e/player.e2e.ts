import { expect, type Locator, type Page, test } from '@playwright/test'
import { entrar } from './fixtures'

/**
 * Los tres canales de un color hex, para compararlos con el `rgb()` del navegador.
 */
function canalesDe(hex: string): readonly [number, number, number] {
  const digitos = /^#([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? '000000'

  return [
    Number.parseInt(digitos.slice(0, 2), 16),
    Number.parseInt(digitos.slice(2, 4), 16),
    Number.parseInt(digitos.slice(4, 6), 16),
  ]
}

/**
 * El par de un mando tal como se ve: fondo, tinta y su contraste de WCAG.
 *
 * Sirve para el estado normal y para el del puntero, que es donde se rompen las
 * reglas que se pisan: un fondo que vuelve a la superficie y una tinta que se
 * queda la del acento dejan el dibujo negro sobre negro, y las dos reglas, por
 * separado, parecen correctas.
 */
async function contrasteDe(
  mando: Locator,
): Promise<{ fondo: string; tinta: string; ratio: number }> {
  return mando.evaluate((nodo) => {
    type RGB = readonly [number, number, number]
    const canales = (valor: string): RGB => {
      const numeros = (valor.match(/[\d.]+/g) ?? []).map(Number)

      return [numeros[0] ?? 0, numeros[1] ?? 0, numeros[2] ?? 0]
    }
    const canal = (valor: number): number => {
      const c = valor / 255

      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    const luminancia = ([r, g, b]: RGB): number =>
      0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)

    const estilo = getComputedStyle(nodo)
    const fondo = canales(estilo.backgroundColor)
    const tinta = canales(estilo.color)
    const [alto, bajo] = [luminancia(fondo), luminancia(tinta)].sort((x, y) => y - x)

    return {
      fondo: estilo.backgroundColor,
      tinta: estilo.color,
      ratio: ((alto ?? 0) + 0.05) / ((bajo ?? 0) + 0.05),
    }
  })
}

/**
 * Pulsa `Tab` hasta que el objetivo tenga el foco.
 *
 * Se usa el tabulador y no `.focus()` porque el foco que sujeta los mandos es
 * `:focus-visible`: forzarlo desde el guion no dice si un teclado de verdad
 * mantiene la banda a la vista. Es el mismo criterio que en `teclado.e2e.ts`.
 */
async function tabularHasta(page: Page, objetivo: Locator, limite = 120): Promise<void> {
  for (let intento = 0; intento < limite; intento++) {
    if (await objetivo.evaluate((nodo) => nodo === document.activeElement).catch(() => false)) {
      return
    }

    await page.keyboard.press('Tab')
  }

  throw new Error('el tabulador no llegó al objetivo')
}

/**
 * El reproductor, en un navegador de verdad.
 *
 * Lo que se prueba aquí es el **mecanismo**: que la fuente llega por el proxy,
 * que el elemento reproduce, que el tiempo avanza y que el salto funciona. El
 * archivo es un WAV generado por el arnés y no un mp4: no hay codificador de
 * vídeo disponible sin red, y un mp4 inventado no se decodifica. El códec es del
 * navegador; lo que se prueba es lo que escribimos.
 *
 * La excepción de loopback que el arnés abre es la que permite que el proxy sirva
 * un archivo local; sin ella, lo rechaza como rechaza todo lo demás.
 */

/**
 * El doble de la API de ventana flotante.
 *
 * Chromium sin pantalla puede no ofrecer PiP, así que el soporte y el movimiento
 * se simulan **antes** de que cargue la aplicación.
 */
async function simularVentanaFlotante(page: Page): Promise<void> {
  await page.addInitScript(() => {
    interface VentanaConPip extends Window {
      __pipElemento?: HTMLVideoElement
    }

    const ventana = window as unknown as VentanaConPip

    Object.defineProperty(document, 'pictureInPictureEnabled', {
      configurable: true,
      value: true,
    })
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      get: () => ventana.__pipElemento ?? null,
    })
    HTMLVideoElement.prototype.requestPictureInPicture = async function (this: HTMLVideoElement) {
      ventana.__pipElemento = this
      this.dispatchEvent(new Event('enterpictureinpicture'))
    }
    document.exitPictureInPicture = async () => {
      const video = ventana.__pipElemento
      ventana.__pipElemento = undefined
      video?.dispatchEvent(new Event('leavepictureinpicture'))
    }
  })
}

test.describe('el reproductor', () => {
  /**
   * Los dos casos de reproducción estuvieron marcados como pendientes: el
   * elemento cargaba y decía la duración, pero `play()` lo dejaba en pausa y en
   * el segundo cero. La causa no era el entorno. La posición de reanudación
   * viajaba en las dependencias del efecto del reproductor, así que cada
   * `timeupdate` volvía a montar el medio; con ella en una referencia, la
   * reproducción avanza y los dos casos se prueban de verdad.
   */
  test('reproduce y el tiempo avanza', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')

    await expect(video).toBeVisible({ timeout: 10_000 })

    // La fuente es una ruta del proxy, no una dirección del upstream.
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    // Se silencia antes de reproducir, y no es un detalle del test: con el audio
    // activo, la política de reproducción automática de Chromium **sin pantalla**
    // no concede activación a un clic sintético, la promesa de `play()` se rechaza
    // y el tiempo se queda en cero. Lo medí: el mismo `<video>` creado a mano con
    // el mismo URL reproduce si está silenciado, y no reproduce si no lo está.
    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(1200)

    const tiempo = await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime)

    expect(tiempo).toBeGreaterThan(0)
  })

  test('el salto de 10 s adelanta el tiempo', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toBeVisible({ timeout: 10_000 })
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(500)

    // El atajo del spec: la flecha derecha son diez segundos. El foco está en el
    // cuerpo, que es el caso normal al entrar.
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(200)

    const tiempo = await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime)

    expect(tiempo).toBeGreaterThanOrEqual(9)
  })

  test('los controles cambian el estado que se anuncia', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toBeVisible({ timeout: 10_000 })
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Reproducir' }).click()

    // El anuncio para lectores de pantalla cambia a «Reproduciendo».
    await expect(page.getByText(/Reproduciendo/)).toBeVisible({ timeout: 10_000 })
  })

  test('el aviso de mpv aparece cuando no hay reproductor externo', async ({ page }) => {
    await entrar(page)
    await page.goto('/settings')

    // El arnés arranca el servidor con un `PATH` sin mpv —ver
    // `scripts/e2e-server.ts`—, así que este es el caso de verdad y no una
    // sección cualquiera.
    await expect(page.getByRole('heading', { name: 'Reproductor externo' })).toBeVisible()
    await expect(page.getByText('No se encontró mpv: se reproduce en el navegador.')).toBeVisible()

    // Y el reproductor web sigue: sin mpv no queda una pantalla con el aviso.
    await page.goto('/watch/fixture/aurora-nocturna%233')

    const video = page.locator('video')

    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 15_000 })
    await page.getByRole('button', { name: 'Reproducir' }).click()

    await expect
      .poll(async () => await video.evaluate((elemento: HTMLVideoElement) => elemento.paused), {
        timeout: 10_000,
      })
      .toBe(false)
  })

  /**
   * El subtítulo del proveedor se enciende y su texto queda activo.
   *
   * La pista viaja desde `/api/stream/resolve` hasta el `<track>` del video; lo
   * que se mide aquí es el camino de la aplicación: que la fuente declare una
   * pista, que el reproductor la monte como ruta del proxy y que el elemento la
   * tenga en `showing` con la frase del `.vtt` como cue activa.
   *
   * La pintura del texto sobre la imagen la hace el navegador y no es DOM: por
   * eso lo que se comprueba es el estado del `TextTrack`, que es la última pieza
   * que la aplicación controla.
   */
  test('el subtítulo del proveedor se enciende y su texto queda activo', async ({ page }) => {
    await entrar(page)

    const VTT = 'WEBVTT\n\n00:00:00.000 --> 00:00:20.000\nSubtítulo de prueba\n'
    const pista = '/api/subtitles/prueba-vtt'

    await page.route('**/api/stream/resolve', async (ruta) => {
      const respuesta = await ruta.fetch()
      const cuerpo = (await respuesta.json()) as { sources: readonly Record<string, unknown>[] }
      const sources = cuerpo.sources.map((fuente, indice) =>
        indice === 0
          ? {
              ...fuente,
              subtitles: [{ url: pista, lang: 'es', label: 'Español', format: 'vtt' }],
            }
          : fuente,
      )

      await ruta.fulfill({ response: respuesta, json: { sources } })
    })

    await page.route(`**${pista}`, async (ruta) => {
      await ruta.fulfill({ body: VTT, contentType: 'text/vtt' })
    })

    await page.goto('/watch/fixture/aurora-nocturna%233')

    const video = page.locator('video')

    await expect(video).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('track')).toHaveAttribute('src', pista)

    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(500)

    await expect
      .poll(
        async () =>
          await video.evaluate((elemento: HTMLVideoElement) => {
            const texto = elemento.textTracks[0]
            const cue = texto?.activeCues?.[0]

            return {
              modo: texto?.mode ?? 'sin-pista',
              frase: cue instanceof VTTCue ? cue.text : '',
            }
          }),
        { timeout: 10_000 },
      )
      .toEqual({ modo: 'showing', frase: 'Subtítulo de prueba' })
  })

  /**
   * El botón de reproducir mide lo mismo en los dos estados.
   *
   * El botón medía lo que medía su rótulo —y «Pausa» no ocupa lo que
   * «Reproducir»—: al pausar encogía y los mandos de al lado se corrían. Ahora el
   * mando lleva un dibujo y mide lo que fija el token; lo que se mide aquí es que
   * eso sea verdad en la caja de verdad —el único sitio donde un ancho existe— y
   * que el mando de al lado no se mueva.
   */
  test('el botón de reproducir no cambia de tamaño al pausar', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('video')).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    /** El ancho de la caja de un mando, por su nombre. */
    const anchoDe = async (nombre: string): Promise<number> => {
      const caja = await page.getByRole('button', { name: nombre }).boundingBox()

      expect(caja, nombre).not.toBeNull()

      return caja?.width ?? 0
    }

    const vecino = page.getByRole('button', { name: 'Retroceder 10 segundos' })
    const antes = await vecino.boundingBox()

    const enPausa = await anchoDe('Reproducir')

    await page.getByRole('button', { name: 'Reproducir' }).click()
    const reproduciendo = await anchoDe('Pausar')

    expect(enPausa).toBeGreaterThan(0)
    // Un píxel de holgura, y no más: la caja la devuelve el navegador con la
    // transformación del ratón encima, y ahí cabe un decimal de pintado. El salto
    // que esto mide eran decenas de píxeles.
    expect(Math.abs(reproduciendo - enPausa)).toBeLessThan(1)

    // Y el mando de al lado no se ha movido: es el salto que se veía.
    const despues = await vecino.boundingBox()
    expect(Math.abs((despues?.x ?? 0) - (antes?.x ?? 0))).toBeLessThan(1)

    // Se vuelve a pausar: el ancho no puede recuperarse sólo en un sentido.
    await page.getByRole('button', { name: 'Pausar' }).click()
    expect(Math.abs((await anchoDe('Reproducir')) - enPausa)).toBeLessThan(1)

    // El silencio lleva el mismo arreglo, y el nombre del otro estado es más
    // largo: el ancho no puede depender de cuál de los dos se anuncie.
    const silencio = await anchoDe('Silenciar')
    await page.getByRole('button', { name: 'Silenciar' }).click()
    expect(Math.abs((await anchoDe('Activar sonido')) - silencio)).toBeLessThan(1)
  })

  /**
   * El clic sobre la imagen.
   *
   * Un `<video>` sin `controls` no trae gesto ninguno: hasta ahora la imagen era
   * un cuadro que no respondía al ratón y había que bajar a los botones. Aquí se
   * mide contra el elemento de verdad, que es lo único que dice si el clic
   * pausó.
   */
  test('el clic en la imagen pausa y reanuda', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.paused))
      .toBe(false)

    await video.click()

    // El clic no pausa en el acto: espera a ver si el segundo clic lo convierte
    // en un doble. Esta comprobación es la que mide la espera; sin ella, el gesto
    // se ejecutaría al momento y un doble clic pausaría además de cambiar de
    // pantalla.
    await page.waitForTimeout(100)
    expect(await video.evaluate((e: HTMLVideoElement) => e.paused)).toBe(false)

    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.paused))
      .toBe(true)

    await video.click()
    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.paused))
      .toBe(false)
  })

  /**
   * El doble clic, la pantalla completa y la vuelta.
   *
   * El navegador manda dos clics antes del `dblclick`, así que se mide además que
   * la reproducción quede donde estaba: dos `toggle` seguidos se anulan, y sin
   * esta comprobación un temporizador mal puesto pasaría inadvertido.
   */
  test('el doble clic pone la pantalla completa sin cambiar la reproducción', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.paused))
      .toBe(false)

    await video.dblclick()

    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement !== null))
      .toBe(true)
    expect(await video.evaluate((e: HTMLVideoElement) => e.paused)).toBe(false)

    // El mismo gesto la quita: dentro de la pantalla completa no hay más mandos
    // que la propia imagen, y sin la vuelta el doble clic no salía de ahí.
    //
    // La salida se cuenta, no sólo se mira: al recibir un segundo
    // `requestFullscreen` el Chromium sin pantalla sale de la pantalla completa
    // por su cuenta, así que el resultado se ve igual con la rama de salida y sin
    // ella. Lo que sí distingue una implementación de la otra es que se **pida**
    // salir, y eso es lo que se cuenta aquí.
    await page.evaluate(() => {
      const original = document.exitFullscreen.bind(document)

      document.documentElement.dataset.salidas = '0'
      document.exitFullscreen = () => {
        const salidas = Number(document.documentElement.dataset.salidas ?? '0') + 1

        document.documentElement.dataset.salidas = String(salidas)

        return original()
      }
    })

    await video.dblclick()
    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement !== null))
      .toBe(false)
    await expect
      .poll(async () => await page.evaluate(() => document.documentElement.dataset.salidas))
      .not.toBe('0')
  })

  /**
   * Los mandos, dentro de la pantalla completa.
   *
   * El navegador pinta **sólo** el elemento que se pone a pantalla completa: todo
   * lo que quede fuera de él desaparece. Si el elemento es el marco del video, la
   * barra y su fila de botones se van con ella, y no queda forma de pausar,
   * saltar ni —lo peor— volver. Se mide lo que se ve y se pulsa, no que el
   * atributo esté puesto.
   */
  test('en pantalla completa siguen los mandos y el botón de salir', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('video')).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Pantalla completa' }).click()
    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement !== null))
      .toBe(true)

    // La caja que se lleva la pantalla es la raíz de la aplicación, que no se
    // desmonta al cambiar de episodio. Dentro van el escenario —marco y mandos—
    // con el reparto del modo extendido: el video se queda el alto que sobra y
    // los mandos se apoyan en el borde.
    expect(
      await page.evaluate(() => document.fullscreenElement?.id),
      'la raíz es el elemento a pantalla completa',
    ).toBe('root')
    expect(
      await page.evaluate(
        () => document.fullscreenElement?.querySelector('.player__stage') !== null,
      ),
      'el escenario va dentro del elemento a pantalla completa',
    ).toBe(true)
    expect(
      await page.evaluate(
        () => document.fullscreenElement?.querySelector('.player__controls') !== null,
      ),
      'los mandos van dentro del elemento a pantalla completa',
    ).toBe(true)

    // Lo que se ve y se puede usar: la barra, los saltos, el volumen, los
    // ajustes y la salida. El mando de salir es el que impide quedarse encerrado
    // sin `Esc` —o en un teléfono, donde `Esc` no existe—.
    await expect(page.locator('.player__seek .player__range')).toBeVisible()
    await expect(page.locator('.player__seek .player__range')).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Retroceder 10 segundos' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Adelantar 10 segundos' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Silenciar' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ajustes' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Salir de pantalla completa' })).toBeVisible()

    // Y el mando de salir hace su trabajo desde dentro.
    await page.getByRole('button', { name: 'Salir de pantalla completa' }).click()
    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement !== null))
      .toBe(false)
  })

  /**
   * Los mandos se esconden solos mientras reproduce.
   *
   * Tres segundos sin tocar nada y la banda desaparece: encima del video es
   * ruido. En pausa no se esconden nunca —el fotograma quieto no se tapa y los
   * mandos son lo único que se puede hacer— y con el puntero encima vuelven. Se
   * mide la opacidad calculada, que es lo que distingue «escondido» de «fuera del
   * documento»: con `display: none` el foco del teclado se perdería.
   */
  test('los mandos se esconden mientras reproduce y vuelven con el puntero', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const mandos = page.locator('.player__controls')

    // En pausa, quietos: más de lo que dura el temporizador y siguen ahí.
    await page.waitForTimeout(3500)
    await expect(mandos).toHaveCSS('opacity', '1')

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    // El clic deja el foco en el mando. Con el puntero ese foco ya no sujeta la
    // banda —la regla es `:focus-visible`—, pero se retira igualmente para medir
    // el temporizador sin depender de cómo trate el navegador el foco del clic.
    await page.evaluate(() => {
      const activo = document.activeElement
      if (activo instanceof HTMLElement) activo.blur()
    })

    await expect(mandos).toHaveCSS('opacity', '0', { timeout: 15_000 })

    // Y vuelven con el puntero sobre el marco, sin tocar nada más.
    await page.locator('.player__stage').hover()
    await expect(mandos).toHaveCSS('opacity', '1')

    // Con el foco del teclado dentro no se esconden ni aunque pase el tiempo:
    // esconderle el mando enfocado a quien navega con el teclado es dejarlo
    // pulsando a ciegas. Se llega con `Tab`, que es lo que enciende
    // `:focus-visible`; `.focus()` no lo haría y mediría otra cosa.
    await tabularHasta(page, page.getByRole('button', { name: 'Pausar' }))
    await page.waitForTimeout(3500)
    await expect(mandos).toHaveCSS('opacity', '1')
  })

  /**
   * La barra de volumen sólo aparece cuando se va a usar.
   *
   * Es un mando que se toca de vez en cuando y ocupaba el ancho de tres botones
   * todo el rato. Se mide con el puntero **fuera** y **dentro**: si el CSS la
   * dejara siempre visible, la primera comprobación fallaría.
   */
  test('la barra de volumen aparece al pasar el puntero por su grupo', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const barra = page.locator('.player__slider')

    await page.mouse.move(0, 0)
    await expect(barra).toHaveCSS('opacity', '0')

    await page.getByRole('button', { name: 'Silenciar' }).hover()
    await expect(barra).toHaveCSS('opacity', '1')
  })

  /**
   * La barra de volumen.
   *
   * Se mide el volumen del elemento y no el del estado: es el elemento quien
   * suena. Y se mide que subirlo con el silencio puesto devuelve el sonido,
   * porque una barra que se arrastra sin que pase nada se lee como rota.
   */
  test('la barra de volumen cambia el volumen del elemento', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    const barra = page.getByRole('slider', { name: 'Volumen' })
    await barra.fill('40')
    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.volume))
      .toBeCloseTo(0.4, 2)

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await expect.poll(async () => await video.evaluate((e: HTMLVideoElement) => e.muted)).toBe(true)

    await barra.fill('70')
    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.volume))
      .toBeCloseTo(0.7, 2)
    await expect
      .poll(async () => await video.evaluate((e: HTMLVideoElement) => e.muted))
      .toBe(false)
  })

  /**
   * La pestaña y el encabezado dicen qué se está viendo.
   *
   * La dirección del reproductor sólo lleva la referencia del episodio, así que
   * el nombre del título se pide aparte. Sin él, la pestaña de un episodio se
   * llamaba igual que la aplicación entera y no había forma de distinguirla de
   * las otras tres fichas abiertas.
   */
  test('la pestaña y el encabezado nombran el título y el episodio', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page).toHaveTitle('Aurora Nocturna · Episodio 3 · RoNa', { timeout: 15_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Aurora Nocturna' })).toBeVisible()
    // El episodio, en una sola línea: el número, el lugar que ocupa de cuántos.
    await expect(page.locator('.watch__episode')).toHaveText('Episodio 3 de 12')
  })

  /**
   * La vuelta a la ficha.
   *
   * La cabecera de la aplicación lleva a la home, no al título, así que la
   * pantalla de reproducción era un callejón sin salida: la única vuelta era el
   * botón de atrás del navegador, que a pantalla completa no se ve. Aquí se mide
   * lo que no mide la prueba del componente: que el enlace navega sin recargar y
   * que aterriza en la ficha del título que se estaba viendo.
   */
  test('vuelve a la ficha del título sin recargar la página', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await page.getByRole('link', { name: 'Volver a la ficha' }).click()

    await expect(page).toHaveURL('/anime/fixture/aurora-nocturna')
    await expect(page.getByRole('heading', { level: 1, name: 'Aurora Nocturna' })).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.locator('.episodes li')).toHaveCount(12, { timeout: 15_000 })
  })

  /**
   * El mismo borde para todo.
   *
   * El título llegaba hasta el ancho de la página y el video se quedaba en los
   * 960 px de su propio máximo: dos sangrías para la misma pantalla y un hueco
   * vacío a la derecha del video. Aquí se mide lo que se ve: que el encabezado,
   * el reproductor y la fila de mandos empiezan en la misma vertical.
   */
  test('el encabezado, el reproductor y los mandos comparten el borde izquierdo', async ({
    page,
  }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('video')).toBeVisible({ timeout: 10_000 })
    await expect(page.locator('.watch__nav')).toBeVisible()

    const izquierdas = await Promise.all(
      ['.watch__head h1', '.player', '.watch__nav'].map(async (selector) => {
        const caja = await page.locator(selector).boundingBox()

        return caja?.x
      }),
    )

    const referencia = izquierdas[0]
    expect(referencia).toBeDefined()

    for (const izquierda of izquierdas) {
      expect(izquierda).toBeDefined()
      expect(Math.abs((izquierda ?? 0) - (referencia ?? 0))).toBeLessThanOrEqual(1)
    }
  })

  /**
   * Los mandos del encabezado no caen sobre el vídeo.
   *
   * El botón de descarga apilaba su selector de audio encima —112 px de alto—
   * sobre un encabezado de 80: el bloque se derramaba sobre el vídeo porque el
   * ancla no reserva su hueco. Se mide lo que se ve: el borde inferior de los
   * mandos no pasa del inicio del reproductor.
   */
  test('los mandos del encabezado se quedan en el encabezado', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('video')).toBeVisible({ timeout: 10_000 })

    const acciones = await page.locator('.watch__actions').boundingBox()
    const reproductor = await page.locator('.player').boundingBox()

    expect(acciones).not.toBeNull()
    expect(reproductor).not.toBeNull()
    expect((acciones?.y ?? 0) + (acciones?.height ?? 0)).toBeLessThanOrEqual(
      (reproductor?.y ?? 0) + 1,
    )
  })

  /**
   * El botón grande y la barra de progreso por capas.
   *
   * Lo que se mide aquí no lo puede medir una prueba de marcado: el overlay sólo
   * aparece cuando el medio ya trajo metadatos y, sobre todo, que el dibujo **no
   * se coma el clic** —el gesto es del video entero— es una propiedad del
   * puntero, no del HTML.
   */
  test('en pausa se ve el botón grande y el clic sigue siendo del video', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const grande = page.locator('.player__play-icon')
    await expect(grande).toBeVisible()
    // Debajo del dibujo está el video: el clic llega al elemento, que es quien
    // reproduce. Si el overlay recibiera el puntero, el clic en la imagen
    // fallaría por «elemento tapado» en vez de por el gesto.
    const overlay = grande.locator('..')
    expect(await overlay.evaluate((elemento) => getComputedStyle(elemento).pointerEvents)).toBe(
      'none',
    )

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await expect(grande).toHaveCount(0, { timeout: 10_000 })
  })

  /**
   * La barra, con el búfer debajo y el tiempo encima del puntero.
   *
   * El búfer es la capa que distingue una pausa de red del final del episodio, y
   * el globo es lo que hace que se pueda apuntar a un segundo concreto: sin él se
   * arrastra a ciegas.
   */
  test('la barra enseña el búfer y el tiempo bajo el puntero', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    // Se reproduce un momento: con `preload="metadata"` el elemento no trae datos
    // de más hasta que alguien le da a reproducir, y un búfer de cero no dice
    // nada de la capa que lo pinta.
    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    const anchura = async (selector: string): Promise<number> =>
      await page.locator(selector).evaluate((elemento) => elemento.getBoundingClientRect().width)

    await expect
      .poll(async () => await anchura('.player__buffer'), { timeout: 10_000 })
      .toBeGreaterThan(0)

    // Y no cualquier anchura: la proporción que se pinta es la que el elemento
    // tiene en búfer. Una capa que midiera siempre lo mismo pasaría la
    // comprobación anterior y no mediría nada.
    const delElemento = await video.evaluate((elemento: HTMLVideoElement) => {
      const tramos = elemento.buffered

      return tramos.length === 0 || elemento.duration <= 0
        ? 0
        : tramos.end(tramos.length - 1) / elemento.duration
    })
    const pintada = (await anchura('.player__buffer')) / (await anchura('.player__track'))

    expect(Math.abs(pintada - delElemento)).toBeLessThan(0.05)

    await page.locator('.player__seek').hover({ position: { x: 60, y: 12 } })

    const globo = page.locator('.player__tooltip')
    await expect(globo).toBeVisible()
    await expect(globo).toHaveText(/^\d+:\d{2}$/)

    await page.mouse.move(0, 0)
    await expect(globo).toHaveCount(0)
  })

  /**
   * La espera, encima del video.
   *
   * El estado de «cargando» se cubre en la prueba del componente, que lo pilla en
   * el primer render. Lo que sólo se puede medir aquí es la **otra** espera: la
   * que empieza a mitad de reproducción, cuando el elemento se queda sin datos.
   * Se provoca desde la página porque es un evento del elemento y no algo que se
   * pueda pedir por la interfaz; lo que se mide es nuestro oído, no el evento.
   */
  test('la espera a mitad se dice encima del video, y se va al volver', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    // La barra se habilita con la duración, que es la señal de que el elemento ya
    // trajo los metadatos: hasta ahí el cartel es el de «cargando». Se nombra la
    // barra del tiempo y no `.player__range` a secas: el volumen comparte esa
    // clase desde que tiene su mando, y el localizador quedaría ambiguo.
    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const espera = page.locator('.player__wait')
    await expect(espera).toHaveCount(0)

    await video.evaluate((elemento) => elemento.dispatchEvent(new Event('waiting')))
    await expect(espera).toBeVisible()
    await expect(espera).toContainText(/búfer/i)

    await video.evaluate((elemento) => elemento.dispatchEvent(new Event('playing')))
    await expect(espera).toHaveCount(0)
  })

  /**
   * La pantalla de reproducción no es texto que se copia.
   *
   * Se mide el valor **calculado** en un rótulo y no la regla escrita: lo que
   * importa es que la herencia llegue al hijo, que es donde estaba el texto que
   * se seleccionaba al arrastrar por encima.
   */
  test('la pantalla de reproducción no se selecciona', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%232')

    const posicion = page.locator('.watch__episode')
    await expect(posicion).toHaveText('Episodio 2 de 12')

    expect(await posicion.evaluate((elemento) => getComputedStyle(elemento).userSelect)).toBe(
      'none',
    )
  })

  /**
   * Las flechas de episodio.
   *
   * Se entra por la ficha y no por una dirección escrita a mano: el camino que
   * hace cualquiera es elegir el episodio en la lista, y ahí es donde importa que
   * la flecha apunte al de al lado y no a otro sitio.
   */
  test('las flechas pasan al episodio siguiente y al anterior', async ({ page }) => {
    await entrar(page)
    await page.goto('/anime/fixture/aurora-nocturna')

    const lista = page.locator('.episodes li')
    await expect(lista).toHaveCount(12, { timeout: 15_000 })

    // El segundo episodio: así hay flecha en los dos sentidos.
    await lista.nth(1).getByRole('link').click()
    await expect(page).toHaveURL(/aurora-nocturna%232/)

    // Y debajo del video, dónde se está: sin esto, dos botones en los extremos de
    // una fila vacía no dicen ni el episodio ni cuántos quedan.
    await expect(page.locator('.watch__episode')).toHaveText('Episodio 2 de 12')

    await page.getByRole('link', { name: 'Episodio siguiente' }).click()
    await expect(page).toHaveURL(/aurora-nocturna%233/)
    await expect(page.locator('.watch__episode')).toHaveText('Episodio 3 de 12')

    await page.getByRole('link', { name: 'Episodio anterior' }).click()
    await expect(page).toHaveURL(/aurora-nocturna%232/)
  })

  test('en el primer y el último episodio la flecha está, apagada y explicada', async ({
    page,
  }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%231')

    // El primero: hay un solo enlace de episodio, el del siguiente.
    const enlaces = page.locator('a.watch__nav-link')
    await expect(enlaces).toHaveCount(1)
    await expect(enlaces).toHaveAttribute('href', /aurora-nocturna%232/)
    await expect(page.locator('.watch__episode')).toHaveText('Episodio 1 de 12')

    // El anterior existe como hueco apagado, y dice por qué no lleva a ninguna
    // parte: sin eso, una flecha muerta se lee como un fallo de la aplicación.
    // No es un enlace y no se anuncia como tal: ahí no se puede pulsar. Lo que lo
    // dice es el `aria-disabled` y la opacidad, no un borde discontinuo: el
    // punteado se leía como un mando a medio dibujar.
    const anterior = page.locator('.watch__nav-off', { hasText: 'Anterior' })
    await expect(anterior).toHaveAttribute('title', /primer episodio/)
    await expect(anterior).toHaveAttribute('aria-disabled', 'true')
    await expect(anterior).toHaveCSS('border-style', 'solid')
    const opacidad = await anterior.evaluate((elemento) => getComputedStyle(elemento).opacity)
    expect(Number(opacidad)).toBeLessThan(1)
    await expect(page.getByRole('link', { name: 'Episodio anterior' })).toHaveCount(0)

    await page.goto('/watch/fixture/aurora-nocturna%2312')

    // El último: al revés.
    const enlacesFinal = page.locator('a.watch__nav-link')
    await expect(enlacesFinal).toHaveCount(1)
    await expect(enlacesFinal).toHaveAttribute('href', /aurora-nocturna%2311/)

    const siguiente = page.locator('.watch__nav-off', { hasText: 'Siguiente' })
    await expect(siguiente).toHaveAttribute('title', /último episodio/)
    await expect(siguiente).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByRole('link', { name: 'Episodio siguiente' })).toHaveCount(0)
  })

  test('el modo con el que se está viendo viaja al episodio de al lado', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%232?mode=dub')

    await page.getByRole('link', { name: 'Episodio siguiente' }).click()

    await expect(page).toHaveURL(/aurora-nocturna%233\?mode=dub/)
  })

  /**
   * El menú de ajustes.
   *
   * Lo que se mide es el ciclo entero del popover, que es donde se rompe: se
   * abre con su mando —y el mando lo dice con `aria-expanded`—, se cierra con
   * `Esc` **devolviendo el foco a donde estaba** y también con un clic fuera, que
   * es lo que hace la mano cuando se cansa de él.
   */
  test('el menú de ajustes se abre, se cierra con Esc y con un clic fuera', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const abrir = page.getByRole('button', { name: 'Ajustes' })
    const menu = page.locator('.player__menu')

    await expect(abrir).toHaveAttribute('aria-expanded', 'false')
    // El menú sigue en el documento para poder animar la salida; lo que se mide
    // es que cerrado no se ve y no está en el árbol accesible: `inert` y
    // `aria-hidden` lo sacan de los dos.
    await expect(menu).toBeHidden()
    await expect(menu).toHaveAttribute('aria-hidden', 'true')
    await expect(page.getByRole('dialog', { name: 'Ajustes' })).toHaveCount(0)

    await abrir.click()
    await expect(menu).toBeVisible()
    await expect(abrir).toHaveAttribute('aria-expanded', 'true')

    // El contenido cabe a lo ancho: nada se sale de la caja del menú y no hay
    // desplazamiento horizontal. (El conmutador de audio que motivó esta medida
    // se fue a la fila con T403; lo que se mide es el menú que queda.)
    const medidas = await menu.evaluate((nodo) => ({
      scrollWidth: nodo.scrollWidth,
      clientWidth: nodo.clientWidth,
      scrollHeight: nodo.scrollHeight,
      clientHeight: nodo.clientHeight,
    }))
    expect(medidas.scrollWidth).toBe(medidas.clientWidth)

    const cajaMenu = await menu.boundingBox()
    const cajaVelocidad = await menu.locator('.player__menu-list--velocidad').boundingBox()
    expect(cajaVelocidad).not.toBeNull()
    expect((cajaVelocidad?.x ?? 0) + (cajaVelocidad?.width ?? 0)).toBeLessThanOrEqual(
      (cajaMenu?.x ?? 0) + (cajaMenu?.width ?? 0),
    )

    // El menú puede desplazarse —creció con la velocidad y los ajustes—, pero lo
    // que se toca al abrirlo tiene que verse **sin desplazar**: la velocidad, que
    // es lo primero. Antes se medía el alto total y eso ya no es cierto con más
    // ajustes; lo que importa es que no quede bajo el pliegue.
    expect((cajaVelocidad?.y ?? 0) + (cajaVelocidad?.height ?? 0)).toBeLessThanOrEqual(
      (cajaMenu?.y ?? 0) + (cajaMenu?.height ?? 0) + 1,
    )

    // Y la reproducción automática ya no vive aquí: se toca en la fila de mandos
    // y su mando sigue a la vista con el menú abierto.
    await expect(menu.getByRole('button', { name: 'Reproducción automática' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Reproducción automática' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(menu).toHaveAttribute('aria-hidden', 'true')
    // El foco vuelve al mando que lo abrió: sin eso, quien navega con el teclado
    // se queda en el `body` y tiene que empezar la página desde arriba.
    await expect(abrir).toBeFocused()

    await abrir.click()
    await expect(menu).toBeVisible()
    await page.locator('video').click({ position: { x: 40, y: 40 }, force: true })
    await expect(menu).toBeHidden()
  })

  /**
   * El audio se cambia desde el menú y desde la fila, y es el mismo estado.
   *
   * El control está en los dos sitios a propósito —en la fila porque se cambia a
   * menudo, en el menú porque es donde se busca—, así que lo que hay que medir es
   * que las dos copias escriban en el mismo sitio: al pulsar la del menú, la de
   * la fila queda marcada y se pide **otro stream** al servidor.
   */
  /**
   * El audio se cambia desde la fila y pide el otro stream.
   *
   * El selector del menú se retiró (T403: era el mismo ajuste con dos nombres y
   * dos estados), así que la comprobación de que los dos caminos dicen lo mismo
   * no tiene segundo camino: queda el de la fila, que es el que manda el modo a
   * la resolución.
   */
  test('cambiar el audio pide el otro stream', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const fila = page.locator('.watch__nav')

    await expect(fila.getByRole('button', { name: 'Subtitulado' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const peticion = page.waitForRequest(
      (solicitud) =>
        solicitud.url().includes('/api/stream/resolve') &&
        (solicitud.postData() ?? '').includes('"mode":"dub"'),
    )

    await fila.getByRole('button', { name: 'Doblado' }).click()
    await peticion

    await expect(fila.getByRole('button', { name: 'Doblado' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      page.locator('.player__menu').getByRole('button', { name: 'Doblado' }),
    ).toHaveCount(0)
  })

  /**
   * La descarga baja exactamente lo que suena.
   *
   * El encabezado tenía un segundo selector de audio, con su propio estado, al
   * lado del de la fila: al cambiar uno, el otro se quedaba con el valor viejo y
   * «Descargar» bajaba el modo contrario. Se comprueba que fuera del menú sólo
   * queda un selector y que su elección es la que viaja en el alta.
   */
  test('el audio de la fila es el único y manda en la descarga', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    // El menú de ajustes vive montado y oculto; el único selector a la vista es
    // el de la fila. El del encabezado era un tercero y ya no existe.
    await expect(page.locator('.audio-switch:visible')).toHaveCount(1)

    const fila = page.locator('.watch__nav')
    await fila.getByRole('button', { name: 'Doblado' }).click()
    await expect(fila.getByRole('button', { name: 'Doblado' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // La descarga no sale a la red: lo que se mide es el cuerpo del alta.
    await page.route('**/api/downloads', (ruta) => ruta.fulfill({ status: 201, json: { id: 1 } }))
    const alta = page.waitForRequest(
      (solicitud) =>
        new URL(solicitud.url()).pathname === '/api/downloads' && solicitud.method() === 'POST',
    )

    await page.getByRole('button', { name: 'Descargar' }).click()

    expect(JSON.parse((await alta).postData() ?? '{}')).toMatchObject({ mode: 'dub' })
  })

  /**
   * La ayuda del teclado, en un diálogo.
   *
   * Estaba siempre a la vista, en tres filas debajo del video, para algo que se
   * mira una vez. Se abre con `?` —el atajo que todo el mundo prueba— y se cierra
   * con `Esc`, que lo pone el navegador por ser un `<dialog>` nativo.
   */
  test('la ayuda del teclado se abre con «?» y se cierra con Esc', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const ayuda = page.locator('.player__dialog')
    await expect(ayuda).not.toBeVisible()

    await page.keyboard.press('?')
    await expect(ayuda).toBeVisible()
    await expect(ayuda).toContainText('Pausa y reanudar')

    await page.keyboard.press('Escape')
    await expect(ayuda).not.toBeVisible()
  })

  /**
   * El estado se anuncia sin reescribirse con el reloj.
   *
   * Es la diferencia entre una región `aria-live` que sirve y una que no: si el
   * texto cambiara en cada `timeupdate` —cuatro veces por segundo—, un lector de
   * pantalla no dejaría oír nada más. Se mide que el reloj avanza y el anuncio no,
   * y que al pausar sí se rehace con la posición del momento.
   */
  test('el anuncio no se reescribe en cada segundo', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const video = page.locator('video')
    const estado = page.locator('.player [aria-live="polite"]')

    const antes = await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime)

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await expect(estado).toContainText('Reproduciendo')

    const anuncio = await estado.textContent()
    await page.waitForTimeout(2500)

    // El reloj se movió…
    expect(
      await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime),
    ).toBeGreaterThan(antes)
    // …y el anuncio sigue diciendo lo mismo, que es de lo que se trata.
    expect(await estado.textContent()).toBe(anuncio)

    // Y al parar sí cuenta dónde quedó.
    await page.getByRole('button', { name: 'Pausar' }).click()
    await expect(estado).toContainText('En pausa')
    expect(await estado.textContent()).not.toBe(anuncio)
  })

  /**
   * El texto secundario no baja de 13 px.
   *
   * Se mide el tamaño **calculado**, no la regla escrita: lo que importa es lo que
   * el navegador pinta. La lista son los textos que no son un botón ni un titular,
   * que es donde estaban los 10 y 11 px en gris sobre negro.
   */
  test('el texto secundario se lee: 13 px o más', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('.watch__episode')).toHaveText('Episodio 3 de 12')

    // Los atajos viven en el diálogo: se abre para poder medirlos.
    await page.keyboard.press('?')
    await expect(page.locator('.player__dialog')).toBeVisible()

    const tamanos = await page.evaluate(() =>
      [
        '.watch__back',
        '.watch__episode',
        '.watch__nav-link',
        '.audio-switch__option',
        '.player__time',
        '.player__key-does',
        '.player__key-cap',
      ].map((selector) => {
        const elemento = document.querySelector(selector)

        return {
          selector,
          px: elemento === null ? 0 : Number.parseFloat(getComputedStyle(elemento).fontSize),
        }
      }),
    )

    for (const { selector, px } of tamanos) {
      expect(px, selector).toBeGreaterThanOrEqual(13)
    }
  })

  /**
   * El foco se ve.
   *
   * Se recorre con el tabulador —y no con `focus()`— porque el anillo es de
   * `:focus-visible`, que es justo lo que distingue haber llegado con el teclado
   * de haber hecho clic. Sin anillo, quien navega con el teclado no sabe dónde
   * está.
   */
  test('los mandos enseñan el anillo de foco al llegar con el teclado', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const mando = page.getByRole('button', { name: 'Reproducir' })

    for (let intento = 0; intento < 15; intento++) {
      if (await mando.evaluate((elemento) => elemento === document.activeElement)) break

      await page.keyboard.press('Tab')
    }

    expect(await mando.evaluate((elemento) => elemento === document.activeElement)).toBe(true)

    const anillo = await mando.evaluate((elemento) => {
      const estilo = getComputedStyle(elemento)

      return {
        ancho: Number.parseFloat(estilo.outlineWidth),
        estilo: estilo.outlineStyle,
        separacion: Number.parseFloat(estilo.outlineOffset),
      }
    })

    expect(anillo.estilo).not.toBe('none')
    expect(anillo.ancho).toBeGreaterThanOrEqual(2)
    expect(anillo.ancho).toBeLessThanOrEqual(3)
    expect(anillo.separacion).toBeGreaterThanOrEqual(1)
  })

  /**
   * `Enter` y `Espacio` son del mando que tiene el foco.
   *
   * El reproductor escucha en la ventana; sin el guardián, las dos teclas se
   * convertían en `toggle` y ni «Ajustes» ni «Reproducir ahora» ni la lista se
   * podían activar con el teclado. Se mide en un botón y en un enlace.
   */
  test('Enter activa el mando enfocado y no el reproductor', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const ajustes = page.getByRole('button', { name: 'Ajustes' })
    await ajustes.focus()
    await page.keyboard.press('Enter')

    await expect(page.locator('.player__menu')).toBeVisible()
    await expect(ajustes).toHaveAttribute('aria-expanded', 'true')

    await page.keyboard.press('Escape')

    const siguiente = page.getByRole('link', { name: 'Episodio siguiente' })
    await siguiente.focus()
    await page.keyboard.press('Enter')

    await expect(page).toHaveURL(/aurora-nocturna%234/)
  })

  /**
   * El visionado queda registrado con su **duración**, una sola vez por episodio
   * y con el segundo donde se dejó.
   *
   * Tres cosas que se miden aquí porque sólo se ven con el navegador de por medio:
   *
   * - La duración: el servidor calcula con la posición y la duración la proporción
   *   vista, y descarta lo que no llega al 2 %. Sin duración, todo valía cero y la
   *   fila se quedaba vacía. La pantalla mandaba la posición y un cero.
   * - Una tarjeta por episodio: cada reproducción abre su propia fila, así que
   *   volver a abrir el episodio pintaba la misma tarjeta repetida.
   * - Y la tarjeta **continúa**: el enlace lleva el segundo, y el video arranca
   *   ahí en vez de en el principio.
   *
   * Se entra por la ficha y no por una dirección escrita a mano: el visionado se
   * registra contra el **episodio**, y sólo la lista de la ficha da una
   * referencia de episodio con su número. Con la del título a secas, el alta
   * responde 404 y no queda nada que continuar.
   */
  test('lo visto a medias aparece en «continuar viendo», sin duplicarse y por donde se dejó', async ({
    page,
  }) => {
    await entrar(page)
    await page.goto('/anime/fixture/aurora-nocturna')

    const lista = page.locator('.episodes li')
    await expect(lista).toHaveCount(12, { timeout: 15_000 })
    await lista.first().getByRole('link').click()

    const video = page.locator('video')
    await expect(video).toBeVisible({ timeout: 10_000 })
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(2000)
    await page.getByRole('button', { name: 'Pausar' }).click()

    // Otra vuelta al mismo episodio: es lo que abría una segunda fila y pintaba
    // la misma tarjeta dos veces en la home.
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Pausar' }).click()

    interface Reciente {
      durationS: number
      positionS: number
      episodeRef: { providerId: string; value: string }
    }

    const recientes = async (): Promise<{ items: Reciente[] }> =>
      (await (await page.request.get('/api/watch/recent')).json()) as {
        items: Reciente[]
      }

    await expect
      .poll(async () => (await recientes()).items.length, { timeout: 10_000 })
      .toBeGreaterThan(0)

    // Otras pruebas del mismo archivo dejan su visionado en la base compartida
    // del arnés; «sin duplicarse» se mide sobre el episodio que abre este test.
    const items = (await recientes()).items.filter(
      (reciente) => reciente.episodeRef.value === 'aurora-nocturna#1',
    )
    const item = items[0]

    expect(items).toHaveLength(1)
    // La duración es lo que faltaba: con cero, la fila descarta el visionado.
    expect(item?.durationS).toBeGreaterThan(0)
    expect(item?.positionS).toBeGreaterThan(0)

    // En la home, la pieza con su barra, y la sección **la primera**: es lo único
    // de la página que retoma algo a medias.
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Continuar viendo' })).toBeVisible()
    await expect(page.getByText('Nada a medias')).toHaveCount(0)
    expect((await page.locator('.nota__titulo').allTextContents())[0]).toBe('Continuar viendo')

    const fila = page.locator('.seccion').filter({ hasText: 'Continuar viendo' })
    // `.first()`: la base compartida del arnés puede tener más de un episodio a
    // medias de otras pruebas del archivo; lo que se mide es que la pieza lleva
    // su barra y su título.
    await expect(fila.locator('progress').first()).toBeVisible()
    await expect(fila.locator('.pz__titulo').first()).toHaveText('Aurora Nocturna')

    // Y la pieza continúa el episodio: el enlace lleva el segundo y el video
    // arranca ahí, no en el cero.
    await fila.locator('.pz__enlace').first().click()
    await expect(page).toHaveURL(/at=/)

    const reanudado = page.locator('video')
    await expect(reanudado).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })
    await expect
      .poll(
        async () => await reanudado.evaluate((elemento: HTMLVideoElement) => elemento.currentTime),
        {
          timeout: 10_000,
        },
      )
      .toBeGreaterThan((item?.positionS ?? 0) - 1)
  })

  /**
   * La presencia se manda pocas veces y no se borra sola.
   *
   * El efecto de desmontaje del registro del visionado llevaba en las
   * dependencias una función que cambiaba de identidad en cada render: React
   * ejecutaba la limpieza en cada `timeupdate`, y con ella un
   * `DELETE /api/presence` y un `PATCH` del visionado. Lo que se mide es lo que
   * se veía en la pestaña de red: al reproducir tres segundos no puede salir ni
   * un borrado, y como mucho dos envíos —el de empezar y el de la duración, si
   * aún no se conocía—.
   */
  test('la presencia no se borra sola mientras se reproduce', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const metodos: string[] = []
    page.on('request', (solicitud) => {
      if (new URL(solicitud.url()).pathname === '/api/presence') {
        metodos.push(solicitud.method())
      }
    })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(3000)

    expect(metodos.filter((metodo) => metodo === 'DELETE')).toHaveLength(0)
    expect(metodos.filter((metodo) => metodo === 'PUT').length).toBeLessThanOrEqual(2)
  })

  /**
   * Pausar y saltar se mandan en el acto.
   *
   * Lo que se mide es la pestaña de red del reproductor: la pausa y la búsqueda
   * son interacciones, y la foto a Discord no puede esperar al turno periódico
   * —quince segundos— ni al de agrupado —cinco, con el intervalo fijo de antes—,
   * que es lo que dejaba el perfil contando el episodio que ya se había pausado
   * o dejado atrás. La espera es corta a propósito: no se mide «algún día», se
   * mide que no espera.
   */
  test('la pausa y el salto se mandan a la presencia en el acto', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const cuerpos: string[] = []
    page.on('request', (solicitud) => {
      if (new URL(solicitud.url()).pathname === '/api/presence' && solicitud.method() === 'PUT') {
        cuerpos.push(solicitud.postData() ?? '')
      }
    })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(2000)

    const antesDePausar = cuerpos.length
    await page.getByRole('button', { name: 'Pausar' }).click()

    // Un segundo, no los cinco del intervalo de antes ni los quince del turno.
    await page.waitForTimeout(1_000)
    expect(cuerpos.slice(antesDePausar).some((cuerpo) => cuerpo.includes('"paused":true'))).toBe(
      true,
    )

    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(1_000)

    const antesDeSaltar = cuerpos.length
    await page.evaluate(() => {
      const video = document.querySelector('video')
      if (video !== null) video.currentTime = 45
    })

    await page.waitForTimeout(1_000)
    const alSaltar = cuerpos.slice(antesDeSaltar)

    // La búsqueda viaja con la posición de destino y no con la del último aviso
    // del elemento: si viajara esa, Discord seguiría en el minuto viejo.
    expect(alSaltar.some((cuerpo) => /"positionS":4[5-9]/.test(cuerpo))).toBe(true)
  })
})

/**
 * La lista de episodios, el progreso y el paso al siguiente.
 *
 * Las tres cosas son de la pantalla y no del elemento de video, así que se miden
 * con el navegador de por medio: la lista se desplaza, el progreso vive en el
 * almacén del navegador y la tarjeta del siguiente depende de que el episodio
 * termine de verdad.
 */
test.describe('la lista, el progreso y el siguiente', () => {
  /** La clave con la que la pantalla apunta por dónde va el episodio 3. */
  const CLAVE = 'rona:progreso:fixture:aurora-nocturna#3'

  test('la lista marca el episodio actual y cambia de episodio', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    const lista = page.locator('.watch__list')
    await expect(lista.locator('li')).toHaveCount(12, { timeout: 15_000 })

    // El actual, marcado con `aria-current` —no sólo con color— y una sola vez.
    const actual = lista.locator('[aria-current="page"]')
    await expect(actual).toHaveCount(1)
    await expect(actual).toContainText('3')

    await lista.getByRole('link', { name: 'Episodio 5' }).click()

    await expect(page).toHaveURL(/aurora-nocturna%235/)
    await expect(lista.locator('[aria-current="page"]')).toContainText('5')
    await expect(page.locator('.watch__episode')).toHaveText('Episodio 5 de 12')
  })

  /**
   * La columna dice qué episodio se dejó a medias.
   *
   * La lectura de `/watched` es del título y no de la página de episodios: se
   * reproduce un poco el 6, se recarga y su renglón tiene que llevar la marca.
   * Sin la lectura, la lista seguiría sin decir nada aunque el dato esté en la
   * base.
   */
  test('la lista marca el episodio que se dejó a medias', async ({ page }) => {
    await entrar(page)
    await page.goto('/anime/fixture/aurora-nocturna')

    const lista = page.locator('.episodes li')
    await expect(lista).toHaveCount(12, { timeout: 15_000 })
    await lista.nth(5).getByRole('link').click()

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 15_000 })

    // Seis segundos antes de reproducir: dos segundos de reproducción en el
    // arnés avanzan menos de uno y no llegan al 2 % que «continuar viendo»
    // exige; el aserto es de la marca, no de la velocidad del WAV.
    await page.getByRole('slider', { name: 'Posición del video' }).fill('6')
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Pausar' }).click()

    // El visionado se apunta al pausar, y la escritura es asíncrona: sin esperar
    // a que la fila esté en la base, la recarga puede adelantarse y no hay marca
    // que leer. Es el mismo criterio que la prueba de «continuar viendo».
    interface Reciente {
      episodeRef: { value: string }
    }

    const recientes = async (): Promise<{ items: Reciente[] }> =>
      (await (await page.request.get('/api/watch/recent')).json()) as { items: Reciente[] }

    await expect
      .poll(
        async () =>
          (await recientes()).items.some(
            (reciente) => reciente.episodeRef.value === 'aurora-nocturna#6',
          ),
        { timeout: 10_000 },
      )
      .toBe(true)

    await page.reload()

    await expect(page.locator('.watch__list li')).toHaveCount(12, { timeout: 15_000 })

    const fila = page.locator('.watch__list li').nth(5)
    await expect(fila.locator('.watch__list-mark')).toContainText(/%|Visto/, { timeout: 10_000 })
  })

  /**
   * La reanudación se cuenta y se puede rechazar.
   *
   * El video arrancaba en el segundo guardado sin decirlo. El texto vive en la
   * línea del episodio y «Empezar de cero» devuelve el video al principio y
   * retira el aviso.
   */
  test('la reanudación se dice y se puede rechazar', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%239?anime=aurora-nocturna&at=30')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 15_000 })

    const resumen = page.locator('.watch__resume')
    await expect(resumen).toContainText('Continúa en 0:30')

    await page.getByRole('button', { name: 'Empezar de cero' }).click()

    await expect(resumen).toHaveCount(0)
    expect(
      await page.locator('video').evaluate((elemento: HTMLVideoElement) => elemento.currentTime),
    ).toBeLessThan(1)
  })

  /**
   * El progreso se apunta y se recupera.
   *
   * Se salta al segundo 20 con el mando de la barra —el camino de verdad, no una
   * asignación a mano— y se reproduce un momento: lo que se apunta tiene que ser
   * la posición de ahora, y al volver a abrir el episodio el video tiene que
   * arrancar ahí y no en el segundo cero.
   */
  test('apunta por dónde va y vuelve ahí al abrir otra vez', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    const video = page.locator('video')
    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    await page.getByRole('slider', { name: 'Posición del video' }).fill('20')
    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Pausar' }).click()

    /**
     * Lo apuntado, leído del almacén del navegador.
     *
     * El apunte ocurre en el evento de pausa del elemento, así que la primera
     * lectura puede llegar antes que la escritura: se pregunta hasta que esté, que
     * es lo que hace una lectura de verdad y no un `waitForTimeout` a ojo.
     */
    const apuntado = async (): Promise<{ positionS: number; durationS: number }> =>
      await page.evaluate((clave) => {
        const crudo = localStorage.getItem(clave)

        return crudo === null ? { positionS: 0, durationS: 0 } : JSON.parse(crudo)
      }, CLAVE)

    await expect.poll(async () => (await apuntado()).positionS).toBeGreaterThan(20)

    const progreso = await apuntado()
    expect(progreso.durationS).toBeGreaterThan(30)

    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')
    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    // Al reanudar se retroceden unos segundos para tener contexto —lo fija
    // `RETROCESO_REANUDAR_S` en `storage.ts`—, así que lo que se mide es que
    // vuelve cerca de la posición guardada y no al segundo cero.
    const tiempoReanudado = async (): Promise<number> =>
      await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime)

    await expect.poll(tiempoReanudado, { timeout: 10_000 }).toBeGreaterThan(progreso.positionS - 4)
    expect(await tiempoReanudado()).toBeLessThan(progreso.positionS + 1)
  })

  /**
   * Los dos extremos no se reanudan.
   *
   * Un progreso de tres segundos es alguien que abrió el episodio y lo cerró: no
   * lo estaba viendo. Uno del final es un episodio terminado, y lo que toca es el
   * siguiente. En los dos casos se empieza por el principio.
   */
  test('no reanuda lo que se acaba de abrir ni lo que ya está terminado', async ({ page }) => {
    await entrar(page)

    for (const [episodio, positionS] of [
      ['aurora-nocturna#1', 3],
      ['aurora-nocturna#2', 58],
    ] as const) {
      await page.goto(`/watch/fixture/${encodeURIComponent(episodio)}`)
      await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

      await page.evaluate(
        ([clave, segundos]) => {
          localStorage.setItem(clave ?? '', JSON.stringify({ positionS: segundos, durationS: 60 }))
        },
        [`rona:progreso:fixture:${episodio}`, positionS] as const,
      )

      await page.reload()
      await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

      expect(
        await page.locator('video').evaluate((elemento: HTMLVideoElement) => elemento.currentTime),
        episodio,
      ).toBeLessThan(1)
    }
  })

  /**
   * Al terminar, el siguiente con cuenta atrás.
   *
   * Se salta al final en vez de esperar el minuto entero: lo que se mide es lo que
   * pasa **cuando el episodio termina**, y llegar ahí es cosa de la prueba. La
   * tarjeta se puede parar, y pararla deja donde estaba.
   */
  test('al terminar ofrece el siguiente y se puede parar', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    await page.locator('video').evaluate((elemento: HTMLVideoElement) => {
      elemento.currentTime = elemento.duration - 0.3
    })

    const tarjeta = page.locator('.watch__next')
    await expect(tarjeta).toBeVisible({ timeout: 15_000 })
    await expect(tarjeta).toContainText('Siguiente episodio en')

    // La tarjeta vive dentro del marco: la decisión del final no puede nacer
    // fuera de la ventana. Se mide la caja entera, no sólo que exista.
    const caja = await tarjeta.boundingBox()
    const altoDeLaVentana = page.viewportSize()?.height ?? 0
    expect(caja).not.toBeNull()
    expect(caja?.y ?? -1).toBeGreaterThanOrEqual(0)
    expect((caja?.y ?? 0) + (caja?.height ?? 0)).toBeLessThanOrEqual(altoDeLaVentana)

    // Y el final se anuncia una vez, no una vez por segundo.
    await expect(tarjeta.getByRole('status')).toContainText('El episodio terminó')

    await tarjeta.getByRole('button', { name: 'Cancelar' }).click()

    // Cancelar para la cuenta, no borra la salida: la tarjeta sigue sin el
    // botón de cancelar y conserva «Reproducir ahora».
    await expect(tarjeta).toBeVisible()
    await expect(tarjeta.getByRole('button', { name: 'Cancelar' })).toHaveCount(0)
    await expect(tarjeta.getByRole('link', { name: 'Reproducir ahora' })).toBeVisible()
    await expect(page).toHaveURL(/aurora-nocturna%233/)
  })

  /**
   * La vista continua: el capítulo siguiente sin salir ni tocar nada.
   *
   * El salto automático remonta la pantalla del episodio, y con ella el escenario
   * que estaba a pantalla completa: el navegador la perdía al desaparecer el
   * elemento. Se mide lo que se ve: el episodio nuevo sigue a pantalla completa y
   * ya está reproduciendo, sin un segundo gesto.
   */
  test('la vista continua mantiene la pantalla completa y arranca el siguiente', async ({
    page,
  }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    await page.getByRole('button', { name: 'Pantalla completa' }).click()
    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement !== null))
      .toBe(true)

    // Se salta al final: lo que se mide es lo que pasa al terminar el capítulo.
    await page.locator('video').evaluate((elemento: HTMLVideoElement) => {
      elemento.currentTime = elemento.duration - 0.3
    })

    // La cuenta atrás son ocho segundos; el margen es para la carga del stream.
    await expect(page).toHaveURL(/aurora-nocturna%234/, { timeout: 30_000 })

    // La raíz sigue ocupando la pantalla y dentro está el escenario nuevo.
    await expect
      .poll(
        async () =>
          await page.evaluate(() => {
            const raiz = document.fullscreenElement

            return raiz?.id === 'root' && raiz.querySelector('.player__stage') !== null
          }),
        { timeout: 10_000 },
      )
      .toBe(true)

    // Y el capítulo arranca solo: nadie ha pulsado «Reproducir» otra vez.
    await expect
      .poll(
        async () =>
          await page.locator('video').evaluate((elemento: HTMLVideoElement) => elemento.paused),
        { timeout: 15_000 },
      )
      .toBe(false)
  })

  /**
   * Y se puede apagar del todo.
   *
   * El mando vive en la fila del reproductor —fuera del menú, que es donde se
   * toca— y lo que guarda es una preferencia del navegador: apagado, el episodio
   * termina y no pasa nada.
   */
  test('la reproducción automática se apaga desde la fila', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const mando = page.getByRole('button', { name: 'Reproducción automática' })
    await expect(mando).toHaveAttribute('aria-pressed', 'true')
    await mando.click()
    await expect(mando).toHaveAttribute('aria-pressed', 'false')

    expect(await page.evaluate(() => localStorage.getItem('rona:autoplay'))).toBe('no')

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.locator('video').evaluate((elemento: HTMLVideoElement) => {
      elemento.currentTime = elemento.duration - 0.3
    })

    // Se espera a que el video termine de verdad, y no a que aparezca la tarjeta.
    await expect
      .poll(
        async () =>
          await page.locator('video').evaluate((elemento: HTMLVideoElement) => elemento.ended),
        { timeout: 15_000 },
      )
      .toBe(true)

    // Apagada, no hay cuenta atrás ni navegación sola; la tarjeta sigue
    // ofreciendo el siguiente, que es lo que la hace útil. El final del
    // capítulo no puede quedarse sin salida por una preferencia.
    const tarjeta = page.locator('.watch__next')
    await expect(tarjeta).toBeVisible()
    await expect(tarjeta).toContainText('Episodio terminado')
    await expect(tarjeta.getByRole('button', { name: 'Cancelar' })).toHaveCount(0)
    await expect(tarjeta.getByRole('link', { name: 'Reproducir ahora' })).toBeVisible()
    await expect(page).toHaveURL(/aurora-nocturna%233/)
  })
})

/**
 * La disposición de la pantalla.
 *
 * Es lo que no se puede medir en una prueba de marcado: dónde cae cada caja en
 * una ventana de verdad. Los tres casos son los del encargo —el reproductor sin
 * desplazarse en 1366×768, las dos columnas en escritorio y una sola en el móvil,
 * y nada que se salga a lo ancho en 360 px—.
 */
test.describe('la disposición', () => {
  test('el reproductor entero cabe en una ventana de 1366×768', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const caja = await page.locator('.player').boundingBox()

    expect(caja).not.toBeNull()
    // El marco del reproductor y su barra de mandos —que va dentro—, enteros en
    // la ventana: antes había que desplazarse para ver el video.
    expect(caja?.y ?? 0).toBeGreaterThanOrEqual(0)
    expect((caja?.y ?? 0) + (caja?.height ?? 0)).toBeLessThanOrEqual(768)

    // Y la página no se desplaza: el pie no se pinta en las pantallas de
    // reproducción. Con él quedaba un desplazamiento de su altura —65 px— con
    // todo a la vista, que es el que se notaba como un hueco de más.
    const desborde = await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    )

    expect(desborde).toBeLessThanOrEqual(0)
  })

  /**
   * La lista llena su columna.
   *
   * Tenía un tope fijo de 30 rem: en 1366×768 la columna mide 616 px y la lista
   * se quedaba en 480, con más de cien de hueco debajo y una barra propia aun
   * cuando el sitio libre estaba ahí. Ahora el tope vive en la columna —el hueco
   * visible— y la lista, que es el hijo que se desplaza, se queda con lo que
   * sobra tras su título. El renglón final de la lista tiene que caer donde cae
   * la columna.
   */
  test('la lista llena su columna y no deja hueco debajo', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.watch__list li')).toHaveCount(12, { timeout: 15_000 })

    const lista = await page.locator('.watch__list').boundingBox()
    const lateral = await page.locator('.watch__aside').boundingBox()

    expect((lista?.y ?? 0) + (lista?.height ?? 0)).toBeGreaterThanOrEqual(
      (lateral?.y ?? 0) + (lateral?.height ?? 0) - 1,
    )
  })

  test('la lista va al lado del reproductor en escritorio', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.watch__list li')).toHaveCount(12, { timeout: 15_000 })

    const principal = await page.locator('.watch__main').boundingBox()
    const lateral = await page.locator('.watch__aside').boundingBox()

    expect(lateral?.x ?? 0).toBeGreaterThanOrEqual(
      (principal?.x ?? 0) + (principal?.width ?? 0) - 1,
    )
    // Y las dos empiezan a la misma altura: el encabezado no se descuelga.
    expect(Math.abs((lateral?.y ?? 0) - (principal?.y ?? 0))).toBeLessThanOrEqual(1)
  })

  test('en 360 px no hay desplazamiento horizontal y la lista cae debajo', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.watch__list li')).toHaveCount(12, { timeout: 15_000 })

    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )

    expect(desborde).toBeLessThanOrEqual(0)

    const principal = await page.locator('.watch__main').boundingBox()
    const lateral = await page.locator('.watch__aside').boundingBox()

    expect(lateral?.y ?? 0).toBeGreaterThanOrEqual(
      (principal?.y ?? 0) + (principal?.height ?? 0) - 1,
    )
  })

  /**
   * Sin póster, el primer fotograma es una lámina.
   *
   * Antes era `--color-surface-raised`: blanco puro en el tema claro y un plano
   * oscuro en el oscuro. La lámina ocupa el marco y se retira al primer play. Se
   * mide el fondo calculado del video, que es lo que hacía el hueco.
   */
  test('sin póster, el marco enseña la lámina del título y no un hueco', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%238?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 15_000 })

    const lamina = page.locator('.player__plate')
    await expect(lamina).toBeVisible()

    const fondo = await page
      .locator('video')
      .evaluate((elemento) => getComputedStyle(elemento).backgroundColor)
    expect(fondo).toBe('rgb(20, 20, 27)')

    const marco = await page.locator('.player__frame').boundingBox()
    const caja = await lamina.boundingBox()
    expect(Math.abs((marco?.width ?? 0) - (caja?.width ?? 0))).toBeLessThanOrEqual(1)
    expect(Math.abs((marco?.height ?? 0) - (caja?.height ?? 0))).toBeLessThanOrEqual(1)

    await page.getByRole('button', { name: 'Reproducir' }).click()
    await expect(lamina).toHaveCount(0, { timeout: 10_000 })
  })

  /**
   * La fila de mandos cabe en una línea a 1024.
   *
   * La forma la decide el ancho de la columna y no el de la ventana: a 1024 la
   * columna mide ~612 y la fila necesitaba ~622, así que «Pantalla completa»
   * caía sola a una segunda línea. Y la tarjeta del siguiente se apoya por
   * encima de la banda: si la banda crece, la tapa.
   */
  test('a 1024 los mandos caben en una fila y la tarjeta no tapa la barra', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 15_000 })

    const fila = await page.locator('.player__buttons').boundingBox()
    expect(fila?.height ?? 999).toBeLessThanOrEqual(48)

    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.locator('video').evaluate((elemento: HTMLVideoElement) => {
      elemento.currentTime = elemento.duration - 0.3
    })

    const tarjeta = page.locator('.watch__next')
    await expect(tarjeta).toBeVisible({ timeout: 15_000 })

    const caja = await tarjeta.boundingBox()
    const barra = await page.locator('.player__seek').boundingBox()

    expect((caja?.y ?? 0) + (caja?.height ?? 0)).toBeLessThanOrEqual(barra?.y ?? 0)
  })

  test('en el teléfono claro, el reloj y el carril se leen sobre el papel', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'light' })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 15_000 })

    // En táctil los mandos dejan la banda del video y el fondo es el de la
    // página. Se mide el par **compuesto**, que es el que se ve: el reloj es un
    // color opaco y el carril lleva alfa sobre el papel.
    const medidas = await page.evaluate(() => {
      type RGB = readonly [number, number, number]
      const canales = (valor: string): RGB => {
        const hex = /^#([0-9a-f]{6})$/i.exec(valor.trim())
        if (hex?.[1] !== undefined) {
          const digitos = hex[1]
          const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(digitos.slice(i, i + 2), 16))

          return [r ?? 0, g ?? 0, b ?? 0]
        }

        const numeros = (valor.match(/[\d.]+/g) ?? []).map(Number)

        return [numeros[0] ?? 0, numeros[1] ?? 0, numeros[2] ?? 0]
      }
      const alfa = (valor: string): number => {
        if (!valor.startsWith('rgba')) return 1

        return (valor.match(/[\d.]+/g) ?? []).map(Number)[3] ?? 1
      }
      const mezcla = (capa: string, fondo: RGB): RGB => {
        const [r = 0, g = 0, b = 0] = canales(capa)
        const a = alfa(capa)

        return [r * a + fondo[0] * (1 - a), g * a + fondo[1] * (1 - a), b * a + fondo[2] * (1 - a)]
      }
      const luminancia = ([r, g, b]: RGB): number => {
        const canal = (valor: number): number => {
          const c = valor / 255

          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        }

        return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)
      }
      const ratio = (a: RGB, b: RGB): number => {
        const [alto, bajo] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)

        return ((alto ?? 0) + 0.05) / ((bajo ?? 0) + 0.05)
      }

      const raiz = getComputedStyle(document.documentElement)
      const fondo = canales(raiz.getPropertyValue('--color-bg'))
      const reloj = getComputedStyle(document.querySelector('.player__time') ?? document.body).color
      const carril = getComputedStyle(
        document.querySelector('.player__track') ?? document.body,
      ).backgroundColor

      return {
        tema: document.documentElement.dataset.theme,
        reloj: ratio(canales(reloj), fondo),
        carril: ratio(mezcla(carril, fondo), fondo),
      }
    })

    expect(medidas.tema).toBe('light')
    expect(medidas.reloj).toBeGreaterThanOrEqual(4.5)
    expect(medidas.carril).toBeGreaterThanOrEqual(3)
  })

  /**
   * La ventana grande, que es la que estaba desaprovechada.
   *
   * La pantalla tenía un video de ancho fijo —760 px, el que le dejaba la caja de
   * 1200 con su relleno— y todo lo que sobraba quedaba muerto: a los lados en una
   * ventana ancha y debajo en una alta. En 1920×1080 eran 680 px de cada lado y
   * 380 por debajo. Ahora el alto manda: el video crece hasta el que hay y la
   * lista de episodios se lleva su columna entera.
   *
   * Los tres números están medidos en esta ventana, y el caso discrimina: volver
   * el ancho del marco a un valor fijo deja el video en 428 px de alto —el 40 %
   * de la ventana— y la lista en 480.
   */
  test('la sala se lleva el alto de una ventana grande', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toBeVisible({ timeout: 10_000 })

    const marco = await video.boundingBox()
    const lista = await page.locator('.watch__list').boundingBox()
    const desborde = await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    )

    // El video se lleva dos tercios del alto de la ventana.
    expect((marco?.height ?? 0) / 1080).toBeGreaterThan(0.62)
    // La lista de episodios llena su columna, no se queda en el tope de siempre.
    expect(lista?.height ?? 0).toBeGreaterThan(720)
    // Y lo que no cabe en el alto no se le pide al desplazamiento de la página.
    expect(desborde).toBeLessThanOrEqual(0)
  })

  test('en una ventana ancha el marco cruza la pantalla sin deformarse', async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1440 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toBeVisible({ timeout: 10_000 })

    const marco = await video.boundingBox()
    const ancho = marco?.width ?? 0
    const alto = marco?.height ?? 1
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )

    // Más de 1800 px de marco donde había 760: el ancho muerto de los lados es
    // del video, no del margen.
    expect(ancho).toBeGreaterThan(1800)
    // Y sin deformarse: el marco sigue siendo 16:9 exacto, así que el recorte lo
    // fija el alto disponible y no un ancho cualquiera.
    expect(Math.abs(ancho / alto - 16 / 9)).toBeLessThan(0.01)
    expect(desborde).toBeLessThanOrEqual(0)
  })
})

/**
 * La ventana estrecha, que es donde la pantalla se rompía.
 *
 * En 360 px la banda de mandos se superponía al video, y como no cabía en una
 * fila crecía hacia arriba hasta salirse del marco: la barra de progreso aparecía
 * **por encima del video**, sobre el fondo de la página. Estas pruebas miden la
 * caja de verdad —que es el único sitio donde un desborde existe— y los dos
 * tamaños de teléfono que pide el encargo.
 */
test.describe('la ventana estrecha', () => {
  /** Un teléfono en vertical: el ancho más pequeño que se soporta. */
  const MOVIL = { width: 360, height: 640 }
  const MOVIL_ALTO = { width: 390, height: 844 }

  /** Abre la pantalla con el número en la dirección, como la ficha. */
  async function abrir(page: Page, medida: { width: number; height: number }): Promise<void> {
    await page.setViewportSize(medida)
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna&n=3')
    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })
  }

  test('en 360 px la barra va debajo del video y dentro del reproductor', async ({ page }) => {
    await abrir(page, MOVIL)

    const video = await page.locator('.player__video').boundingBox()
    const controles = await page.locator('.player__controls').boundingBox()
    const seek = await page.locator('.player__seek').boundingBox()
    const botones = await page.locator('.player__buttons').boundingBox()
    const escenario = await page.locator('.player__stage').boundingBox()

    // Dentro del reproductor: la banda es hija del escenario, no del documento.
    await expect(page.locator('.player__stage .player__controls')).toHaveCount(1)

    // Debajo del video y dentro del escenario: ni superpuesta a la imagen ni
    // fuera del marco, que era el fallo.
    expect(controles?.y ?? 0).toBeGreaterThanOrEqual((video?.y ?? 0) + (video?.height ?? 0) - 1)
    expect((controles?.y ?? 0) + (controles?.height ?? 0)).toBeLessThanOrEqual(
      (escenario?.y ?? 0) + (escenario?.height ?? 0) + 1,
    )

    // Y la barra de progreso, encima de la fila de botones.
    expect((seek?.y ?? 0) + (seek?.height ?? 0)).toBeLessThanOrEqual(botones?.y ?? 0)
  })

  test('en 360 px los mandos no se comen el video y el botón grande se ve', async ({ page }) => {
    await abrir(page, MOVIL)

    const video = await page.locator('.player__video').boundingBox()
    const controles = await page.locator('.player__controls').boundingBox()
    const botones = await page.locator('.player__buttons').boundingBox()

    // Una sola fila de botones —40 px— y la banda entera por debajo de la mitad
    // de la altura del video. Superpuesta era más alta que el propio video.
    expect(botones?.height ?? 0).toBeLessThanOrEqual(48)
    expect(controles?.height ?? 0).toBeLessThanOrEqual((video?.height ?? 0) * 0.5)

    // El botón grande está centrado en el video y no lo tapa la banda.
    const grande = await page.locator('.player__play-icon').boundingBox()
    const centroVideo = (video?.y ?? 0) + (video?.height ?? 0) / 2
    const centroGrande = (grande?.y ?? 0) + (grande?.height ?? 0) / 2

    expect(Math.abs(centroGrande - centroVideo)).toBeLessThanOrEqual(4)
    expect((grande?.y ?? 0) + (grande?.height ?? 0)).toBeLessThanOrEqual(controles?.y ?? 0)
  })

  test('en 390 px la barra sigue debajo del video', async ({ page }) => {
    await abrir(page, MOVIL_ALTO)

    const video = await page.locator('.player__video').boundingBox()
    const controles = await page.locator('.player__controls').boundingBox()

    expect(controles?.y ?? 0).toBeGreaterThanOrEqual((video?.y ?? 0) + (video?.height ?? 0) - 1)
  })

  /**
   * A 320 px los dibujos de los mandos no se encogen.
   *
   * El reloj en una sola línea empujaba la fila; con el relleno del botón
   * general (16 px) los iconos se quedaban en 4 px para caber. Se mide el ancho
   * del dibujo y que la página siga sin desbordar.
   */
  test('en 320 px los dibujos de los mandos no se encogen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 15_000 })

    const ancho = await page
      .locator('button[aria-label="Reproducir"] svg')
      .evaluate((nodo) => nodo.getBoundingClientRect().width)
    expect(ancho).toBeGreaterThanOrEqual(20)

    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(desborde).toBeLessThanOrEqual(0)

    // El mando de seguir solo cabe en la fila: el desborde que provocaba un mando
    // más se pagó con el total del reloj, que en un teléfono se queda en la
    // posición, no estrechando los objetivos ni quitando mandos.
    await expect(page.locator('.player__buttons .player__autoplay')).toHaveCount(1)
    await expect(page.locator('.player__time')).not.toContainText('/')

    // Y la fila sigue en un renglón: la banda mide lo que un renglón y es lo que
    // despeja el botón de saltar.
    const fila = await page.locator('.player__buttons').boundingBox()
    expect(fila?.height ?? 0).toBeLessThan(48)
  })

  /**
   * Lo que no cabe, no se pinta: los saltos de diez segundos se van y el volumen
   * se muda al menú.
   *
   * No es «se esconden con CSS»: no están en el documento. Con dos mandos iguales
   * —el de la fila y el del menú— el nombre accesible sería ambiguo, y el que
   * navega con el teclado tendría que adivinar cuál es cuál.
   */
  test('en 360 px no hay saltos de diez segundos y el volumen vive en el menú', async ({
    page,
  }) => {
    await abrir(page, MOVIL)

    await expect(page.getByRole('button', { name: 'Retroceder 10 segundos' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Adelantar 10 segundos' })).toHaveCount(0)
    // En la fila tampoco hay ni barra ni botón de volumen: el grupo entero se mudó.
    await expect(page.locator('.player__volume')).toHaveCount(0)
    // El del menú existe desde el principio —la salida se anima—, pero cerrado no
    // se ve: el grupo sólo cuenta cuando está a la vista.
    const menu = page.locator('.player__menu')
    await expect(menu).toBeHidden()

    await page.getByRole('button', { name: 'Ajustes' }).click()
    await expect(menu).toBeVisible()
    await expect(menu.locator('.player__slider')).toHaveCount(1)
    await expect(menu.getByRole('button', { name: 'Silenciar' })).toHaveCount(1)

    // Y funciona igual: la barra del menú mueve el volumen del elemento.
    await menu.getByRole('slider', { name: 'Volumen' }).fill('40')
    await expect
      .poll(async () => await page.locator('video').evaluate((e: HTMLVideoElement) => e.volume))
      .toBeCloseTo(0.4, 2)
  })

  /**
   * El doble toque en los bordes: lo que sustituye a los botones que no caben.
   *
   * Es la convención de todos los reproductores, y sin ella quitar los botones
   * sería quitar la función. Se mide el tiempo del elemento, que es quien salta.
   */
  test('el doble toque en los bordes del video salta diez segundos', async ({ page }) => {
    await abrir(page, MOVIL)

    const video = page.locator('video')
    await page.getByRole('slider', { name: 'Posición del video' }).fill('20')

    // El borde izquierdo retrocede…
    await video.dblclick({ position: { x: 20, y: 90 } })
    await expect
      .poll(async () => await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime))
      .toBeLessThan(12)

    // …y el derecho adelanta. Sin pausar: el doble gesto no es un clic de más.
    await page.getByRole('slider', { name: 'Posición del video' }).fill('20')
    await video.dblclick({ position: { x: 316, y: 90 } })
    await expect
      .poll(async () => await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime))
      .toBeGreaterThan(28)

    expect(await video.evaluate((elemento: HTMLVideoElement) => elemento.paused)).toBe(true)
  })

  test('el nombre de la aplicación no se parte en dos líneas', async ({ page }) => {
    await abrir(page, MOVIL)

    const logo = page.locator('.shell__brand')
    const medidas = await logo.evaluate((elemento) => {
      const estilo = getComputedStyle(elemento)
      // Los renglones se cuentan, no se deducen del alto: la marca mide 44 px por
      // el objetivo táctil —`--control-size`— y el alto ya no dice cuántas líneas
      // hay. Se mide el nodo de texto: la imagen decorativa tiene su propia caja,
      // pero no añade otro renglón al nombre de la aplicación.
      const rango = document.createRange()
      rango.selectNodeContents(elemento.lastChild ?? elemento)

      return {
        renglones: rango.getClientRects().length,
        blancos: estilo.whiteSpace,
        tactil: elemento.getBoundingClientRect().height >= 44,
      }
    })

    expect(medidas.blancos).toBe('nowrap')
    expect(medidas.renglones).toBe(1)
    // Y la marca es un destino que se pulsa: mide el alto de un mando.
    expect(medidas.tactil).toBe(true)
  })

  test('en 360 px los pasos van a partes iguales y el audio debajo a lo ancho', async ({
    page,
  }) => {
    await abrir(page, MOVIL)

    const pasos = page.locator('.watch__steps a, .watch__steps span')
    const primero = await pasos.nth(0).boundingBox()
    const segundo = await pasos.nth(1).boundingBox()
    // El de la fila, no el del menú: desde que el menú vive en el documento hay
    // dos `audio-switch` y el que se mide aquí es el de `.watch__nav`.
    const audio = await page.locator('.watch__nav .audio-switch').boundingBox()
    const fila = await page.locator('.watch__steps').boundingBox()

    // Las dos mitades, iguales y en la misma fila.
    expect(Math.abs((primero?.width ?? 0) - (segundo?.width ?? 0))).toBeLessThanOrEqual(1)
    expect(Math.abs((primero?.y ?? 0) - (segundo?.y ?? 0))).toBeLessThanOrEqual(1)

    // Y el selector de audio, debajo y a lo ancho de la fila entera.
    expect(audio?.y ?? 0).toBeGreaterThanOrEqual((fila?.y ?? 0) + (fila?.height ?? 0) - 1)
    expect(Math.abs((audio?.width ?? 0) - (fila?.width ?? 0))).toBeLessThanOrEqual(2)
  })

  /**
   * El menú, anclado encima de su botón y con ancho fijo.
   *
   * 240 px: lo que mide el mando más un dedo. Con ancho de contenido, la lista de
   * subtítulos lo estiraba y el menú se salía por la izquierda.
   */
  test('el menú mide 240 px y se abre encima del botón que lo abre', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna&n=3')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const boton = page.getByRole('button', { name: 'Ajustes' })
    await boton.click()

    // La entrada se anima y arranca con el menú escalado: se mide con la
    // transición terminada o el ancho es el del fotograma intermedio.
    const menu = page.locator('.player__menu')
    await expect(menu).toHaveCSS('transform', 'none')

    const caja = await menu.boundingBox()
    const ancla = await boton.boundingBox()

    expect(caja?.width ?? 0).toBeCloseTo(240, 0)
    expect((caja?.y ?? 0) + (caja?.height ?? 0)).toBeLessThanOrEqual(ancla?.y ?? 0)
  })

  /**
   * El mando de «que siga solo», encendido.
   *
   * Vive en la fila y no en el menú, mide como el resto de mandos y su estado se
   * ve: encendido pinta el acento y el dibujo en la tinta que contrasta con él.
   * El par se mide compuesto —fondo y tinta ya calculados—, que es lo que se ve;
   * una regla de fondo y otra de tinta que no se hablan dejan el dibujo negro
   * sobre negro.
   */
  test('el mando de seguir solo se pinta encendido en la fila', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna&n=3')

    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })

    const mando = page.locator('.player__autoplay')
    await expect(mando).toBeVisible()
    await expect(mando).toHaveAttribute('aria-pressed', 'true')

    // En la fila, no en el menú: se alcanza sin abrir nada.
    await expect(page.locator('.player__buttons .player__autoplay')).toHaveCount(1)
    await expect(page.locator('.player__menu .player__autoplay')).toHaveCount(0)

    const caja = await mando.boundingBox()
    expect(caja?.width ?? 0).toBeCloseTo(44, 0)
    expect(caja?.height ?? 0).toBeCloseTo(44, 0)

    const acento = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-accent'),
    )
    const fondoAcento = `rgb(${canalesDe(acento).join(', ')})`

    // El fondo es el acento del tema, ya asentado: el cambio de estado se anima y
    // leerlo en el primer fotograma mide la transición, no el color.
    await expect.poll(async () => (await contrasteDe(mando)).fondo).toBe(fondoAcento)

    // Y el dibujo se lee sobre él.
    expect((await contrasteDe(mando)).ratio).toBeGreaterThanOrEqual(4.5)

    // Apagado deja de pintarlo: el fondo vuelve al que le toque —la superficie,
    // o el realce si el puntero se quedó encima—, nunca el acento.
    await mando.click()
    await expect(mando).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(async () => (await contrasteDe(mando)).fondo).not.toBe(fondoAcento)
  })
})

/**
 * El modo compatible, en un navegador de verdad.
 *
 * Aquí se mide que encenderlo **no rompa** la reproducción y que el lienzo esté
 * donde tiene que estar. El fallo que lo motiva no se puede medir aquí: este
 * Chromium corre sin GPU, así que su camino de pintado nunca falla. Eso es del
 * equipo con Wayland y NVIDIA que lo reportó.
 */
test.describe('el modo compatible', () => {
  test('encenderlo pone el lienzo encima y no corta la reproducción', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const video = page.locator('video')
    await expect(video).toHaveAttribute('src', /\/stream\//, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    // El interruptor vive en el menú de ajustes: se abre, se enciende y se
    // cierra, que es el camino que hace cualquiera. Se abre **después** de darle
    // a reproducir porque un clic fuera del menú lo cierra.
    await page.getByRole('button', { name: 'Ajustes' }).click()
    const boton = page.getByRole('button', { name: 'Modo compatible' })
    await expect(boton).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.player__canvas')).toHaveCount(0)

    await boton.click()

    await expect(boton).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.player__canvas')).toBeVisible()

    // El `<video>` sigue ahí: el lienzo se pinta encima, no lo sustituye.
    await expect(video).toBeVisible()
    await expect
      .poll(
        async () => await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime),
        {
          timeout: 10_000,
        },
      )
      .toBeGreaterThan(0)
  })

  /**
   * La fuente activa falla y hay otra con el mismo episodio.
   *
   * Se mide con la red interceptada porque el arnés tiene un solo proveedor: lo
   * que se prueba es el mecanismo de la pantalla —la lista, el enlace y la
   * posición—, no el resolver de un plugin concreto.
   */
  test('si la fuente falla, ofrece otra y conserva la posición', async ({ page }) => {
    await entrar(page)

    await page.route('**/api/stream/resolve', async (ruta) => {
      await ruta.fulfill({ status: 502, json: { error: 'la fuente no responde' } })
    })
    await page.route('**/api/anime/fixture/aurora-nocturna/sources', async (ruta) => {
      await ruta.fulfill({
        json: {
          items: [
            {
              ref: { providerId: 'otra', value: 'aurora-nocturna' },
              title: 'Aurora Nocturna',
            },
          ],
        },
      })
    })
    await page.route('**/api/anime/otra/**/episodes/number/3', async (ruta) => {
      await ruta.fulfill({
        json: {
          episode: {
            ref: { providerId: 'otra', value: 'aurora-nocturna#3' },
            animeRef: { providerId: 'otra', value: 'aurora-nocturna' },
            number: 3,
            mode: 'sub',
          },
        },
      })
    })

    await page.goto('/watch/fixture/aurora-nocturna%233?mode=sub&anime=aurora-nocturna&n=3&at=120')

    const enlace = page.getByRole('link', { name: 'Ver en otra' })
    await expect(enlace).toBeVisible({ timeout: 15_000 })
    await expect(enlace).toHaveAttribute('href', /n=3/)
    // La posición viaja: cambiar de fuente no empieza el episodio desde cero.
    await expect(enlace).toHaveAttribute('href', /at=120/)
    await expect(enlace).toHaveAttribute('href', /aurora-nocturna%233/)
  })
})

/**
 * El modo extendido.
 *
 * Lo que se mide aquí no se puede medir sin navegador: que el contenedor mida
 * exactamente la ventana —y la siga midiendo al redimensionarla—, que no se pida
 * la pantalla completa, que la reproducción siga y que el `<video>` sea el mismo
 * nodo, que Escape no cierre dos cosas a la vez y que la preferencia se recuerde.
 */
test.describe('el modo extendido', () => {
  /** Entra en la pantalla de reproducción con el video ya resuelto. */
  async function verEpisodio(page: Page): Promise<void> {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')
    await expect(page.locator('.player__seek .player__range')).toBeEnabled({ timeout: 10_000 })
  }

  /** Espera a que el modo esté puesto también en el `body`, que es lo que
      quita el desplazamiento del documento y, con él, la barra de scroll. */
  async function esperarExtendido(page: Page): Promise<void> {
    await expect(page.locator('body')).toHaveClass(/player-extendido/)
  }

  /** La caja del reproductor y la ventana, medidas en la misma lectura. */
  async function cajaDelReproductor(
    page: Page,
  ): Promise<{ x: number; y: number; width: number; height: number; ventana: number[] }> {
    return await page.evaluate(() => {
      const caja = document.querySelector('.player')?.getBoundingClientRect()

      return {
        x: caja?.x ?? -1,
        y: caja?.y ?? -1,
        width: caja?.width ?? -1,
        height: caja?.height ?? -1,
        ventana: [window.innerWidth, window.innerHeight],
      }
    })
  }

  test('llena la ventana sin pedir la pantalla completa, y se sale con el botón', async ({
    page,
  }) => {
    await verEpisodio(page)

    const seccion = page.locator('.player')
    await expect(seccion).toHaveAttribute('data-extendido', 'false')
    expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)

    await page.getByRole('button', { name: 'Modo extendido' }).click()
    await expect(seccion).toHaveAttribute('data-extendido', 'true')
    await esperarExtendido(page)

    // Ni la Fullscreen API ni la ventana de Tauri: sólo el atributo.
    expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)

    const caja = await cajaDelReproductor(page)
    expect(caja.x).toBe(0)
    expect(caja.y).toBe(0)
    expect(caja.width).toBe(caja.ventana[0])
    expect(caja.height).toBe(caja.ventana[1])

    await page.getByRole('button', { name: 'Salir del modo extendido' }).click()
    await expect(seccion).toHaveAttribute('data-extendido', 'false')
    expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  })

  /**
   * La licencia de hls.js no se queda en la pantalla extendida.
   *
   * Ese modo es para ver el contenido, y la nota vive fuera del marco: le
   * quitaba alto a la imagen. Se conserva en la pantalla normal, que es donde se
   * lee. El episodio 7 del arnés es el único que se declara HLS, así que es el
   * que monta la atribución.
   */
  test('la atribución de hls.js no se queda en la pantalla extendida', async ({ page }) => {
    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna%237')

    const aviso = page.locator('.player__attribution')
    await expect(aviso).toBeVisible({ timeout: 10_000 })

    await page.keyboard.press('t')
    await expect(page.locator('.player')).toHaveAttribute('data-extendido', 'true')
    await expect(aviso).toBeHidden()

    await page.keyboard.press('t')
    await expect(page.locator('.player')).toHaveAttribute('data-extendido', 'false')
    await expect(aviso).toBeVisible()
  })

  test('se enciende y se apaga con T, y Escape también lo quita', async ({ page }) => {
    await verEpisodio(page)

    const seccion = page.locator('.player')

    await page.keyboard.press('t')
    await expect(seccion).toHaveAttribute('data-extendido', 'true')

    await page.keyboard.press('t')
    await expect(seccion).toHaveAttribute('data-extendido', 'false')

    await page.keyboard.press('t')
    await expect(seccion).toHaveAttribute('data-extendido', 'true')

    await page.keyboard.press('Escape')
    await expect(seccion).toHaveAttribute('data-extendido', 'false')
  })

  test('Escape con el menú de ajustes abierto cierra el menú y no el modo', async ({ page }) => {
    await verEpisodio(page)

    const seccion = page.locator('.player')
    await page.keyboard.press('t')
    await expect(seccion).toHaveAttribute('data-extendido', 'true')

    await page.getByRole('button', { name: 'Ajustes' }).click()
    const menu = page.locator('.player__menu')
    await expect(menu).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(seccion).toHaveAttribute('data-extendido', 'true')

    await page.keyboard.press('Escape')
    await expect(seccion).toHaveAttribute('data-extendido', 'false')
  })

  test('no interrumpe la reproducción ni remonta el video', async ({ page }) => {
    await verEpisodio(page)

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    const video = page.locator('video')
    await expect
      .poll(async () => await video.evaluate((elemento: HTMLVideoElement) => elemento.paused))
      .toBe(false)

    // La marca vive en el nodo: si el componente se remontara al entrar, el
    // `<video>` sería otro y la marca habría desaparecido.
    await video.evaluate((elemento) => elemento.setAttribute('data-sonda', 'viva'))
    const antes = await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime)

    await page.keyboard.press('t')
    await page.waitForTimeout(1200)

    expect(await video.getAttribute('data-sonda')).toBe('viva')
    expect(await video.evaluate((elemento: HTMLVideoElement) => elemento.paused)).toBe(false)
    expect(
      await video.evaluate((elemento: HTMLVideoElement) => elemento.currentTime),
    ).toBeGreaterThan(antes)
  })

  test('sigue midiendo la ventana cuando se redimensiona, y la imagen no se deforma', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await verEpisodio(page)

    await page.getByRole('button', { name: 'Modo extendido' }).click()
    await esperarExtendido(page)

    let caja = await cajaDelReproductor(page)
    expect(caja.width).toBe(1366)
    expect(caja.height).toBe(768)

    // «Maximizar» mientras se está dentro: la ventana nueva manda, sin salir ni
    // recalcular nada a mano.
    await page.setViewportSize({ width: 1920, height: 1080 })

    caja = await cajaDelReproductor(page)
    expect(caja.width).toBe(1920)
    expect(caja.height).toBe(1080)

    expect(
      await page.locator('video').evaluate((elemento) => getComputedStyle(elemento).objectFit),
    ).toBe('contain')
  })

  test('los mandos se esconden solos y vuelven con el puntero', async ({ page }) => {
    await verEpisodio(page)

    await page.keyboard.press('t')
    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()

    await page.evaluate(() => {
      const activo = document.activeElement
      if (activo instanceof HTMLElement) activo.blur()
    })

    const mandos = page.locator('.player__controls')
    await expect(mandos).toHaveCSS('opacity', '0', { timeout: 15_000 })

    await page.locator('.player__stage').hover()
    await expect(mandos).toHaveCSS('opacity', '1')
  })

  /**
   * La ventana flotante es un mando de la imagen, no un cartel fijo.
   *
   * Vive arriba a la derecha, encima del fotograma: si los mandos se retiran y
   * ella se queda, tapa justo lo que se quería ver. Se mide con la API
   * simulada porque Chromium sin pantalla puede no ofrecer PiP.
   */
  test('la ventana flotante se esconde con el overlay y vuelve con el puntero', async ({
    page,
  }) => {
    await simularVentanaFlotante(page)

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    await expect(page.locator('.player__pip')).toBeVisible({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Silenciar' }).click()
    await page.getByRole('button', { name: 'Reproducir' }).click()
    await page.evaluate(() => {
      const activo = document.activeElement
      if (activo instanceof HTMLElement) activo.blur()
    })

    const acciones = page.locator('.player__acciones')
    await expect(acciones).toHaveCSS('opacity', '0', { timeout: 15_000 })

    await page.locator('.player__stage').hover()
    await expect(acciones).toHaveCSS('opacity', '1')
    await expect(page.locator('.player__pip')).toBeVisible()
  })

  test('la preferencia se recuerda y se configura en Ajustes', async ({ page }) => {
    await entrar(page)
    await page.goto('/settings')

    await page.getByRole('button', { name: 'Abrir extendido' }).click()
    expect(await page.evaluate(() => localStorage.getItem('rona:extendido'))).toBe('si')

    await page.goto('/watch/fixture/aurora-nocturna%233?anime=aurora-nocturna')
    await expect(page.locator('.player')).toHaveAttribute('data-extendido', 'true', {
      timeout: 10_000,
    })

    await page.goto('/settings')
    await page.getByRole('button', { name: 'Ventana normal' }).click()
    expect(await page.evaluate(() => localStorage.getItem('rona:extendido'))).toBe('no')
  })

  test('en un teléfono llena la ventana y no desborda', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await verEpisodio(page)

    await page.getByRole('button', { name: 'Modo extendido' }).click()
    await esperarExtendido(page)

    const caja = await cajaDelReproductor(page)
    expect(caja.width).toBe(360)
    expect(caja.height).toBe(640)

    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(desborde).toBeLessThanOrEqual(0)

    await expect(page.locator('video')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Salir del modo extendido' })).toBeVisible()
  })

  test('convive con la pantalla completa real: al salir de ella queda el modo', async ({
    page,
  }) => {
    await verEpisodio(page)

    const seccion = page.locator('.player')
    await page.keyboard.press('t')
    await expect(seccion).toHaveAttribute('data-extendido', 'true')

    const video = page.locator('video')
    await video.dblclick()
    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement !== null))
      .toBe(true)
    await expect(seccion).toHaveAttribute('data-extendido', 'true')

    // Escape sale de la pantalla completa en el navegador de escritorio, pero en
    // el Chromium sin pantalla esa salida la resuelve el «chrome» del navegador y
    // no llega como evento de página. Se pide por la API, que emite el mismo
    // `fullscreenchange` que ve la aplicación: lo que importa medir es que salir
    // de la pantalla completa no quita el modo extendido.
    await page.evaluate(async () => {
      await document.exitFullscreen()
    })
    await expect
      .poll(async () => await page.evaluate(() => document.fullscreenElement === null))
      .toBe(true)
    await expect(seccion).toHaveAttribute('data-extendido', 'true')
  })

  /**
   * La ventana flotante, con un doble de la API.
   *
   * Chromium sin pantalla puede no ofrecer PiP, así que el soporte y el
   * movimiento se simulan **antes** de que cargue la aplicación. Lo que se mide
   * es lo que escribimos: que el mando esté en el marco, que el estado salga de
   * los eventos del video y que el nombre diga la verdad.
   */
  test('la ventana flotante se ofrece, entra y sale', async ({ page }) => {
    await simularVentanaFlotante(page)

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const boton = page.locator('.player__pip')
    await expect(boton).toBeVisible({ timeout: 10_000 })
    await expect(boton).toHaveAttribute('aria-pressed', 'false')
    await expect(boton).toHaveAttribute('aria-label', 'Ventana flotante')

    await boton.click()
    await expect(boton).toHaveAttribute('aria-pressed', 'true')
    await expect(boton).toHaveAttribute('aria-label', 'Salir de la ventana flotante')

    await boton.click()
    await expect(boton).toHaveAttribute('aria-pressed', 'false')
    await expect(boton).toHaveAttribute('aria-label', 'Ventana flotante')
  })

  /**
   * El mando se enciende con el puntero, no se apaga.
   *
   * Tenía el fondo y la tinta en dos reglas que no se hablaban: el fondo volvía a
   * la superficie del botón general y la tinta se quedaba la del acento. Al pasar
   * el ratón, el dibujo quedaba casi negro sobre casi negro —1,4:1 medido— y el
   * mando se perdía justo cuando se iba a pulsar. Se mide el par ya pintado.
   */
  test('el puntero enciende la ventana flotante con el acento', async ({ page }) => {
    // En el tema oscuro, que es donde se rompía: la superficie y la tinta del
    // acento son las dos casi negras, y el par descompuesto no se lee.
    await page.emulateMedia({ colorScheme: 'dark' })

    await simularVentanaFlotante(page)

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const boton = page.locator('.player__pip')
    await expect(boton).toBeVisible({ timeout: 10_000 })

    const acento = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-accent'),
    )

    await boton.hover()

    await expect
      .poll(async () => (await contrasteDe(boton)).fondo)
      .toBe(`rgb(${canalesDe(acento).join(', ')})`)
    expect((await contrasteDe(boton)).ratio).toBeGreaterThanOrEqual(4.5)
  })

  /**
   * La otra puerta: WebKit.
   *
   * Safari no tiene `document.pictureInPictureEnabled` y cambia el modo con
   * `webkitSetPresentationMode`. El doble mide la rama que no se puede medir en
   * Chromium; la reproducción real en Safari queda pendiente de un Mac o un
   * iPhone.
   */
  test('la ventana flotante también se ofrece por WebKit', async ({ page }) => {
    await page.addInitScript(() => {
      interface VentanaConWebKit extends Window {
        __modoWebKit?: 'picture-in-picture' | 'inline'
      }

      const ventana = window as unknown as VentanaConWebKit
      const prototipo = HTMLVideoElement.prototype as unknown as {
        webkitSupportsPresentationMode?: (modo: 'picture-in-picture' | 'inline') => boolean
        webkitSetPresentationMode?: (modo: 'picture-in-picture' | 'inline') => void
        webkitPresentationMode?: 'picture-in-picture' | 'inline'
      }

      Object.defineProperty(document, 'pictureInPictureEnabled', {
        configurable: true,
        value: false,
      })
      Object.defineProperty(prototipo, 'webkitPresentationMode', {
        configurable: true,
        get: () => ventana.__modoWebKit ?? 'inline',
      })
      prototipo.webkitSupportsPresentationMode = (modo) => modo === 'picture-in-picture'
      prototipo.webkitSetPresentationMode = function (
        this: HTMLVideoElement,
        modo: 'picture-in-picture' | 'inline',
      ) {
        ventana.__modoWebKit = modo
        this.dispatchEvent(new Event('webkitpresentationmodechanged'))
      }
    })

    await entrar(page)
    await page.goto('/watch/fixture/aurora-nocturna')

    const boton = page.locator('.player__pip')
    await expect(boton).toBeVisible({ timeout: 10_000 })
    await expect(boton).toHaveAttribute('aria-pressed', 'false')

    await boton.click()
    await expect(boton).toHaveAttribute('aria-pressed', 'true')
    await expect(boton).toHaveAttribute('aria-label', 'Salir de la ventana flotante')

    await boton.click()
    await expect(boton).toHaveAttribute('aria-pressed', 'false')
    await expect(boton).toHaveAttribute('aria-label', 'Ventana flotante')
  })
})
