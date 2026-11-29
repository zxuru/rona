/**
 * Codificación base64url sin `Buffer`.
 *
 * La usan los tickets del proxy y cualquier etiqueta que tenga que viajar en una
 * URL. `Buffer` existe en Bun y en Node, pero **no en el WebView**: el móvil
 * emitía un ticket al abrir el reproductor y la ruta contestaba «Buffer is not
 * defined». Esta implementación es la misma en las tres cáscaras.
 *
 * Sin relleno (`=`) a propósito: es lo que pide base64url y lo que hace que el
 * valor quepa en una URL sin escapes.
 */

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** Los bytes en base64url, sin relleno. */
export function base64Url(bytes: Uint8Array): string {
  let salida = ''

  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1]
    const c = bytes[i + 2]

    salida += ALFABETO[a >> 2]
    salida += ALFABETO[((a & 0b11) << 4) | ((b ?? 0) >> 4)]

    if (b === undefined) break

    salida += ALFABETO[((b & 0b1111) << 2) | ((c ?? 0) >> 6)]

    if (c === undefined) break

    salida += ALFABETO[c & 0b111111]
  }

  return salida
}
