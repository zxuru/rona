import { describe, expect, test } from 'bun:test'
import {
  capabilitiesSchema,
  DESKTOP_ONLY_FEATURES,
  FEATURES,
  featuresSchema,
  inputKindOf,
  isDpadKey,
  PLATFORMS,
  resolveCapabilities,
  resolveFeatures,
} from './capabilities'

describe('los mínimos por plataforma', () => {
  test('escritorio conserva todas las funciones que ya existen', () => {
    const features = resolveFeatures('desktop')

    for (const name of [
      'tray',
      'discordPresence',
      'portable',
      'windowControls',
      'updater',
      'mpv',
      'pluginInstall',
      'downloads',
      'cast',
      'party',
      'remoteServer',
      'extendedMode',
      'pictureInPicture',
    ] as const) {
      expect(features[name], name).toBe(true)
    }

    expect(features.wakeLock).toBe(false)
    expect(features.orientationLock).toBe(false)
  })

  test('móvil apaga la cáscara de escritorio y deja lo que sí es móvil', () => {
    const features = resolveFeatures('mobile')

    for (const name of DESKTOP_ONLY_FEATURES) {
      expect(features[name], name).toBe(false)
    }

    // No son «sólo de escritorio»: F3 las enciende sin cambiar el contrato.
    expect(features.downloads).toBe(false)
    expect(features.cast).toBe(false)
    expect(features.party).toBe(false)
    expect(features.remoteServer).toBe(false)

    expect(features.extendedMode).toBe(true)
    expect(features.wakeLock).toBe(true)
    expect(features.orientationLock).toBe(true)
    expect(features.pictureInPicture).toBe(true)
  })

  test('TV apaga lo táctil que no aplica y no ofrece PiP', () => {
    const features = resolveFeatures('tv')

    for (const name of DESKTOP_ONLY_FEATURES) {
      expect(features[name], name).toBe(false)
    }

    expect(features.downloads).toBe(false)
    expect(features.cast).toBe(false)
    expect(features.party).toBe(false)
    expect(features.remoteServer).toBe(false)
    expect(features.extendedMode).toBe(true)
    expect(features.wakeLock).toBe(false)
    expect(features.orientationLock).toBe(false)
    expect(features.pictureInPicture).toBe(false)
  })
})

describe('las overrides no pueden romper la plataforma', () => {
  test('un build móvil no enciende la bandeja aunque lo pida', () => {
    const features = resolveFeatures('mobile', { tray: true })

    expect(features.tray).toBe(false)
  })

  test('un build de TV no enciende el actualizador aunque lo pida', () => {
    const features = resolveFeatures('tv', { updater: true, mpv: true })

    expect(features.updater).toBe(false)
    expect(features.mpv).toBe(false)
  })

  test('móvil sí puede encender descargas en F3', () => {
    const features = resolveFeatures('mobile', { downloads: true })

    expect(features.downloads).toBe(true)
    // Y lo demás sigue como estaba.
    expect(features.pluginInstall).toBe(false)
    expect(features.cast).toBe(false)
  })

  test('escritorio puede apagar una función sin perder las demás', () => {
    const features = resolveFeatures('desktop', { tray: false, downloads: false })

    expect(features.tray).toBe(false)
    expect(features.downloads).toBe(false)
    expect(features.updater).toBe(true)
    expect(features.pluginInstall).toBe(true)
  })
})

describe('la entrada', () => {
  test('la TV siempre es D-pad, aunque le enchufen un ratón', () => {
    expect(inputKindOf('tv', { coarsePointer: false, noHover: false })).toBe('dpad')
  })

  test('un puntero grueso o sin hover es táctil', () => {
    expect(inputKindOf('mobile', { coarsePointer: true })).toBe('touch')
    expect(inputKindOf('desktop', { noHover: true })).toBe('touch')
  })

  test('un escritorio con ratón es ratón', () => {
    expect(inputKindOf('desktop')).toBe('mouse')
    expect(inputKindOf('desktop', { coarsePointer: false, noHover: false })).toBe('mouse')
  })

  test('la cáscara puede declarar D-pad sin ser TV', () => {
    expect(inputKindOf('mobile', { dpad: true })).toBe('dpad')
  })

  test('las teclas de navegación son las mismas para la parrilla y el reproductor', () => {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ']) {
      expect(isDpadKey(key), key).toBe(true)
    }

    for (const key of ['a', 'Tab', 'MediaPlayPause']) {
      expect(isDpadKey(key), key).toBe(false)
    }
  })
})

describe('el contrato', () => {
  test('toda plataforma declara todas las funciones', () => {
    for (const platform of PLATFORMS) {
      const features = resolveFeatures(platform)

      expect(Object.keys(features).sort()).toEqual([...FEATURES].sort())
    }
  })

  test('el schema rechaza una función inventada', () => {
    const parsed = featuresSchema.safeParse({
      ...resolveFeatures('desktop'),
      teleport: true,
    })

    expect(parsed.success).toBe(false)
  })

  test('el schema rechaza una plataforma que no existe', () => {
    const parsed = capabilitiesSchema.safeParse({
      platform: 'consola',
      input: 'dpad',
      features: resolveFeatures('tv'),
    })

    expect(parsed.success).toBe(false)
  })

  test('resolveCapabilities devuelve una TV con D-pad y funciones apagadas', () => {
    const capabilities = resolveCapabilities({
      platform: 'tv',
      input: 'mouse',
      features: { tray: true, downloads: true },
    })

    expect(capabilities.platform).toBe('tv')
    expect(capabilities.input).toBe('dpad')
    expect(capabilities.features.tray).toBe(false)
    expect(capabilities.features.downloads).toBe(true)
  })

  test('las funciones de escritorio no incluyen las que F3 enciende', () => {
    for (const name of ['downloads', 'cast', 'party', 'remoteServer'] as const) {
      expect(DESKTOP_ONLY_FEATURES).not.toContain(name)
    }
  })
})
