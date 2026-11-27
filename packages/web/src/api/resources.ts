/**
 * Recursos binarios de la API (portadas y banners) dentro del WebView.
 *
 * En escritorio una `<img src="/api/cover/...">` la resuelve el servidor. En el
 * móvil no hay servidor detrás del origen `tauri.localhost`, así que la petición
 * del navegador no llega a la API en proceso y la imagen se queda rota. La
 * cáscara registra un cargador que la pide por el transporte de la API y la
 * convierte en un `blob:`; el componente no sabe cuál de los dos caminos corrió.
 *
 * Sin cargador, `useResourceUrl` devuelve la ruta tal cual y todo sigue igual que
 * en escritorio.
 */

import { useEffect, useState } from 'react'

/** Convierte una ruta de la API en una URL que el navegador pueda pintar. */
export type ResourceLoader = (path: string) => Promise<string>

let cargador: ResourceLoader | undefined

/** Instala el cargador de la cáscara. `undefined` vuelve al camino de escritorio. */
export function setResourceLoader(value: ResourceLoader | undefined): void {
  cargador = value
}

/** El cargador vigente, si la cáscara puso uno. */
export function resourceLoader(): ResourceLoader | undefined {
  return cargador
}

interface Resuelta {
  readonly src: string | undefined
  readonly url: string | undefined
}

/**
 * La URL pintable de un recurso, o `undefined` mientras se carga.
 *
 * El estado se guarda con la ruta que lo produjo: un cambio de portada no puede
 * enseñar la anterior mientras llega la nueva.
 */
export function useResourceUrl(src: string | undefined): string | undefined {
  const [resuelta, setResuelta] = useState<Resuelta>(() => ({
    src,
    // Con cargador la ruta cruda no sirve: pedirla al origen del WebView
    // devuelve el `index.html` con un 200 y la imagen queda rota para siempre.
    url: cargador === undefined ? src : undefined,
  }))

  useEffect(() => {
    if (cargador === undefined || src === undefined) return

    let vivo = true
    setResuelta({ src, url: undefined })

    cargador(src)
      .then((url) => {
        if (vivo) setResuelta({ src, url })
      })
      .catch(() => {
        if (vivo) setResuelta({ src, url: undefined })
      })

    return () => {
      vivo = false
    }
  }, [src])

  if (cargador === undefined) return src

  return resuelta.src === src ? resuelta.url : undefined
}
