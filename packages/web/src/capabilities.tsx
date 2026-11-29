/**
 * Las capacidades de la cáscara, disponibles para toda la interfaz.
 *
 * La cáscara escribe `window.__RONA_CAPABILITIES__` antes de montar la
 * aplicación. En el escritorio de hoy no hay ninguna, así que el valor por
 * defecto es escritorio con ratón; el día que la ventana móvil inyecte el suyo,
 * la misma UI cambia de layout y de funciones sin una rama por plataforma.
 *
 * El global se valida con el schema de `core`: un valor a medias no puede dejar
 * la aplicación en un estado que no existe. Si no cumple, se usa el escritorio,
 * que es lo que ya funciona.
 */

import {
  type Capabilities,
  capabilitiesSchema,
  type FeatureName,
  type Features,
  type InputKind,
  type Platform,
  resolveCapabilities,
} from '@rona/core/capabilities'
import { createContext, type ReactNode, useContext, useMemo } from 'react'

declare global {
  interface Window {
    readonly __RONA_CAPABILITIES__?: unknown
  }
}

/** Lo que ya sabe la cáscara; el resto lo completa `resolveCapabilities`. */
export interface CapabilitiesHint {
  readonly platform: Platform
  readonly input?: InputKind | undefined
  readonly features?: Partial<Features> | undefined
}

const CAPACIDADES_DE_ESCRITORIO: Capabilities = resolveCapabilities({
  platform: 'desktop',
  input: 'mouse',
})

const CapabilitiesContext = createContext<Capabilities>(CAPACIDADES_DE_ESCRITORIO)

/**
 * Normaliza lo que llega de la cáscara.
 *
 * Se acepta tanto el objeto completo como la pista mínima. Un objeto completo
 * pasa por `resolveCapabilities` otra vez para que las funciones de escritorio
 * no puedan colarse en un móvil ni por un global manipulado.
 */
export function readShellCapabilities(source: unknown): Capabilities {
  if (source === undefined || source === null) return CAPACIDADES_DE_ESCRITORIO

  const parsed = capabilitiesSchema.safeParse(source)
  if (parsed.success) return resolveCapabilities(parsed.data)

  return CAPACIDADES_DE_ESCRITORIO
}

/** Lo que la ventana dice de sí misma, sin preguntar por componentes. */
export interface ShellHints {
  readonly tauri: boolean
  readonly protocol: string
  readonly hostname: string
}

/**
 * Las capacidades de una cáscara Tauri que no ha inyectado el global.
 *
 * El escritorio carga `http://127.0.0.1:<puerto>`; Android usa
 * `http://tauri.localhost` y iOS `tauri://localhost`. La diferencia de origen es
 * la única señal fiable que hay antes de que el WebView monte: el `userAgent` de
 * una TV y el de un móvil pueden ser el mismo, y el tamaño de la ventana no dice
 * nada del sistema. En cuanto la cáscara escribe `__RONA_CAPABILITIES__`, esto
 * deja de usarse.
 */
export function capabilitiesForShell(source: unknown, hints: ShellHints): Capabilities {
  if (source !== undefined && source !== null) return readShellCapabilities(source)

  const movil = hints.tauri && (hints.protocol === 'tauri:' || hints.hostname === 'tauri.localhost')

  return movil
    ? resolveCapabilities({ platform: 'mobile', input: 'touch' })
    : CAPACIDADES_DE_ESCRITORIO
}

/** El valor que la cáscara deja en `window`, o el origen si no lo dejó. */
function capabilitiesFromWindow(): Capabilities {
  if (typeof window === 'undefined') return CAPACIDADES_DE_ESCRITORIO

  return capabilitiesForShell(window.__RONA_CAPABILITIES__, {
    tauri: window.__TAURI_INTERNALS__ !== undefined,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
  })
}

export interface CapabilitiesProviderProps {
  readonly children: ReactNode
  /** Para pruebas y para una cáscara que prefiera pasarlo por props. */
  readonly value?: Capabilities | undefined
}

export function CapabilitiesProvider(props: CapabilitiesProviderProps): ReactNode {
  const capabilities = useMemo(() => props.value ?? capabilitiesFromWindow(), [props.value])

  return (
    <CapabilitiesContext.Provider value={capabilities}>
      {props.children}
    </CapabilitiesContext.Provider>
  )
}

export function useCapabilities(): Capabilities {
  return useContext(CapabilitiesContext)
}

/**
 * Una función concreta, para no repetir `useCapabilities().features.x`.
 *
 * Sigue siendo una capacidad: el componente no pregunta por la plataforma, sólo
 * si la función existe en la cáscara donde corre.
 */
export function useFeature(name: FeatureName): boolean {
  return useCapabilities().features[name]
}
