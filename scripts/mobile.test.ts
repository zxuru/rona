import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './workspaces'

/**
 * El APK no se construye si el crate de Tauri y los paquetes de JavaScript no
 * van en la misma versión menor.
 *
 * La 0.15.0 y la 0.15.1 salieron sin APK por esto: `bun install` resolvió
 * `@tauri-apps/api` 2.13.0 y `mobile/src-tauri/Cargo.lock` seguía fijando el
 * crate `tauri` 2.12.7. El CLI aborta antes de compilar con «Found version
 * mismatched Tauri packages», así que el job de Android falla en segundos y el
 * release se publica igual (el job es `continue-on-error`), sin APK.
 *
 * Esta prueba lee las dos versiones resueltas y falla en el PR, no en el
 * release.
 */

/** La versión que quedó en `bun.lock`, no el rango de `package.json`. */
function versionEnBunLock(nombre: string): string {
  const lock = readFileSync(join(ROOT, 'bun.lock'), 'utf8')
  const patron = new RegExp(`"${nombre}": \\["${nombre.replace('/', '\\/')}@([^"]+)"`)
  const encontrada = lock.match(patron)?.[1]
  if (!encontrada) {
    throw new Error(`no se encontró ${nombre} en bun.lock`)
  }
  return encontrada
}

/** La versión del crate `tauri` que fija `Cargo.lock`. */
function versionDelCrateTauri(): string {
  const lock = readFileSync(join(ROOT, 'mobile', 'src-tauri', 'Cargo.lock'), 'utf8')
  const bloque = lock.match(/name = "tauri"\nversion = "([^"]+)"/)?.[1]
  if (!bloque) {
    throw new Error('no se encontró el crate tauri en mobile/src-tauri/Cargo.lock')
  }
  return bloque
}

function menor(version: string): string {
  return version.split('.').slice(0, 2).join('.')
}

describe('la versión de Tauri del APK', () => {
  test('el crate y @tauri-apps/api comparten versión menor', () => {
    const crate = versionDelCrateTauri()
    const api = versionEnBunLock('@tauri-apps/api')
    expect(
      menor(api),
      `@tauri-apps/api ${api} y el crate tauri ${crate} no comparten versión menor; ` +
        'el CLI aborta y el APK no se construye',
    ).toBe(menor(crate))
  })

  test('el crate y @tauri-apps/cli comparten versión menor', () => {
    const crate = versionDelCrateTauri()
    const cli = versionEnBunLock('@tauri-apps/cli')
    expect(
      menor(cli),
      `@tauri-apps/cli ${cli} y el crate tauri ${crate} no comparten versión menor`,
    ).toBe(menor(crate))
  })
})
