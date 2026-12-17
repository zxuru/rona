#!/usr/bin/env bun
/**
 * La versión, en un solo sitio.
 *
 * La raíz manda. `sync` copia su versión a los paquetes de `packages/`, `check`
 * falla si alguno se desvió, `set` cambia la raíz y sincroniza, y `current` la
 * imprime. El cliente nativo (`nativo/CMakeLists.txt`) lee la versión de este
 * mismo `package.json` al configurar CMake y no guarda una copia propia.
 *
 * Uso:
 *   bun run version:check [vX.Y.Z]
 *   bun run version:sync
 *   bun run version:set X.Y.Z
 */

import { join } from 'node:path'
import { listWorkspaces, ROOT } from './workspaces'

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

export interface Manifest {
  readonly name: string
  readonly path: string
  readonly version: string | undefined
}

export interface VersionIO {
  readonly out: (line: string) => void
  readonly err: (line: string) => void
}

const ROOT_MANIFEST = join(ROOT, 'package.json')

function parseManifest(path: string, raw: string, fallbackName: string): Manifest {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch (error) {
    throw new Error(`${path} no es JSON válido: ${error instanceof Error ? error.message : error}`)
  }

  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(`${path} no contiene un objeto JSON`)
  }

  const record = data as Record<string, unknown>
  return {
    name: typeof record.name === 'string' && record.name !== '' ? record.name : fallbackName,
    path,
    version: typeof record.version === 'string' ? record.version : undefined,
  }
}

export async function readManifests(): Promise<readonly Manifest[]> {
  const root = parseManifest(ROOT_MANIFEST, await Bun.file(ROOT_MANIFEST).text(), 'rona')
  const paquetes: Manifest[] = []

  for (const workspace of await listWorkspaces()) {
    const path = join(workspace.dir, 'package.json')
    paquetes.push(parseManifest(path, await Bun.file(path).text(), workspace.name))
  }

  return [root, ...paquetes]
}

/** Los paquetes cuya versión no coincide con la de la raíz. */
export function divergences(root: Manifest, packages: readonly Manifest[]): readonly Manifest[] {
  return packages.filter((manifest) => manifest.version !== root.version)
}

/** Problema entre la versión de la raíz y el tag `vX.Y.Z`, si lo hay. */
export function tagProblem(version: string, tag: string): string | undefined {
  if (tag === `v${version}` || tag === version) return undefined
  return `el tag ${tag} no coincide con la versión ${version}`
}

/** Devuelve el `package.json` con la versión cambiada, o el mismo texto si ya coincide. */
export function withVersion(raw: string, version: string): string {
  const data: unknown = JSON.parse(raw)
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('el manifiesto no es un objeto JSON')
  }

  const record = data as Record<string, unknown>
  if (record.version === version) return raw

  record.version = version
  const sangria = raw.includes('\n  "') ? 2 : 2
  return `${JSON.stringify(record, null, sangria)}\n`
}

export async function writeVersion(
  manifest: Manifest,
  version: string,
): Promise<string | undefined> {
  const raw = await Bun.file(manifest.path).text()
  const actualizado = withVersion(raw, version)
  if (actualizado === raw) return undefined
  await Bun.write(manifest.path, actualizado)
  return `${manifest.name}: ${manifest.version ?? '(sin versión)'} → ${version}`
}

function requireVersion(value: string | undefined): string {
  if (value === undefined || !SEMVER.test(value)) {
    throw new Error(`"${value ?? ''}" no es una versión semver (se espera, por ejemplo, 1.2.3)`)
  }
  return value
}

export async function main(argv: readonly string[], io: VersionIO): Promise<number> {
  const [comando, argumento] = argv
  const manifests = await readManifests()
  const [root, ...packages] = manifests

  if (root === undefined || root.version === undefined) {
    io.err('la raíz del repositorio no declara versión en package.json')
    return 1
  }

  switch (comando) {
    case 'current':
      io.out(root.version)
      return 0

    case 'check': {
      let fallo = false

      for (const manifest of divergences(root, packages)) {
        io.err(
          `${manifest.name} dice ${manifest.version ?? '(sin versión)'} y la raíz ${root.version}`,
        )
        fallo = true
      }

      if (argumento !== undefined) {
        const problema = tagProblem(root.version, argumento)
        if (problema !== undefined) {
          io.err(problema)
          fallo = true
        }
      }

      if (fallo) {
        io.err('bun run version:sync para ponerlos de acuerdo')
        return 1
      }

      io.out(`version ${root.version}: la raíz y los ${packages.length} paquetes coinciden`)
      return 0
    }

    case 'sync': {
      const cambios: string[] = []
      for (const manifest of packages) {
        const cambio = await writeVersion(manifest, root.version)
        if (cambio !== undefined) cambios.push(cambio)
      }

      io.out(
        cambios.length === 0
          ? `version ${root.version}: ya estaba sincronizada`
          : `version ${root.version}:\n${cambios.join('\n')}`,
      )
      return 0
    }

    case 'set': {
      const version = requireVersion(argumento)
      const cambio = await writeVersion(root, version)
      const cambios: string[] = cambio === undefined ? [] : [cambio]

      for (const manifest of packages) {
        const aplicado = await writeVersion(manifest, version)
        if (aplicado !== undefined) cambios.push(aplicado)
      }

      io.out(`version ${version}:\n${cambios.join('\n')}`)
      return 0
    }

    default:
      io.err('uso: version.ts <current|check [tag]|sync|set X.Y.Z>')
      return 2
  }
}

if (import.meta.main) {
  const io: VersionIO = {
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  }

  process.exitCode = await main(Bun.argv.slice(2), io).catch((error: unknown) => {
    io.err(error instanceof Error ? error.message : String(error))
    return 1
  })
}
