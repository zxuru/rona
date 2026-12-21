/**
 * SHA-256 en hexadecimal, con Web Crypto (`crypto.subtle`), disponible en Bun y
 * en cualquier entorno que la exponga.
 *
 * Sustituye a `Bun.CryptoHasher` en las rutas que derivan un ETag. La operación
 * es asíncrona porque `crypto.subtle` lo es; las dos rutas que la usan ya lo
 * eran, así que no hay una cadena de `await` nueva en el camino crítico.
 */

const HEX = '0123456789abcdef'

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const view = new Uint8Array(digest)
  let salida = ''

  for (const byte of view) {
    salida += HEX[byte >> 4] ?? ''
    salida += HEX[byte & 0x0f] ?? ''
  }

  return salida
}
