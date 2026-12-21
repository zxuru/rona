/**
 * El núcleo no puede depender de una plataforma.
 *
 * `packages/core` lo comparten el servidor Bun, el cliente nativo y cualquier
 * adaptador que venga después. Un `node:fs` o un `Bun.file` aquí obligaría a
 * fingir medio Node en el teléfono y volvería a atar el dominio a una cáscara.
 * La prueba recorre el árbol para que el límite no dependa de que alguien lo
 * recuerde en la revisión.
 */

import { describe, expect, test } from 'bun:test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = fileURLToPath(new URL('.', import.meta.url))

async function archivos(relative: string): Promise<readonly string[]> {
  const entradas = await readdir(join(RAIZ, relative), { withFileTypes: true })
  const salida: string[] = []

  for (const entrada of entradas) {
    const path = relative === '' ? entrada.name : `${relative}/${entrada.name}`

    if (entrada.isDirectory()) {
      salida.push(...(await archivos(path)))
      continue
    }

    if (!entrada.name.endsWith('.ts') || entrada.name.endsWith('.test.ts')) continue
    salida.push(path)
  }

  return salida
}

describe('la frontera del núcleo', () => {
  test('ningún módulo de producción importa Node o Bun', async () => {
    const culpables: string[] = []

    for (const path of await archivos('')) {
      const texto = await readFile(join(RAIZ, path), 'utf8')

      if (/from ['"]node:/.test(texto) || /from ['"]bun:/.test(texto)) {
        culpables.push(path)
      }
    }

    expect(culpables).toEqual([])
  })

  test('ningún módulo de producción importa una cáscara', async () => {
    const prohibidos = ['@tauri-apps/', 'hono', 'react', 'react-dom']

    for (const path of await archivos('')) {
      const texto = await readFile(join(RAIZ, path), 'utf8')

      for (const prohibido of prohibidos) {
        expect(texto.includes(`from '${prohibido}`), `${path}: ${prohibido}`).toBe(false)
      }
    }
  })
})
