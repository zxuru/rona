/**
 * ¿Hay conexión ahora mismo?
 *
 * El reproductor espera de dos maneras: porque el trozo de video tarda —eso es
 * el búfer— o porque no hay red en absoluto. La segunda no se arregla esperando,
 * y sin distinguirla el usuario ve un «cargando» eterno que parece un fallo de
 * la aplicación.
 *
 * `navigator.onLine` no es una prueba de que el servidor responda —sólo dice si
 * hay una interfaz de red activa—, así que se usa **únicamente** para el texto:
 * cuando el navegador ya sabe que está desconectado, decir «sin conexión» es más
 * honesto que decir «cargando». La reproducción y los reintentos no dependen de
 * esto.
 */

import { useEffect, useState } from 'react'

function conexionActual(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

export function useConexion(): boolean {
  const [enLinea, setEnLinea] = useState(conexionActual)

  useEffect(() => {
    const alCambiar = (): void => setEnLinea(conexionActual())

    alCambiar()
    window.addEventListener('online', alCambiar)
    window.addEventListener('offline', alCambiar)

    return () => {
      window.removeEventListener('online', alCambiar)
      window.removeEventListener('offline', alCambiar)
    }
  }, [])

  return enLinea
}
