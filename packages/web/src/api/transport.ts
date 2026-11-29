/**
 * El transporte de la API.
 *
 * En escritorio las peticiones van al servidor local por HTTP. En el móvil la
 * API vive **en el mismo WebView**, así que no hay socket al que llamar: la
 * cáscara registra aquí una función que entrega la petición a Hono en proceso.
 *
 * Es un registro y no una variable importada por la cáscara porque el orden
 * importa: el arranque móvil tiene que esperar a la base antes de pintar, y
 * cuando monta la aplicación el transporte ya está puesto.
 */

/** Lo que ve el cliente HTTP: una ruta relativa y sus opciones. */
export type ApiTransport = (input: string, init: RequestInit) => Promise<Response>

let transporte: ApiTransport | undefined

/** Instala el transporte de la cáscara. Sin llamarla, se usa `fetch`. */
export function setApiTransport(value: ApiTransport): void {
  transporte = value
}

/** El transporte vigente. */
export function apiTransport(): ApiTransport {
  return transporte ?? ((input, init) => globalThis.fetch(input, init))
}
