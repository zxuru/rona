/**
 * Arranque de la cáscara móvil.
 *
 * El orden es el de la dependencia: primero se abre la base y se monta la API en
 * proceso, después se instala el transporte y sólo entonces se pinta. Al revés,
 * la primera pantalla pediría `/api/*` a un origen sin servidor y enseñaría un
 * error que no es real.
 *
 * Además del cliente de la API se sustituye el `fetch` global **sólo** para
 * `/api/*` y `/stream/*`: hls.js no conoce el transporte de la casa y pide sus
 * listas y segmentos con `fetch`. El resto de peticiones (una portada, el aviso
 * de seguridad) siguen su camino normal.
 */

import { createMobileRuntime } from '@rona/mobile-runtime'
import { setMediaLoader } from './api/media'
import { setResourceLoader } from './api/resources'
import { setApiTransport } from './api/transport'
import { mountApp } from './mount'

function pantallaDeFallo(cause: unknown): void {
  const contenedor = document.getElementById('root')
  if (contenedor === null) return

  const mensaje = cause instanceof Error ? cause.message : String(cause)
  contenedor.innerHTML = ''

  const caja = document.createElement('main')
  caja.style.cssText =
    'font-family: system-ui, sans-serif; padding: 2rem; color: #f2ede3; background: #14120f; min-height: 100vh;'

  const titulo = document.createElement('h1')
  titulo.textContent = 'RoNa no pudo arrancar'
  titulo.style.cssText = 'font-size: 1.25rem; margin: 0 0 1rem;'

  const detalle = document.createElement('p')
  detalle.textContent = mensaje
  detalle.style.cssText = 'opacity: .75; line-height: 1.5;'

  const ayuda = document.createElement('p')
  ayuda.textContent =
    'Cierra la aplicación y vuelve a abrirla. Si sigue igual, borra los datos de RoNa desde los ajustes de Android.'
  ayuda.style.cssText = 'opacity: .55; line-height: 1.5; margin-top: 1.5rem;'

  caja.append(titulo, detalle, ayuda)
  contenedor.append(caja)
}

/** Enruta al transporte las rutas de la API y del proxy de medios. */
function redirigirFetchDeLaApi(
  transport: (input: string, init: RequestInit) => Promise<Response>,
): void {
  const original = globalThis.fetch.bind(globalThis)

  globalThis.fetch = Object.assign(
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      let url: URL
      try {
        url =
          input instanceof Request
            ? new URL(input.url)
            : new URL(typeof input === 'string' ? input : input.href, globalThis.location.href)
      } catch {
        return original(input, init)
      }

      if (
        url.origin === globalThis.location.origin &&
        (url.pathname.startsWith('/api/') || url.pathname.startsWith('/stream/'))
      ) {
        return transport(url.pathname + url.search, init ?? {})
      }

      return original(input, init)
    },
    { preconnect: () => {} },
  )
}

async function arrancar(): Promise<void> {
  try {
    const runtime = await createMobileRuntime()
    setApiTransport(runtime.fetch)
    setResourceLoader(runtime.loadResource)
    setMediaLoader(runtime.loadMedia)
    redirigirFetchDeLaApi(runtime.fetch)
    mountApp()
  } catch (cause) {
    pantallaDeFallo(cause)
  }
}

void arrancar()
