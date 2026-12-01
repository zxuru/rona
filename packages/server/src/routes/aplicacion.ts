/**
 * La aplicación como objeto: su acceso directo y si hay una versión nueva.
 *
 * Dos cosas que el usuario pide y que no son del catálogo:
 *
 * 1. **Un icono en el escritorio, sólo si lo quiere.** Nada se crea al arrancar:
 *    la ruta `POST` es la que lo hace, y sólo se llama desde un botón. En Linux y
 *    macOS esta instalación todavía no sabe crearlo y lo dice con `soportado:
 *    false`, en vez de fingir que lo hizo.
 * 2. **Saber si hay actualización sin adivinar.** La consulta la hace el servidor
 *    y no el navegador: así no depende de CORS ni del bloqueo de terceros, y la
 *    respuesta trae la versión publicada, la que corre aquí y la página de
 *    descarga. Un fallo de red no se convierte en «estás al día»: se devuelve
 *    `consultado: false`.
 *
 * El acceso directo apunta al **mismo ejecutable y el mismo directorio de
 * trabajo** con los que corre esto. Si se lanza desde el repositorio, el icono
 * vuelve a lanzar `bun` con el mismo punto de entrada; si se lanza desde el exe
 * empaquetado, apunta al exe. Un icono que arranca otra instalación parecería
 * funcionar y estaría usando otra base de datos.
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import {
  accesoDirectoResponseSchema,
  actualizacionResponseSchema,
  errorResponseSchema,
} from '@rona/core'
import type { Hono } from 'hono'

/** El repositorio del que se leen las versiones publicadas. */
export const REPOSITORIO = 'zxuru/rona'

/** Nombre del archivo del icono. */
export const NOMBRE_ACCESO = 'RoNa.lnk'

/** Lo que se espera a GitHub. Más que esto es una consulta colgada. */
export const ESPERA_ACTUALIZACION_MS = 5_000

export interface PlanDeAcceso {
  /** Dónde se guarda el `.lnk`. */
  readonly destino: string
  /** Qué se ejecuta al abrirlo. */
  readonly objetivo: string
  /** Los argumentos, ya en una cadena como la guarda Windows. */
  readonly argumentos: string
  readonly carpeta: string
  /** El `.ico`, si se encontró; si no, el icono del propio ejecutable. */
  readonly icono: string | undefined
}

export interface AplicacionDeps {
  readonly version: string
  /** Inyectable para las pruebas. */
  readonly plataforma?: NodeJS.Platform
  readonly entorno?: Record<string, string | undefined>
  readonly hogar?: string
  /** El escritorio, ya resuelto; en pruebas evita depender del perfil real. */
  readonly escritorio?: string
  readonly ejecutable?: string
  readonly entrada?: string | undefined
  readonly carpeta?: string
  readonly crear?: (plan: PlanDeAcceso) => void
  readonly existe?: (ruta: string) => boolean
  readonly fetchImpl?: typeof fetch
}

/** El escritorio del usuario, con la redirección de OneDrive si la hay. */
export function escritorio(
  entorno: Record<string, string | undefined> = process.env,
  hogar: string = homedir(),
): string {
  const oneDrive = entorno.OneDrive

  if (oneDrive !== undefined && oneDrive !== '') {
    const redirigido = join(oneDrive, 'Desktop')

    if (existsSync(redirigido)) return redirigido
  }

  return join(hogar, 'Desktop')
}

/**
 * El plan del acceso directo, o `undefined` si este sistema no lo soporta.
 *
 * Todo sale de cómo corre el proceso: no hay ningún dato del cliente que pueda
 * acabar en el comando, y por eso no hay inyección posible.
 */
export function planDeAcceso(deps: AplicacionDeps): PlanDeAcceso | undefined {
  if ((deps.plataforma ?? process.platform) !== 'win32') return undefined

  const ejecutable = deps.ejecutable ?? process.execPath
  const entrada = deps.entrada ?? process.argv[1]
  const carpeta = deps.carpeta ?? process.cwd()
  // Se normalizan las dos barras: el plan se puede construir fuera de Windows
  // (pruebas) y `basename` sólo parte el separador del sistema que lo ejecuta.
  const esBun = basename(ejecutable.replaceAll('\\', '/')).toLowerCase().startsWith('bun')
  const icono = join(carpeta, 'packaging', 'icons', 'icon.ico')

  return {
    destino: join(
      deps.escritorio ?? escritorio(deps.entorno ?? process.env, deps.hogar ?? homedir()),
      NOMBRE_ACCESO,
    ),
    objetivo: ejecutable,
    // Con `bun`, el acceso tiene que decir qué archivo ejecutar. Con el exe
    // empaquetado, ningún argumento: él ya sabe arrancar.
    argumentos: esBun && entrada !== undefined ? `"${entrada}"` : '',
    carpeta,
    icono: existsSync(icono) ? icono : undefined,
  }
}

/** Un literal de PowerShell con comillas simples escapadas. */
function literal(valor: string): string {
  return `'${valor.replaceAll("'", "''")}'`
}

/** El guion de PowerShell que crea el `.lnk` con el shell de Windows. */
export function guionDeAcceso(plan: PlanDeAcceso): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    '$w = New-Object -ComObject WScript.Shell',
    `$s = $w.CreateShortcut(${literal(plan.destino)})`,
    `$s.TargetPath = ${literal(plan.objetivo)}`,
    `$s.Arguments = ${literal(plan.argumentos)}`,
    `$s.WorkingDirectory = ${literal(plan.carpeta)}`,
    `$s.IconLocation = ${literal(plan.icono ?? plan.objetivo)}`,
    "$s.Description = 'RoNa'",
    '$s.Save()',
  ].join('\n')
}

/**
 * Crea el acceso con PowerShell.
 *
 * `-NoProfile` no es adorno: un perfil con `Set-StrictMode` o un alias cambiado
 * puede romper un guion que no tiene por qué leer la configuración de nadie.
 */
export function crearConPowerShell(plan: PlanDeAcceso): void {
  const proceso = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', guionDeAcceso(plan)],
    { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' },
  )

  if (proceso.status !== 0) {
    const salida = (proceso.stderr ?? '').trim()

    throw new Error(salida === '' ? 'PowerShell no pudo crear el acceso' : salida)
  }
}

/** Convierte `v0.12.0` en `[0, 12, 0]`; tolera los sufijos de preestreno. */
export function partesDeVersion(version: string): number[] {
  return (version.trim().replace(/^v/i, '').split('-')[0] ?? '').split('.').map((parte) => {
    const numero = Number.parseInt(parte, 10)

    return Number.isSafeInteger(numero) && numero >= 0 ? numero : 0
  })
}

/** `true` si `otra` es estrictamente más nueva que `actual`. */
export function versionMasNueva(actual: string, otra: string): boolean {
  const a = partesDeVersion(actual)
  const b = partesDeVersion(otra)

  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const izquierda = a[i] ?? 0
    const derecha = b[i] ?? 0

    if (derecha !== izquierda) return derecha > izquierda
  }

  return false
}

interface PublicacionDeGitHub {
  readonly tag_name?: unknown
  readonly html_url?: unknown
  readonly assets?: unknown
}

/**
 * El sufijo del APK de teléfono. Sólo arm64: es el que publica la release y el
 * que instala cualquier móvil actual; mandar al `x86_64` daría un archivo que
 * el teléfono rechaza.
 */
export const SUFIJO_APK = '-android-arm64.apk'

/** El enlace de descarga del APK dentro de una publicación, si lo trae. */
function apkDeLaPublicacion(assets: unknown): string | null {
  if (!Array.isArray(assets)) return null

  for (const asset of assets) {
    if (typeof asset !== 'object' || asset === null) continue

    const nombre = (asset as { name?: unknown }).name
    const enlace = (asset as { browser_download_url?: unknown }).browser_download_url

    if (typeof nombre === 'string' && nombre.endsWith(SUFIJO_APK)) {
      return typeof enlace === 'string' ? enlace : null
    }
  }

  return null
}

/** La última publicación, o `undefined` si no se pudo preguntar. */
async function ultimaPublicacion(
  deps: AplicacionDeps,
): Promise<{ version: string; url: string; apk: string | null } | undefined> {
  const fetchImpl = deps.fetchImpl ?? fetch

  try {
    const respuesta = await fetchImpl(
      `https://api.github.com/repos/${REPOSITORIO}/releases/latest`,
      {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': `rona/${deps.version}`,
        },
        signal: AbortSignal.timeout(ESPERA_ACTUALIZACION_MS),
      },
    )

    if (!respuesta.ok) return undefined

    const datos = (await respuesta.json()) as PublicacionDeGitHub
    const etiqueta = typeof datos.tag_name === 'string' ? datos.tag_name.trim() : ''
    const url = typeof datos.html_url === 'string' ? datos.html_url : ''

    if (etiqueta === '' || url === '') return undefined

    return { version: etiqueta.replace(/^v/i, ''), url, apk: apkDeLaPublicacion(datos.assets) }
  } catch {
    return undefined
  }
}

export function registerAplicacionRoutes(app: Hono, deps: AplicacionDeps): void {
  app.get('/api/aplicacion/acceso', (c) => {
    const plan = planDeAcceso(deps)
    const existe = plan === undefined ? false : (deps.existe ?? existsSync)(plan.destino)

    return c.json(
      accesoDirectoResponseSchema.parse({
        soportado: plan !== undefined,
        existe,
        ruta: plan?.destino ?? null,
      }),
    )
  })

  app.post('/api/aplicacion/acceso', (c) => {
    const plan = planDeAcceso(deps)

    if (plan === undefined) {
      return c.json(
        errorResponseSchema.parse({ error: 'esta instalación no sabe crear accesos directos' }),
        501,
      )
    }

    try {
      ;(deps.crear ?? crearConPowerShell)(plan)
    } catch (error) {
      return c.json(
        errorResponseSchema.parse({
          error: error instanceof Error ? error.message : String(error),
        }),
        500,
      )
    }

    return c.json(
      accesoDirectoResponseSchema.parse({ soportado: true, existe: true, ruta: plan.destino }),
      201,
    )
  })

  app.get('/api/aplicacion/actualizacion', async (c) => {
    const ultima = await ultimaPublicacion(deps)

    return c.json(
      actualizacionResponseSchema.parse({
        actual: deps.version,
        ultima: ultima?.version ?? null,
        hayNueva: ultima === undefined ? false : versionMasNueva(deps.version, ultima.version),
        url: ultima?.url ?? null,
        apk: ultima?.apk ?? null,
        consultado: ultima !== undefined,
      }),
    )
  })
}
