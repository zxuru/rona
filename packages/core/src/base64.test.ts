import { describe, expect, test } from 'bun:test'
import { base64Url } from './base64'

/**
 * Los vectores están calculados a mano: son la misma codificación que
 * `Buffer.toString('base64url')`, sin relleno, y la que espera un ticket de 24
 * bytes (32 caracteres).
 */
describe('base64url sin Buffer', () => {
  test('codifica los tres restos de longitud', () => {
    expect(base64Url(new Uint8Array([]))).toBe('')
    expect(base64Url(new Uint8Array([0x00]))).toBe('AA')
    expect(base64Url(new Uint8Array([0x00, 0x00]))).toBe('AAA')
    expect(base64Url(new Uint8Array([0x00, 0x00, 0x00]))).toBe('AAAA')
  })

  test('usa el alfabeto de URL, no el de base64', () => {
    expect(base64Url(new Uint8Array([0xff]))).toBe('_w')
    expect(base64Url(new Uint8Array([0xfb, 0xff]))).toBe('-_8')
    expect(base64Url(new TextEncoder().encode('RoNa'))).toBe('Um9OYQ')
  })

  test('un ticket de 24 bytes mide 32 caracteres', () => {
    const bytes = new Uint8Array(24).fill(0xab)

    expect(base64Url(bytes)).toHaveLength(32)
  })
})
