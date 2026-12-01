import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { AvisoActualizacionContenido } from './AvisoActualizacion'

/**
 * El renglón de versión nueva en el teléfono.
 *
 * Se comprueba la pieza sin efectos: la versión, el enlace al APK y la salida
 * para posponerlo. La consulta a GitHub y el «sólo en móvil» viven en el
 * contenedor, que necesita un navegador para probarse.
 */

function render(version: string, destino: string | null): string {
  return renderToString(
    <AvisoActualizacionContenido version={version} destino={destino} onPosponer={() => {}} />,
  )
}

describe('el aviso de versión nueva', () => {
  test('dice la versión y enlaza al APK', () => {
    const html = render(
      '0.14.0',
      'https://github.com/zxuru/rona/releases/download/v0.14.0/rona.apk',
    )

    expect(html).toContain('0.14.0')
    expect(html).toContain('https://github.com/zxuru/rona/releases/download/v0.14.0/rona.apk')
    expect(html).toContain('Descargar e instalar')
    // Se instala encima: el texto lo dice para que nadie desinstale por miedo.
    expect(html).toContain('conservas tu historial')
  })

  test('sin enlace sigue avisando y deja posponerlo', () => {
    const html = render('0.14.0', null)

    expect(html).toContain('0.14.0')
    expect(html).not.toContain('Descargar e instalar')
    expect(html).toContain('Ahora no')
  })
})
