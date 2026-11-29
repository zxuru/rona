/**
 * Qué puede hacer la plataforma donde corre RoNa.
 *
 * La UI no pregunta «¿es móvil?» ni «¿es TV?»: pregunta por capacidades. Un
 * componente que no aplica se oculta o se sustituye, y una ruta que no aplica no
 * se registra. Así el mismo componente sirve en escritorio, Android, iOS y TV sin
 * ramas por plataforma repartidas por el árbol.
 *
 * La distinción importante es **soporte** frente a **preferencia**. `features`
 * dice qué existe en esta cáscara, no qué ha encendido el usuario: `downloads`
 * puede ser `true` en un móvil de F3 y seguir apagado en Ajustes. Las funciones
 * que sólo tienen sentido en escritorio (`tray`, `updater`, `mpv`…) se fuerzan a
 * `false` fuera de él aunque un build intente activarlas: una bandeja en un
 * teléfono no es una preferencia, es un error de configuración.
 *
 * Este módulo es puro: no lee `window`, `process` ni variables de entorno. Quien
 * detecta la plataforma es la cáscara; aquí sólo se valida y se normaliza.
 */

import { z } from 'zod'
import './zod-locale'

export const PLATFORMS = ['desktop', 'mobile', 'tv'] as const
export type Platform = (typeof PLATFORMS)[number]

export const INPUT_KINDS = ['mouse', 'touch', 'dpad'] as const
export type InputKind = (typeof INPUT_KINDS)[number]

/**
 * Las funciones que cambian de una cáscara a otra.
 *
 * Los nombres son de producto, no de implementación: `mpv` significa «hay un
 * reproductor externo», no «existe el binario mpv». La implementación decide si
 * lo cumple con mpv, con ExoPlayer o con lo que toque.
 */
export const FEATURES = [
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
  'wakeLock',
  'orientationLock',
  'pictureInPicture',
] as const

export type FeatureName = (typeof FEATURES)[number]
export type Features = Readonly<Record<FeatureName, boolean>>

/**
 * Lo que no se puede activar fuera de escritorio.
 *
 * `downloads`, `cast`, `party` y `remoteServer` **no** están aquí: son funciones
 * que un móvil puede acabar teniendo. `pluginInstall` sí: ejecutar código
 * descargado no cabe en un WebView sandboxeado ni en un APK de tienda, y la
 * decisión de producto es que en móvil los proveedores van incluidos en el
 * build.
 */
export const DESKTOP_ONLY_FEATURES: readonly FeatureName[] = [
  'tray',
  'discordPresence',
  'portable',
  'windowControls',
  'updater',
  'mpv',
  'pluginInstall',
]

/**
 * El mínimo por plataforma.
 *
 * Escritorio conserva todo lo que ya funciona. Móvil y TV apagan lo que no
 * existe en su cáscara, pero dejan encendido lo que sí es multiplataforma: el
 * modo extendido es CSS, el PiP existe en Android/iOS y `wakeLock`/orientación
 * son del navegador móvil.
 */
const DEFAULTS: Readonly<Record<Platform, Features>> = {
  desktop: {
    tray: true,
    discordPresence: true,
    portable: true,
    windowControls: true,
    updater: true,
    mpv: true,
    pluginInstall: true,
    downloads: true,
    cast: true,
    party: true,
    remoteServer: true,
    extendedMode: true,
    wakeLock: false,
    orientationLock: false,
    pictureInPicture: true,
  },
  mobile: {
    tray: false,
    discordPresence: false,
    portable: false,
    windowControls: false,
    updater: false,
    mpv: false,
    pluginInstall: false,
    // F2 entrega biblioteca y reproducción; las descargas llegan en F3 y se
    // encienden en el build cuando existan, sin cambiar este contrato.
    downloads: false,
    cast: false,
    party: false,
    remoteServer: false,
    extendedMode: true,
    wakeLock: true,
    orientationLock: true,
    pictureInPicture: true,
  },
  tv: {
    tray: false,
    discordPresence: false,
    portable: false,
    windowControls: false,
    updater: false,
    mpv: false,
    pluginInstall: false,
    downloads: false,
    cast: false,
    party: false,
    remoteServer: false,
    // El modo extendido no es «pantalla completa del navegador»: llena la
    // ventana por CSS. En TV no hace falta, pero no estorba y evita una rama.
    extendedMode: true,
    wakeLock: false,
    orientationLock: false,
    pictureInPicture: false,
  },
}

export const platformSchema = z.enum(PLATFORMS)
export const inputKindSchema = z.enum(INPUT_KINDS)

export const featuresSchema = z.strictObject(
  Object.fromEntries(FEATURES.map((name) => [name, z.boolean()])) as Record<
    FeatureName,
    z.ZodBoolean
  >,
)

export const capabilitiesSchema = z.strictObject({
  platform: platformSchema,
  input: inputKindSchema,
  features: featuresSchema,
})

export interface Capabilities {
  readonly platform: Platform
  readonly input: InputKind
  readonly features: Features
}

export interface ResolveCapabilitiesInput {
  readonly platform: Platform
  readonly input: InputKind
  /** Lo que enciende el build o el usuario; lo no nombrado usa el mínimo. */
  readonly features?: Partial<Features> | undefined
}

/**
 * Aplica los mínimos de la plataforma y las excepciones que no se pueden saltar.
 *
 * Las funciones de escritorio se apagan **después** de las overrides: si un
 * build móvil pide `tray: true` por error, el resultado sigue siendo `false`.
 * Las demás overrides sí se respetan, porque son las que permiten encender
 * descargas en F3 o el cast en una versión concreta sin tocar este archivo.
 */
export function resolveFeatures(platform: Platform, overrides: Partial<Features> = {}): Features {
  const base = DEFAULTS[platform]
  const merged = { ...base } as Record<FeatureName, boolean>

  for (const name of FEATURES) {
    const value = overrides[name]
    if (value !== undefined) merged[name] = value
  }

  if (platform !== 'desktop') {
    for (const name of DESKTOP_ONLY_FEATURES) merged[name] = false
  }

  return merged
}

/**
 * Construye las capacidades completas.
 *
 * La TV siempre se navega con D-pad, y un puntero grueso o la ausencia de hover
 * implican táctil. El orden importa: una TV con «puntero fino» por un ratón
 * conectado no deja de ser una TV para la navegación espacial.
 */
export function resolveCapabilities(input: ResolveCapabilitiesInput): Capabilities {
  const features = resolveFeatures(input.platform, input.features ?? {})
  const resolvedInput =
    input.platform === 'tv' ? 'dpad' : input.input === 'dpad' ? 'dpad' : input.input

  return capabilitiesSchema.parse({
    platform: input.platform,
    input: resolvedInput,
    features,
  })
}

export interface PointerHints {
  /** `matchMedia('(pointer: coarse)')`. */
  readonly coarsePointer?: boolean | undefined
  /** `matchMedia('(hover: none)')`. */
  readonly noHover?: boolean | undefined
  /** La cáscara ya sabe que hay un mando o una TV. */
  readonly dpad?: boolean | undefined
}

/**
 * Traduce las señales del navegador a un tipo de entrada.
 *
 * No se usa el `userAgent`: un Android con ratón sigue siendo táctil para el
 * tamaño de los objetivos, y una TV puede reportar `hover: hover` según el
 * fabricante. La cáscara manda cuando lo sabe (`dpad`); si no, mandan las
 * consultas de puntero.
 */
export function inputKindOf(platform: Platform, hints: PointerHints = {}): InputKind {
  if (platform === 'tv' || hints.dpad === true) return 'dpad'
  if (hints.coarsePointer === true || hints.noHover === true) return 'touch'

  return 'mouse'
}

/**
 * Las teclas que un mando de TV envía como navegación.
 *
 * Se exporta para que la navegación espacial y el reproductor compartan la
 * misma lista; dos listas acabarían discrepando en la tecla `Back`.
 */
export const DPAD_KEYS: readonly string[] = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Enter',
  ' ',
  'Escape',
  'Backspace',
]

export function isDpadKey(key: string): boolean {
  return DPAD_KEYS.includes(key)
}
