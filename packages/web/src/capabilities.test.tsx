import { describe, expect, test } from 'bun:test'
import { resolveCapabilities } from '@rona/core/capabilities'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  CapabilitiesProvider,
  capabilitiesForShell,
  readShellCapabilities,
  useCapabilities,
  useFeature,
} from './capabilities'

function Sonda(): string {
  const capabilities = useCapabilities()
  const tray = useFeature('tray')

  return `${capabilities.platform}:${capabilities.input}:${String(tray)}`
}

describe('lo que llega de la cáscara', () => {
  test('sin global se arranca en escritorio con ratón', () => {
    const capabilities = readShellCapabilities(undefined)

    expect(capabilities.platform).toBe('desktop')
    expect(capabilities.input).toBe('mouse')
    expect(capabilities.features.tray).toBe(true)
  })

  test('un global válido de móvil se respeta', () => {
    const source = resolveCapabilities({ platform: 'mobile', input: 'touch' })
    const capabilities = readShellCapabilities(source)

    expect(capabilities.platform).toBe('mobile')
    expect(capabilities.input).toBe('touch')
    expect(capabilities.features.downloads).toBe(false)
    expect(capabilities.features.pictureInPicture).toBe(true)
  })

  test('un global manipulado no enciende la bandeja en móvil', () => {
    const source = resolveCapabilities({ platform: 'mobile', input: 'touch' })
    const capabilities = readShellCapabilities({
      ...source,
      features: { ...source.features, tray: true },
    })

    expect(capabilities.features.tray).toBe(false)
  })

  test('un global incompleto no deja la app en un estado inventado', () => {
    const capabilities = readShellCapabilities({ platform: 'mobile' })

    expect(capabilities.platform).toBe('desktop')
    expect(capabilities.input).toBe('mouse')
  })

  test('el origen de Tauri móvil se reconoce sin global', () => {
    const android = capabilitiesForShell(undefined, {
      tauri: true,
      protocol: 'http:',
      hostname: 'tauri.localhost',
    })
    const ios = capabilitiesForShell(undefined, {
      tauri: true,
      protocol: 'tauri:',
      hostname: 'localhost',
    })

    expect(android.platform).toBe('mobile')
    expect(android.input).toBe('touch')
    expect(ios.platform).toBe('mobile')
  })

  test('la ventana de escritorio sigue siendo escritorio', () => {
    const capabilities = capabilitiesForShell(undefined, {
      tauri: true,
      protocol: 'http:',
      hostname: '127.0.0.1',
    })

    expect(capabilities.platform).toBe('desktop')
    expect(capabilities.input).toBe('mouse')
  })
})

describe('el contexto', () => {
  test('la UI lee la capacidad, no la plataforma', () => {
    const value = resolveCapabilities({ platform: 'tv', input: 'dpad' })
    const html = renderToStaticMarkup(
      <CapabilitiesProvider value={value}>
        <Sonda />
      </CapabilitiesProvider>,
    )

    expect(html).toBe('tv:dpad:false')
  })

  test('sin proveedor sigue habiendo un escritorio válido', () => {
    const html = renderToStaticMarkup(<Sonda />)

    expect(html).toBe('desktop:mouse:true')
  })
})
