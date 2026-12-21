/**
 * Lectura de un cuerpo HTTP con tope de bytes.
 *
 * `response.text()` y `response.arrayBuffer()` materializan el cuerpo entero
 * antes de que nadie pueda mirar su tamaño: un `content-length` ausente o
 * mentiroso deja el tope en un adorno y una respuesta enorme o sin fin se come
 * la memoria del proceso. Aquí se lee por trozos y se corta en cuanto el
 * acumulado pasa del tope, cancelando lo que queda del cuerpo.
 */

export type CappedRead =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly seen: number }

export async function readCapped(response: Response, maxBytes: number): Promise<CappedRead> {
  const lector = response.body?.getReader()
  if (lector === undefined) return { ok: true, bytes: new Uint8Array(0) }

  const trozos: Uint8Array[] = []
  let visto = 0

  try {
    for (;;) {
      const { done, value } = await lector.read()
      if (done) break
      if (value === undefined) continue

      visto += value.byteLength
      if (visto > maxBytes) {
        await lector.cancel().catch(() => {})

        return { ok: false, seen: visto }
      }

      trozos.push(value)
    }
  } finally {
    lector.releaseLock()
  }

  const bytes = new Uint8Array(visto)
  let offset = 0

  for (const trozo of trozos) {
    bytes.set(trozo, offset)
    offset += trozo.byteLength
  }

  return { ok: true, bytes }
}

/** Lo mismo, decodificando como UTF-8 sólo cuando ya se sabe que cabe. */
export async function readCappedText(
  response: Response,
  maxBytes: number,
): Promise<
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly seen: number }
> {
  const leida = await readCapped(response, maxBytes)
  if (!leida.ok) return leida

  return { ok: true, text: new TextDecoder().decode(leida.bytes) }
}
