/**
 * La red del móvil, por los puertos de la aplicación.
 *
 * El WebView tiene un `fetch` de navegador, con CORS y sin acceso al DNS. Eso
 * deja fuera a los proveedores: los sitios de anime no mandan
 * `Access-Control-Allow-Origin`, así que el navegador rechaza la lectura aunque
 * la app tenga red. La cáscara resuelve la mitad que el WebView no puede con el
 * plugin HTTP de Tauri, que hace la petición desde Rust.
 *
 * Lo que se conserva y lo que no:
 *
 * - **La lista blanca de hosts sigue** en `fetchAllowed` (esquema y direcciones
 *   literales), y la comprobación del nombre resuelto no puede hacerse porque
 *   ningún navegador expone el DNS. El resolutor devuelve una dirección pública
 *   fija; el riesgo residual está anotado en `SECURITY.md`.
 * - **El cuerpo de la respuesta se acota** aquí, porque la capacidad de los
 *   plugins ya no pasa por el limitador de Node.
 * - **Los proveedores reciben `CallOptions.fetch`**, no el `fetch` global: la
 *   misma puerta que en escritorio.
 */

import type { PluginFetchFactory, PluginResponse } from '@rona/core'
import type { Resolver } from '@rona/media-proxy'

/** Una función con la firma que el proxy y los clientes de terceros esperan. */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>

/** Tope de cuerpo que se acepta de un proveedor si no pide otro. */
export const MAX_PLUGIN_BYTES = 6 * 1024 * 1024

/**
 * `fetch` del WebView.
 *
 * Se envuelve en lugar de pasarse el global tal cual porque el tipo del proyecto
 * pide una función de dos argumentos y no el objeto `fetch` completo.
 */
export const fetchDelNavegador: FetchLike = (input, init) => globalThis.fetch(input, init)

let nativo: FetchLike | undefined

/**
 * Intenta cargar el `fetch` de Rust.
 *
 * En una ventana sin Tauri (una prueba o el build de escritorio) no existe y se
 * queda el del navegador. No es un fallo: es la cáscara de siempre.
 */
export async function cargarRedNativa(): Promise<void> {
  if (typeof window === 'undefined' || window.__TAURI_INTERNALS__ === undefined) return

  try {
    const modulo = await import('@tauri-apps/plugin-http')
    nativo = (input, init) => modulo.fetch(input, init as Parameters<typeof modulo.fetch>[1])
  } catch {
    nativo = undefined
  }
}

/** `fetch` de la cáscara: Rust si está, navegador si no. */
export function fetchDeLaCascara(): FetchLike {
  return nativo ?? fetchDelNavegador
}

/**
 * Resolutor de mentira para la comprobación de destinos.
 *
 * Es una dirección de documentación (TEST-NET-3): pública según la regla que
 * `destination-guard` aplica, para no rechazar un host legítimo. El comentario
 * de arriba explica por qué no se puede hacer mejor aquí.
 */
export const resolverDelNavegador: Resolver = async () => ['203.0.113.10']

/** Une la señal de la llamada con un plazo, con o sin `AbortSignal.any`. */
function senalConPlazo(signal: AbortSignal, timeoutMs: number): AbortSignal {
  if (typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
  }

  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(new Error('tiempo agotado')), timeoutMs)
  const alAbortar = (): void => {
    clearTimeout(temporizador)
    control.abort(signal.reason)
  }

  if (signal.aborted) control.abort(signal.reason)
  else signal.addEventListener('abort', alAbortar, { once: true })

  return control.signal
}

function cabecerasDe(respuesta: Response): Readonly<Record<string, string>> {
  return Object.fromEntries(
    [...respuesta.headers].map(([nombre, valor]) => [nombre.toLowerCase(), valor]),
  )
}

function cookiesDe(respuesta: Response): readonly string[] {
  const conCookies = respuesta.headers as Headers & { getSetCookie?: () => string[] }

  return typeof conCookies.getSetCookie === 'function' ? conCookies.getSetCookie() : []
}

/**
 * La capacidad de red de los proveedores, sobre el `fetch` de Rust.
 *
 * Devuelve `undefined` sin red nativa: el plugin que la necesite falla cerrado
 * en vez de salir por el `fetch` global del WebView y comerse un CORS que no
 * puede leer.
 */
export function fabricaDeRedDePlugins(): PluginFetchFactory | undefined {
  if (nativo === undefined) return undefined
  const red = nativo

  return ({ signal, timeoutMs }) =>
    async (url, request = {}): Promise<PluginResponse> => {
      const respuesta = await red(url, {
        method: request.method ?? 'GET',
        ...(request.headers === undefined ? {} : { headers: { ...request.headers } }),
        ...(request.body === undefined ? {} : { body: request.body }),
        signal: senalConPlazo(signal, timeoutMs),
      })

      const bytes = new Uint8Array(await respuesta.arrayBuffer())
      const tope = request.maxBytes ?? MAX_PLUGIN_BYTES
      if (bytes.byteLength > tope) {
        throw new Error(`el proveedor pidió ${url} y la respuesta pasa de ${tope} bytes`)
      }

      return {
        status: respuesta.status,
        url: respuesta.url === '' ? url : respuesta.url,
        headers: cabecerasDe(respuesta),
        setCookie: cookiesDe(respuesta),
        body: new TextDecoder('utf-8').decode(bytes),
      }
    }
}
