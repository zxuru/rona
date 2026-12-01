/**
 * Composición de catálogos de la interfaz.
 *
 * Igual que en el CLI: los mensajes propios se mezclan sobre los de `core`, y
 * una clave que falte aquí se resuelve contra el catálogo de `core`.
 *
 * El idioma activo es estado de módulo, no un parámetro que cada componente
 * tenga que refrescar: la aplicación es una sola página y un solo usuario por
 * proceso, y así los cientos de llamadas `t(DEFAULT_LOCALE, …)` que ya existen
 * cambian de idioma sin tocarse. `fijarLocale` avisa a quien se suscriba —la
 * raíz y la pantalla de Ajustes— y el árbol entero se vuelve a pintar.
 */

import {
  CATALOGS as CORE_CATALOGS,
  DEFAULT_LOCALE,
  type Locale,
  type MessageParams,
  type Messages,
  translate,
} from '@rona/core/i18n'
import { useSyncExternalStore } from 'react'
import { messages as en } from './en'
import { messages as es } from './es'

export const CATALOGS: Readonly<Record<Locale, Messages>> = {
  es: { ...CORE_CATALOGS.es, ...es },
  en: { ...CORE_CATALOGS.en, ...en },
}

/** La clave de `localStorage` con el último idioma aplicado. */
const CLAVE_IDIOMA = 'rona:idioma'

let activo: Locale = leerIdiomaGuardado() ?? DEFAULT_LOCALE
const oyentes = new Set<() => void>()

// El `lang` del documento nace en `es` en el HTML: si el último idioma fue otro,
// se corrige aquí, antes de que React pinte nada.
if (typeof document !== 'undefined') document.documentElement.lang = activo

/**
 * El idioma del último arranque, para no pintar en español a quien lo dejó en
 * inglés. Es sólo un atajo de pintado: la verdad la manda el ajuste del servidor
 * en cuanto llega.
 */
function leerIdiomaGuardado(): Locale | undefined {
  try {
    const guardado = globalThis.localStorage?.getItem(CLAVE_IDIOMA)
    return guardado === 'es' || guardado === 'en' ? guardado : undefined
  } catch {
    // `localStorage` lanza en algunos contextos privados: sin atajo, se usa el
    // idioma de fábrica.
    return undefined
  }
}

function guardarIdioma(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(CLAVE_IDIOMA, locale)
  } catch {
    // Sin almacenamiento el cambio sigue valiendo para esta sesión.
  }
}

/** El idioma que se está usando. */
export function localeActivo(): Locale {
  return activo
}

/**
 * Cambia el idioma de la interfaz.
 *
 * Avisa en el acto y deja el `lang` del documento en el idioma nuevo: el lector
 * de pantalla y el navegador lo usan para decidir la pronunciación. Sin DOM
 * —las pruebas de módulo— sólo cambia el catálogo.
 */
export function fijarLocale(locale: Locale): void {
  if (locale === activo) return

  activo = locale
  guardarIdioma(locale)

  if (typeof document !== 'undefined') document.documentElement.lang = locale

  for (const oyente of [...oyentes]) oyente()
}

export function suscribirLocale(oyente: () => void): () => void {
  oyentes.add(oyente)

  return () => {
    oyentes.delete(oyente)
  }
}

/** El idioma activo, reactivo: cambia cuando `fijarLocale` lo cambia. */
export function useLocale(): Locale {
  return useSyncExternalStore(suscribirLocale, localeActivo, localeActivo)
}

/**
 * Traduce una clave al idioma activo.
 *
 * El primer argumento se conserva por compatibilidad con las llamadas que ya
 * pasan `DEFAULT_LOCALE`: se ignora a propósito. El idioma lo decide el ajuste
 * guardado, no el literal que escriba cada componente; si no, media aplicación
 * se quedaría en español al cambiar de idioma.
 */
export function t(_locale: Locale, key: string, params?: MessageParams): string {
  return translate(CATALOGS, activo, key, params)
}
