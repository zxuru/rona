import { describe, expect, test } from 'bun:test'
import { readCapped, readCappedText } from './capped'

function respuestaPorTrozos(trozos: readonly Uint8Array[], alCancelar?: () => void): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controlador) {
        for (const trozo of trozos) controlador.enqueue(trozo)
        controlador.close()
      },
      cancel() {
        alCancelar?.()
      },
    }),
  )
}

describe('leer un cuerpo con tope', () => {
  test('junta los trozos mientras quepan en el tope', async () => {
    const leida = await readCapped(
      respuestaPorTrozos([new Uint8Array([1, 2]), new Uint8Array([3, 4, 5])]),
      10,
    )

    expect(leida.ok).toBe(true)
    if (leida.ok) expect([...leida.bytes]).toEqual([1, 2, 3, 4, 5])
  })

  test('un cuerpo sin stream se lee como vacío', async () => {
    const leida = await readCapped(new Response(null), 10)

    expect(leida).toEqual({ ok: true, bytes: new Uint8Array(0) })
  })

  test('corta en cuanto el acumulado pasa del tope y cancela el resto', async () => {
    let cancelado = false
    const trozos = [1, 2, 3, 4].map(() => new Uint8Array(4))
    const leida = await readCapped(
      respuestaPorTrozos(trozos, () => {
        cancelado = true
      }),
      10,
    )

    expect(leida).toEqual({ ok: false, seen: 12 })
    expect(cancelado).toBe(true)
  })

  test('un cuerpo sin fin se corta en el tope en vez de llenar la memoria', async () => {
    let tirones = 0
    const sinFin = new Response(
      new ReadableStream<Uint8Array>({
        pull(controlador) {
          tirones += 1
          controlador.enqueue(new Uint8Array(4096))
        },
      }),
    )

    const leida = await readCapped(sinFin, 16 * 1024)

    expect(leida.ok).toBe(false)
    if (!leida.ok) expect(leida.seen).toBe(20 * 1024)
    // 16 KiB de tope son cuatro trozos; el margen del lector no pasa de unos pocos.
    expect(tirones).toBeLessThan(12)
  })

  test('el texto se decodifica sólo si cabe', async () => {
    const cabe = await readCappedText(respuestaPorTrozos([new TextEncoder().encode('hola')]), 10)
    expect(cabe).toEqual({ ok: true, text: 'hola' })

    const noCabe = await readCappedText(
      respuestaPorTrozos([new TextEncoder().encode('hola mundo')]),
      5,
    )
    expect(noCabe.ok).toBe(false)
    if (!noCabe.ok) expect(noCabe.seen).toBe(10)
  })
})
