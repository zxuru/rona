import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  divergences,
  type Manifest,
  main,
  readManifests,
  tagProblem,
  type VersionIO,
  withVersion,
  writeVersion,
} from './version'
import { ROOT } from './workspaces'

function memoria(): { io: VersionIO; lineas: string[]; errores: string[] } {
  const lineas: string[] = []
  const errores: string[] = []
  return {
    lineas,
    errores,
    io: { out: (l) => lineas.push(l), err: (l) => errores.push(l) },
  }
}

describe('withVersion', () => {
  test('cambia sólo la versión y conserva el resto del manifiesto', () => {
    const original = `${JSON.stringify({ name: '@rona/x', version: '1.0.0', private: true }, null, 2)}\n`
    const salida = withVersion(original, '2.3.4')
    expect(JSON.parse(salida)).toEqual({ name: '@rona/x', version: '2.3.4', private: true })
  })

  test('si la versión ya coincide devuelve el texto tal cual', () => {
    const original = '{"name":"x","version":"1.0.0"}\n'
    expect(withVersion(original, '1.0.0')).toBe(original)
  })
})

describe('divergences y tagProblem', () => {
  test('señala sólo los manifiestos que no coinciden con la raíz', () => {
    const root: Manifest = { name: 'rona', path: 'package.json', version: '1.2.3' }
    const packages: Manifest[] = [
      { name: '@rona/a', path: 'a/package.json', version: '1.2.3' },
      { name: '@rona/b', path: 'b/package.json', version: '1.2.2' },
      { name: '@rona/c', path: 'c/package.json', version: undefined },
    ]
    expect(divergences(root, packages).map((m) => m.name)).toEqual(['@rona/b', '@rona/c'])
  })

  test('el tag tiene que ser vX.Y.Z o X.Y.Z', () => {
    expect(tagProblem('1.2.3', 'v1.2.3')).toBeUndefined()
    expect(tagProblem('1.2.3', '1.2.3')).toBeUndefined()
    expect(tagProblem('1.2.3', 'v1.2.4')).toContain('no coincide')
  })
})

describe('writeVersion y main', () => {
  test('escribe la versión en un manifiesto temporal y main la ve', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rona-version-'))
    try {
      const path = join(dir, 'package.json')
      await writeFile(path, `${JSON.stringify({ name: '@rona/x', version: '0.1.0' }, null, 2)}\n`)
      const cambio = await writeVersion({ name: '@rona/x', path, version: '0.1.0' }, '0.2.0')
      expect(cambio).toContain('0.1.0 → 0.2.0')
      expect(JSON.parse(await Bun.file(path).text()).version).toBe('0.2.0')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('check revisa el repositorio y current imprime la versión de la raíz', async () => {
    const salida = memoria()
    expect(await main(['current'], salida.io)).toBe(0)
    expect(salida.lineas[0]).toMatch(/^\d+\.\d+\.\d+/)

    const check = memoria()
    expect(await main(['check'], check.io)).toBe(0)
    expect(check.errores).toEqual([])

    const manifiestos = await readManifests()
    expect(manifiestos.length).toBeGreaterThan(1)
    expect(new Set(manifiestos.map((m) => m.version)).size).toBe(1)
  })

  test('un comando desconocido devuelve 2 y una versión inválida falla', async () => {
    const malo = memoria()
    expect(await main(['otro'], malo.io)).toBe(2)
    expect(malo.errores[0]).toContain('uso:')
    await expect(main(['set', 'no-es-semver'], memoria().io)).rejects.toThrow('semver')
  })

  test('el cliente nativo toma la versión de package.json sin duplicarla', async () => {
    const paquete = JSON.parse(await Bun.file(join(ROOT, 'package.json')).text()) as {
      version: string
    }
    const cmake = await Bun.file(join(ROOT, 'nativo/CMakeLists.txt')).text()
    const main = await Bun.file(join(ROOT, 'nativo/src/main.cpp')).text()
    const qml = await Bun.file(join(ROOT, 'nativo/qml/Main.qml')).text()

    expect(cmake).toContain('../package.json')
    expect(cmake).toContain('CMAKE_CONFIGURE_DEPENDS')
    expect(cmake).toMatch(/RONA_VERSION="\$\{RONA_VERSION\}"/)
    expect(main).toContain('QStringLiteral(RONA_VERSION)')
    expect(main).toContain('versionAplicacion')
    expect(main).not.toContain(`"${paquete.version}"`)
    expect(qml).toContain('versionAplicacion')
    expect(qml).not.toContain(`v${paquete.version}`)
  })
})
