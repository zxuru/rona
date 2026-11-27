import { describe, expect, test } from 'bun:test'
import { sha256Hex } from './hash'

describe('sha256Hex', () => {
  test('coincide con el vector de SHA-256 de «abc»', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  test('distingue dos entradas y devuelve 64 caracteres', async () => {
    const uno = await sha256Hex('fixture\u0000uno')
    const otro = await sha256Hex('fixture\u0000otro')

    expect(uno).not.toBe(otro)
    expect(uno).toMatch(/^[0-9a-f]{64}$/)
  })
})
