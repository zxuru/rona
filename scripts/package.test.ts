import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { assertReleaseFiles, hostPlatform, hostTarget, portableName } from './package'
import { dottedVersion, EMBEDDED_DIRECTORIES, TARGETS } from './package/binary'
import { artifactsIn, hashOf, writeChecksums } from './package/checksums'
import { manifiestoPortable } from './package/portable-manifest'
import { render, template } from './package/render'
import { unicoNombre } from './package/unico'
import { listWorkspaces, ROOT } from './workspaces'

/**
 * Un directorio temporal, dentro del repositorio y con su padre asegurado.
 *
 * `mkdtemp` **no crea el directorio padre**, y `.tmp/` no existe en un checkout
 * limpio: en el CI esto fallaba con `ENOENT` sólo a veces, según qué otro archivo
 * de prueba hubiera creado `.tmp` antes. Una prueba que pasa o falla según el
 * orden en que corran las demás no mide nada.
 */
async function tempDir(prefijo: string): Promise<string> {
  const base = join(ROOT, '.tmp')
  await mkdir(base, { recursive: true })

  return await mkdtemp(join(base, prefijo))
}

/**
 * Lo que estas pruebas defienden.
 *
 * El empaquetado tiene dos contratos que **no fallan cuando se rompen**: si el
 * nombre con el que se incrusta la interfaz deja de ser el que el CLI busca, el
 * ejecutable sale igual y sirve 404 en `/`; y si la lista de manifiestos que
 * `release-please` sincroniza se queda corta, se publica una release con un
 * paquete diciendo otra versión. Ninguno de los dos da un error: dan un producto
 * roto. Por eso se comparan aquí, que es leer los dos lados del contrato.
 */

describe('el nombre de los recursos incrustados', () => {
  test('los directorios que se incrustan se llaman como el CLI los busca', async () => {
    // El otro lado del contrato está en el paquete del CLI, que no se puede
    // importar desde aquí: `index.ts` arranca el servidor al cargarse. Se lee su
    // fuente, que es lo que hace el resto del repositorio para comprobar
    // fronteras.
    const fuente = await Bun.file(join(ROOT, 'packages', 'cli', 'src', 'resources.ts')).text()

    const esperados = ['EMBEDDED_WEB_DIR', 'EMBEDDED_MIGRATIONS_DIR'].map((nombre) => {
      const match = new RegExp(`${nombre}\\s*=\\s*'([^']+)'`).exec(fuente)
      const valor = match?.[1]

      if (valor === undefined) throw new Error(`${nombre} no está en resources.ts`)

      return valor
    })

    // `--asset` no sabe renombrar: lo incrustado se llama como el directorio de
    // origen. Si alguien mueve `packages/web/dist` a `packages/web/build`, el
    // basename cambia y el ejecutable se queda sin interfaz.
    expect(EMBEDDED_DIRECTORIES.map((ruta) => basename(ruta))).toEqual(esperados)
  })

  test('los dos directorios que se incrustan existen en el repositorio', async () => {
    const migraciones = EMBEDDED_DIRECTORIES[1]

    // Sólo se comprueba el que está versionado: el build de la interfaz no lo
    // está, y exigirlo obligaría a construir antes de correr las pruebas.
    expect(migraciones).toBeDefined()
    expect(
      await Array.fromAsync(new Bun.Glob('*.sql').scan({ cwd: migraciones as string })),
    ).not.toBeEmpty()
  })
})

describe('la lista de manifiestos de release-please', () => {
  test('nombra exactamente los diez paquetes, ni uno menos', async () => {
    const config = (await Bun.file(join(ROOT, 'release-please-config.json')).json()) as {
      packages?: Record<
        string,
        { 'extra-files'?: readonly { path: string; type?: string; jsonpath?: string }[] }
      >
    }

    const declarados = (config.packages?.['.']?.['extra-files'] ?? [])
      .map((entrada) => entrada.path)
      .filter((ruta) => ruta.startsWith('packages/'))
    const workspaces = (await listWorkspaces()).map(
      (workspace) => `packages/${basename(workspace.dir)}/package.json`,
    )

    // Un paquete que no esté aquí se queda en la versión vieja para siempre, y la
    // release sale con dos versiones distintas sin que nada avise.
    expect([...declarados].sort()).toEqual([...workspaces].sort())
  })

  test('el Cargo.toml del anfitrión se sube con el resto de versiones', async () => {
    const config = (await Bun.file(join(ROOT, 'release-please-config.json')).json()) as {
      packages?: Record<
        string,
        { 'extra-files'?: readonly { path: string; type?: string; jsonpath?: string }[] }
      >
    }

    const cargo = (config.packages?.['.']?.['extra-files'] ?? []).find(
      (entrada) => entrada.path === 'desktop/src-tauri/Cargo.toml',
    )

    // `release-please` sólo toca lo que está en esta lista. Sin el TOML, la
    // versión del anfitrión se queda atrás y `desktop.test.ts` —que compara las
    // dos— pone el PR de release en rojo.
    expect(cargo?.type).toBe('toml')
    expect(cargo?.jsonpath).toBe('$.package.version')
  })

  test('el Cargo.lock del anfitrión se actualiza y lleva la anotación', async () => {
    const config = (await Bun.file(join(ROOT, 'release-please-config.json')).json()) as {
      packages?: Record<
        string,
        { 'extra-files'?: readonly { path: string; type?: string; jsonpath?: string }[] }
      >
    }

    const lock = (config.packages?.['.']?.['extra-files'] ?? []).find(
      (entrada) => entrada.path === 'desktop/src-tauri/Cargo.lock',
    )

    // `desktop:build` compila con `--locked`: un lock atrasado no se corrige
    // solo y tumba los cuatro artefactos antes de compilar. El actualizador
    // genérico necesita la anotación para saber qué línea tocar.
    expect(lock?.type).toBe('generic')

    const root = (await Bun.file(join(ROOT, 'package.json')).json()) as { version: string }
    const texto = await Bun.file(join(ROOT, 'desktop/src-tauri/Cargo.lock')).text()

    expect(texto).toContain(`version = "${root.version}" # x-release-please-version`)
  })

  test('el manifiesto de release-please arranca en la versión del repositorio', async () => {
    const manifest = (await Bun.file(join(ROOT, '.release-please-manifest.json')).json()) as Record<
      string,
      string
    >
    const root = (await Bun.file(join(ROOT, 'package.json')).json()) as { version: string }

    expect(manifest['.']).toBe(root.version)
  })

  test('el CHANGELOG trae la sección de la versión que se va a publicar', async () => {
    // `release.yml` saca de aquí el cuerpo de la release con un `awk` que va de
    // `## [X.Y.Z]` al encabezado siguiente, y esta prueba usa **la misma regla**.
    // Si la versión sube y su sección no aparece —o el encabezado cambia de
    // forma—, la release se publica **sin cuerpo**: se ve en la página de
    // descargas, no en el CI, y por eso se comprueba aquí.
    const root = (await Bun.file(join(ROOT, 'package.json')).json()) as { version: string }
    const lineas = (await Bun.file(join(ROOT, 'CHANGELOG.md')).text()).split(/\r?\n/)

    let dentro = false
    const seccion: string[] = []

    for (const linea of lineas) {
      if (linea.startsWith(`## [${root.version}]`)) {
        dentro = true
        continue
      }

      if (dentro && linea.startsWith('## [')) dentro = false
      if (dentro) seccion.push(linea)
    }

    expect(seccion.join('\n').trim().length).toBeGreaterThan(0)
  })
})

describe('el nombre de los objetivos', () => {
  test('cada sistema y arquitectura que se publica tiene su objetivo', () => {
    expect(hostTarget('win32', 'x64')).toBe('windows-x64')
    expect(hostTarget('darwin', 'arm64')).toBe('darwin-arm64')
    expect(hostTarget('darwin', 'x64')).toBe('darwin-x64')
    expect(hostTarget('linux', 'x64')).toBe('linux-x64')
  })

  test('una máquina sin objetivo no devuelve cualquiera', () => {
    expect(hostTarget('linux', 'arm64')).toBeUndefined()
    expect(hostTarget('freebsd', 'x64')).toBeUndefined()
  })

  test('armar el artefacto portable sólo pide el mismo sistema, no la misma arquitectura', () => {
    // Es lo que permite que un `macos-latest` (arm64) arme también el `.zip` de
    // Intel, y por qué `hostPlatform` está separado de `hostTarget`.
    //
    // Y son dos nombres distintos para el mismo sistema: la clave de `TARGETS`
    // dice `darwin` —como Bun— y el archivo que se descarga dice `macos` —como lo
    // busca quien lo descarga—. Confundirlos deja a macOS sin artefacto, y sin
    // que nada avise: simplemente no se arma.
    expect(hostTarget('darwin', 'arm64')).toBe('darwin-arm64')
    expect(hostPlatform('darwin')).toBe('macos')
    expect(hostPlatform('win32')).toBe('windows')
    expect(hostPlatform('freebsd')).toBeUndefined()

    for (const clave of ['darwin-arm64', 'darwin-x64']) {
      expect(TARGETS[clave]?.platform).toBe(hostPlatform('darwin'))
    }

    expect(TARGETS['windows-x64']?.platform).toBe(hostPlatform('win32'))
    expect(TARGETS['linux-x64']?.platform).toBe(hostPlatform('linux'))
  })

  test('el nombre del artefacto dice la versión, el sistema y la arquitectura', () => {
    expect(portableName('1.2.3', TARGETS['darwin-arm64'] as never)).toBe(
      'rona-1.2.3-macos-arm64.zip',
    )
    expect(portableName('1.2.3', TARGETS['linux-x64'] as never)).toBe(
      'rona-1.2.3-linux-x64.AppImage',
    )
    // El de Windows es el archivo único, con el mismo nombre que copia
    // `package:unico`; si los dos se separan, la release publica un nombre y el
    // actualizador busca otro.
    expect(portableName('1.2.3', TARGETS['windows-x64'] as never)).toBe(
      'rona-1.2.3-windows-x64.exe',
    )
    // Y el nombre que copia `package:unico` es el mismo: si se separan, la release
    // publica un archivo y `latest.json` anuncia otro.
    expect(portableName('1.2.3', TARGETS['windows-x64'] as never)).toBe(unicoNombre('1.2.3'))
  })
})

describe('la versión de cuatro números', () => {
  test('rellena con ceros hasta cuatro', () => {
    expect(dottedVersion('1.2.3')).toBe('1.2.3.0')
  })

  test('un preestreno se recorta en vez de inventarse el cuarto número', () => {
    expect(dottedVersion('1.2.3-rc.1')).toBe('1.2.3.0')
    expect(dottedVersion('2.0.0+build.5')).toBe('2.0.0.0')
  })
})

describe('el manifiesto latest.json', () => {
  test('las dos entradas de Windows apuntan al mismo .exe portable', () => {
    const resultado = manifiestoPortable(
      '1.2.3',
      'firma-portable\n',
      'https://x/portable',
      '2026-01-02T03:04:05.000Z',
    )

    expect(resultado.version).toBe('1.2.3')
    expect(resultado.pub_date).toBe('2026-01-02T03:04:05.000Z')
    expect(resultado.platforms).toEqual({
      'windows-x86_64': { url: 'https://x/portable', signature: 'firma-portable' },
      'windows-x86_64-portable': { url: 'https://x/portable', signature: 'firma-portable' },
    })
  })

  test('sin versión, firma o URL se rechaza, en vez de publicar un manifiesto roto', () => {
    expect(() => manifiestoPortable('', 'firma', 'url', 'fecha')).toThrow(/faltan/)
    expect(() => manifiestoPortable('1.2.3', '', 'url', 'fecha')).toThrow(/faltan/)
    expect(() => manifiestoPortable('1.2.3', 'firma', '', 'fecha')).toThrow(/faltan/)
  })
})

describe('los checksums', () => {
  test('cada línea lleva el hash y el nombre, comprobable con sha256sum -c', async () => {
    const dir = await tempDir('checksums-')

    try {
      await writeFile(join(dir, 'uno.bin'), 'contenido uno')
      await writeFile(join(dir, 'dos.bin'), 'contenido dos')

      const archivos = await artifactsIn(dir)
      expect(archivos).toHaveLength(2)

      const puestos = await writeChecksums(archivos, join(dir, 'SHA256SUMS.txt'))
      expect(puestos).toBe(2)

      const lineas = (await Bun.file(join(dir, 'SHA256SUMS.txt')).text())
        .split('\n')
        .filter((linea) => linea !== '' && !linea.startsWith('#'))

      expect(lineas).toHaveLength(2)
      // Dos espacios entre el hash y el nombre: es lo que espera `sha256sum -c`, y
      // con uno solo no reconoce el formato.
      for (const linea of lineas) {
        const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(linea)
        expect(match, linea).not.toBeNull()

        expect(match?.[1]).toBe(await hashOf(join(dir, match?.[2] ?? '')))
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('el resumen no se resume a sí mismo', async () => {
    const dir = await tempDir('checksums-')

    try {
      await writeFile(join(dir, 'uno.bin'), 'contenido')
      await writeChecksums(await artifactsIn(dir), join(dir, 'SHA256SUMS.txt'))

      expect((await artifactsIn(dir)).map((ruta) => basename(ruta))).toEqual(['uno.bin'])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('un archivo vacío se rechaza: su hash sería válido y el release estaría roto', async () => {
    const dir = await tempDir('checksums-')

    try {
      await writeFile(join(dir, 'vacio.exe'), '')

      await expect(
        writeChecksums([join(dir, 'vacio.exe')], join(dir, 'SHA256SUMS.txt')),
      ).rejects.toThrow(/vacío/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('las plantillas de los artefactos', () => {
  test('sustituye los marcadores', () => {
    expect(render('rona __VERSION__ (__ARCH__)', { VERSION: '1.2.3', ARCH: 'amd64' })).toBe(
      'rona 1.2.3 (amd64)',
    )
  })

  test('un marcador sin valor es un error y no un texto absurdo dentro del artefacto', () => {
    expect(() => render('rona __VERSION__ __ARCH__', { VERSION: '1.2.3' })).toThrow(/__ARCH__/)
  })

  test('el Info.plist del repositorio se rellena y no declara la aplicación como agente', async () => {
    const texto = render(await template('macos/Info.plist'), {
      VERSION: '1.2.3',
      BUNDLE_VERSION: '1.2.3.0',
    })

    expect(texto).toContain('<string>io.github.zxuru.rona</string>')
    expect(texto).toContain('<string>rona</string>')
    expect(texto).toContain('<string>1.2.3.0</string>')
    // `LSUIElement` convertiría la aplicación en un agente sin icono en el Dock,
    // y el Dock es lo único desde donde se puede cerrar: no es una aplicación de
    // Cocoa y no tiene menú ni «Salir». Se busca la **clave** y no la palabra: la
    // plantilla la nombra en un comentario para contar justo esto.
    expect(texto).not.toContain('<key>LSUIElement</key>')
  })
})

describe('lo que se publica', () => {
  test('un directorio en el directorio de la release se rechaza', async () => {
    const dir = await tempDir('release-')

    try {
      await writeFile(join(dir, 'rona-1.2.3-windows-x64.exe'), 'portable')
      await mkdir(join(dir, 'rona.app'), { recursive: true })

      // `gh release upload release/*` no sabe subir un directorio, y el `.app` de
      // macOS se armaba justo ahí: la release habría fallado al final, con los
      // artefactos de las tres plataformas ya compilados.
      await expect(assertReleaseFiles(dir)).rejects.toThrow(/no es un archivo/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('sólo archivos sueltos pasa, y los devuelve', async () => {
    const dir = await tempDir('release-')

    try {
      await writeFile(join(dir, 'rona-1.2.3-macos-arm64.zip'), 'comprimido')
      await writeFile(join(dir, 'SHA256SUMS.txt'), 'hashes')

      // Ordenado en la prueba y no en la función: `readdir` no promete orden, y
      // exigirlo ahí sería pedirle a una lectura del disco algo que no da.
      expect([...(await assertReleaseFiles(dir))].sort()).toEqual([
        'SHA256SUMS.txt',
        'rona-1.2.3-macos-arm64.zip',
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('el icono de Windows', () => {
  test('el `.ico` del ejecutable lleva el de 256, que es el que enseña el explorador', async () => {
    const bytes = new Uint8Array(
      await Bun.file(join(ROOT, 'packaging', 'icons', 'icon.ico')).arrayBuffer(),
    )
    const entradas = bytes[4] ?? 0
    const tamanos = Array.from({ length: entradas }, (_, i) => bytes[6 + i * 16] ?? 0)

    expect(tamanos).toContain(0)
  })

  test('el directorio del .ico va en little-endian, que es lo que costó dos fallos', async () => {
    // Esto es lo que estaba mal: el tamaño y la posición de cada entrada se
    // escribían en big-endian, y con los números del revés el inyector de recursos
    // de Bun producía un ejecutable de 2,66 GB.
    const bytes = new Uint8Array(
      await Bun.file(join(ROOT, 'packaging', 'icons', 'icon.ico')).arrayBuffer(),
    )
    const entradas = bytes[4] ?? 0
    let esperado = 6 + entradas * 16

    for (let i = 0; i < entradas; i++) {
      const e = 6 + i * 16
      const bytes32 = (o: number): number =>
        ((bytes[o] ?? 0) |
          ((bytes[o + 1] ?? 0) << 8) |
          ((bytes[o + 2] ?? 0) << 16) |
          ((bytes[o + 3] ?? 0) << 24)) >>>
        0

      expect(bytes32(e + 12), `entrada ${i}: posición`).toBe(esperado)
      esperado += bytes32(e + 8)
    }

    // Y las entradas llenan el archivo justo: sin huecos ni sobras.
    expect(esperado, 'el directorio no llena el archivo').toBe(bytes.byteLength)
  })
})

describe('la acción compuesta de las herramientas', () => {
  const ACCION = join(ROOT, '.github', 'actions', 'herramientas', 'action.yml')

  /**
   * `actionlint` es un linter de **workflows** y no mira los metadatos de una
   * acción compuesta, así que estas dos cosas se comprueban aquí. Las dos son
   * fallos que no se ven hasta que el trabajo falla en GitHub, y con un mensaje
   * que no dice cuál es el archivo.
   */
  test('todos los pasos con `run` declaran `shell`, que GitHub exige', async () => {
    const accion = Bun.YAML.parse(await Bun.file(ACCION).text()) as {
      runs?: { using?: string; steps?: readonly { run?: string; shell?: string }[] }
    }

    expect(accion.runs?.using).toBe('composite')

    const pasos = accion.runs?.steps ?? []
    expect(pasos.length).toBeGreaterThan(0)

    for (const paso of pasos) {
      if (paso.run !== undefined) expect(paso.shell, 'un paso con run y sin shell').toBeDefined()
    }
  })

  test('nada se descarga sin comprobar su SHA256', async () => {
    const texto = await Bun.file(ACCION).text()

    const descargas = [...texto.matchAll(/curl\s+-fsSL\s+-o\s+(\S+)/g)].map((m) => m[1])
    // Sin las comillas: el hash va dentro de un `echo "…"` para poder pasarlo por
    // la tubería a `sha256sum -c -`, y `\S+` se llevaría la de cierre.
    const hashes = [...texto.matchAll(/([0-9a-f]{64})\s{2}([^\s"]+)/g)]

    // Un `curl` sin su `sha256sum -c` es un binario de internet ejecutándose en el
    // runner sin nada que lo ate a una versión: la versión en la URL sola no basta,
    // porque un archivo publicado se puede reemplazar.
    expect(descargas.length).toBeGreaterThan(0)
    expect(hashes).toHaveLength(descargas.length)

    for (const descarga of descargas) {
      expect(hashes.map((m) => m[2])).toContain(descarga)
    }
  })
})

describe('el smoke del ejecutable', () => {
  test('crea el temporal antes de mkdtemp', async () => {
    // La release no corre `bun test`, que es lo que creaba `.tmp` de rebote en el
    // CI. Sin este `mkdir`, `mkdtemp` falla con ENOENT en un runner limpio y el
    // ejecutable no se llega a probar.
    const smoke = await Bun.file(join(ROOT, 'scripts', 'package', 'smoke.ts')).text()

    expect(smoke).toContain('await mkdir(base, { recursive: true })')
    expect(smoke).toContain("mkdtemp(join(base, 'package-smoke-'))")
  })
})
