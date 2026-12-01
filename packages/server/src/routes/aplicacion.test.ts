import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import {
  type AplicacionDeps,
  guionDeAcceso,
  NOMBRE_ACCESO,
  type PlanDeAcceso,
  partesDeVersion,
  planDeAcceso,
  registerAplicacionRoutes,
  versionMasNueva,
} from './aplicacion'

const PLAN: PlanDeAcceso = {
  destino: 'C:\\Users\\ana\\Desktop\\RoNa.lnk',
  objetivo: 'C:\\Users\\ana\\.bun\\bin\\bun.exe',
  argumentos: '"C:\\repo\\packages\\cli\\src\\index.ts"',
  carpeta: 'C:\\repo',
  icono: 'C:\\repo\\packaging\\icons\\icon.ico',
}

function app(deps: AplicacionDeps): Hono {
  const aplicacion = new Hono()

  registerAplicacionRoutes(aplicacion, deps)

  return aplicacion
}

describe('versiones', () => {
  test('lee la parte numérica aunque venga con v o con preestreno', () => {
    expect(partesDeVersion('v0.12.0')).toEqual([0, 12, 0])
    expect(partesDeVersion('1.2.3-rc.1')).toEqual([1, 2, 3])
    expect(partesDeVersion('texto')).toEqual([0])
  })

  test('sólo avisa de una versión estrictamente mayor', () => {
    expect(versionMasNueva('0.12.0', '0.13.0')).toBe(true)
    expect(versionMasNueva('0.12.0', '0.12.1')).toBe(true)
    expect(versionMasNueva('0.12.0', '0.12')).toBe(false)
    expect(versionMasNueva('0.12.0', '0.11.9')).toBe(false)
    expect(versionMasNueva('1.0.0', '1.0.0')).toBe(false)
  })
})

describe('plan del acceso directo', () => {
  test('en Windows apunta al mismo ejecutable y al mismo directorio', () => {
    const plan = planDeAcceso({
      version: '0.12.0',
      plataforma: 'win32',
      escritorio: 'C:\\Users\\ana\\Desktop',
      ejecutable: 'C:/Users/ana/.bun/bin/bun.exe',
      entrada: 'C:\\repo\\packages\\cli\\src\\index.ts',
      carpeta: 'C:\\repo',
    })

    expect(plan?.destino.endsWith(NOMBRE_ACCESO)).toBe(true)
    expect(plan?.objetivo).toContain('bun.exe')
    expect(plan?.argumentos).toContain('index.ts')
    expect(plan?.carpeta).toBe('C:\\repo')
  })

  test('con el exe empaquetado no hay argumentos', () => {
    const plan = planDeAcceso({
      version: '0.12.0',
      plataforma: 'win32',
      escritorio: 'C:\\Users\\ana\\Desktop',
      ejecutable: 'C:\\Programas\\RoNa\\rona.exe',
      entrada: undefined,
      carpeta: 'C:\\Programas\\RoNa',
    })

    expect(plan?.argumentos).toBe('')
  })

  test('en otros sistemas no se ofrece', () => {
    expect(planDeAcceso({ version: '0.12.0', plataforma: 'linux' })).toBeUndefined()
  })

  test('el guion escapa las comillas simples de la ruta', () => {
    const guion = guionDeAcceso({ ...PLAN, destino: "C:\\Users\\O'Hara\\Desktop\\RoNa.lnk" })

    expect(guion).toContain("'C:\\Users\\O''Hara\\Desktop\\RoNa.lnk'")
    expect(guion).toContain('$s.Save()')
  })
})

describe('GET /api/aplicacion/acceso', () => {
  test('dice si está soportado y si ya existe', async () => {
    const respuesta = await app({
      version: '0.12.0',
      plataforma: 'win32',
      escritorio: 'C:\\Users\\ana\\Desktop',
      ejecutable: 'C:\\Programas\\RoNa\\rona.exe',
      existe: () => true,
    }).request('/api/aplicacion/acceso')

    expect(respuesta.status).toBe(200)
    expect(await respuesta.json()).toMatchObject({ soportado: true, existe: true })
  })
})

describe('POST /api/aplicacion/acceso', () => {
  test('crea el acceso sólo cuando se pide', async () => {
    const creados: PlanDeAcceso[] = []
    const respuesta = await app({
      version: '0.12.0',
      plataforma: 'win32',
      escritorio: 'C:\\Users\\ana\\Desktop',
      ejecutable: 'C:\\Programas\\RoNa\\rona.exe',
      crear: (plan) => creados.push(plan),
    }).request('/api/aplicacion/acceso', { method: 'POST' })

    expect(respuesta.status).toBe(201)
    expect(creados).toHaveLength(1)
    expect(creados[0]?.destino.endsWith(NOMBRE_ACCESO)).toBe(true)
  })

  test('un sistema sin soporte lo dice y no crea nada', async () => {
    const respuesta = await app({ version: '0.12.0', plataforma: 'linux' }).request(
      '/api/aplicacion/acceso',
      { method: 'POST' },
    )

    expect(respuesta.status).toBe(501)
  })

  test('un fallo al crear se cuenta con su motivo', async () => {
    const respuesta = await app({
      version: '0.12.0',
      plataforma: 'win32',
      escritorio: 'C:\\Users\\ana\\Desktop',
      ejecutable: 'C:\\Programas\\RoNa\\rona.exe',
      crear: () => {
        throw new Error('disco lleno')
      },
    }).request('/api/aplicacion/acceso', { method: 'POST' })

    expect(respuesta.status).toBe(500)
    expect(await respuesta.json()).toMatchObject({ error: 'disco lleno' })
  })
})

describe('GET /api/aplicacion/actualizacion', () => {
  test('avisa cuando la última publicación es más nueva', async () => {
    const respuesta = await app({
      version: '0.12.0',
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            tag_name: 'v0.13.0',
            html_url: 'https://github.com/zxuru/rona/releases/tag/v0.13.0',
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    }).request('/api/aplicacion/actualizacion')

    expect(await respuesta.json()).toMatchObject({
      actual: '0.12.0',
      ultima: '0.13.0',
      hayNueva: true,
      consultado: true,
    })
  })

  test('sin respuesta no dice «al día»: dice que no se pudo', async () => {
    const respuesta = await app({
      version: '0.12.0',
      fetchImpl: (async () => {
        throw new Error('sin red')
      }) as unknown as typeof fetch,
    }).request('/api/aplicacion/actualizacion')

    expect(await respuesta.json()).toMatchObject({ consultado: false, hayNueva: false })
  })

  test('da el enlace del APK de teléfono y no el del escritorio', async () => {
    const respuesta = await app({
      version: '0.12.0',
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            tag_name: 'v0.13.0',
            html_url: 'https://github.com/zxuru/rona/releases/tag/v0.13.0',
            assets: [
              { name: 'rona-0.13.0-windows-x64.exe', browser_download_url: 'https://x/exe' },
              {
                name: 'rona-0.13.0-android-arm64.apk',
                browser_download_url: 'https://x/apk',
              },
              { name: 'SHA256SUMS.txt', browser_download_url: 'https://x/sums' },
            ],
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    }).request('/api/aplicacion/actualizacion')

    expect(await respuesta.json()).toMatchObject({
      apk: 'https://x/apk',
      url: 'https://github.com/zxuru/rona/releases/tag/v0.13.0',
    })
  })

  test('sin APK publicado el campo queda nulo y la página sigue disponible', async () => {
    const respuesta = await app({
      version: '0.12.0',
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            tag_name: 'v0.13.0',
            html_url: 'https://github.com/zxuru/rona/releases/tag/v0.13.0',
            assets: [
              { name: 'rona-0.13.0-windows-x64.exe', browser_download_url: 'https://x/exe' },
            ],
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    }).request('/api/aplicacion/actualizacion')

    expect(await respuesta.json()).toMatchObject({ apk: null, hayNueva: true })
  })
})
