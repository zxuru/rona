/**
 * Reempaquetado de segmentos fMP4 para el cliente nativo.
 *
 * Qt Multimedia usa el demuxer HLS de FFmpeg con un tope de cuatro segundos de
 * búfer por pista. Los segmentos fMP4 de algunos proveedores traen primero todo
 * el `traf` de vídeo y después el de audio: el demuxer llena el búfer de vídeo y
 * se para antes de leer el primer paquete de audio. El audio arranca entonces
 * varios segundos tarde, el reloj espera a que alcance al vídeo y la imagen se
 * queda congelada. Al buscar dentro del episodio vuelve a pasar lo mismo y el
 * audio desaparece.
 *
 * La solución es trocear cada `moof` en fragmentos de un segundo con su parte
 * de vídeo y su parte de audio: así FFmpeg entrega paquetes de las dos pistas
 * casi a la vez y el búfer nunca se llena antes de ver el audio. No se recodifica
 * nada: se copian las muestras tal cual y se reescriben las cabeceras de los
 * fragmentos (`mfhd`, `tfhd`, `tfdt`, `trun`) y el `mdat`.
 */

/** Una caja ISO BMFF con su posición dentro del búfer. */
interface Caja {
  readonly tipo: string
  readonly inicio: number
  readonly fin: number
  /** Bytes de cabecera: 8, o 16 si el tamaño es de 64 bits. */
  readonly cabecera: number
}

/** Una muestra de una pista, ya resuelta a su posición dentro del segmento. */
interface Muestra {
  readonly duracion: number
  readonly tamano: number
  readonly banderas: number
  readonly cto: number
  readonly posicion: number
  readonly dts: number
}

interface Pista {
  readonly id: number
  readonly descripcion: number
  readonly muestras: readonly Muestra[]
}

/** Contador de secuencia compartido por todos los fragmentos de un ticket. */
export interface EstadoFmp4 {
  secuencia: number
}

const MAX_MUESTRAS = 500_000
const TIPOS_CIFRADOS: readonly string[] = ['senc', 'saiz', 'saio']

function u32(buf: Uint8Array, offset: number): number {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(offset)
}

function i32(buf: Uint8Array, offset: number): number {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getInt32(offset)
}

function u64(buf: Uint8Array, offset: number): number {
  const valor = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getBigUint64(offset)
  if (valor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('tiempo fuera de rango')

  return Number(valor)
}

function cajasDe(buf: Uint8Array, desde = 0, hasta = buf.byteLength): readonly Caja[] {
  const vista = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const lista: Caja[] = []
  let o = desde

  while (o + 8 <= hasta) {
    let tamano = vista.getUint32(o)
    const tipo = String.fromCharCode(
      buf[o + 4] ?? 0,
      buf[o + 5] ?? 0,
      buf[o + 6] ?? 0,
      buf[o + 7] ?? 0,
    )
    let cabecera = 8

    if (tamano === 1) {
      if (o + 16 > hasta) throw new Error('caja truncada')
      tamano = u64(buf, o + 8)
      cabecera = 16
    } else if (tamano === 0) {
      tamano = hasta - o
    }

    if (tamano < cabecera || o + tamano > hasta) throw new Error(`caja ${tipo} inválida`)
    lista.push({ tipo, inicio: o, fin: o + tamano, cabecera })
    o += tamano
  }

  return lista
}

/**
 * Los tiempos por segundo de cada pista según el `moov` inicializador.
 *
 * El `moov` de `#EXT-X-MAP` es el único sitio donde está la escala de tiempos
 * (`mdhd`) de cada `trak`; los segmentos sólo llevan `traf` con ticks.
 */
export function escalasDeInit(init: Uint8Array): ReadonlyMap<number, number> {
  const moov = cajasDe(init).find((caja) => caja.tipo === 'moov')
  if (moov === undefined) throw new Error('el init no contiene moov')

  const escalas = new Map<number, number>()

  for (const trak of cajasDe(init, moov.inicio + moov.cabecera, moov.fin)) {
    if (trak.tipo !== 'trak') continue

    const hijos = cajasDe(init, trak.inicio + trak.cabecera, trak.fin)
    const tkhd = hijos.find((caja) => caja.tipo === 'tkhd')
    const mdia = hijos.find((caja) => caja.tipo === 'mdia')
    if (tkhd === undefined || mdia === undefined) continue

    const contenidoTkhd = tkhd.inicio + tkhd.cabecera
    const versionTkhd = init[contenidoTkhd] ?? 0
    const id = u32(init, contenidoTkhd + (versionTkhd === 1 ? 20 : 12))

    const mdhd = cajasDe(init, mdia.inicio + mdia.cabecera, mdia.fin).find(
      (caja) => caja.tipo === 'mdhd',
    )
    if (mdhd === undefined) continue

    const contenidoMdhd = mdhd.inicio + mdhd.cabecera
    const versionMdhd = init[contenidoMdhd] ?? 0
    const escala = u32(init, contenidoMdhd + (versionMdhd === 1 ? 20 : 12))
    if (escala > 0) escalas.set(id, escala)
  }

  if (escalas.size === 0) throw new Error('el init no declara escalas de pista')

  return escalas
}

function crearCaja(tipo: string, contenido: Uint8Array): Uint8Array {
  const caja = new Uint8Array(8 + contenido.byteLength)
  new DataView(caja.buffer).setUint32(0, caja.byteLength)
  caja[4] = tipo.charCodeAt(0)
  caja[5] = tipo.charCodeAt(1)
  caja[6] = tipo.charCodeAt(2)
  caja[7] = tipo.charCodeAt(3)
  caja.set(contenido, 8)

  return caja
}

function concatenar(partes: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = partes.reduce((suma, parte) => suma + parte.byteLength, 0)
  const salida = new Uint8Array(total)
  let o = 0
  for (const parte of partes) {
    salida.set(parte, o)
    o += parte.byteLength
  }

  return salida
}

function leerPista(
  segmento: Uint8Array,
  moof: Caja,
  traf: Caja,
  escalas: ReadonlyMap<number, number>,
): Pista | undefined {
  const hijos = cajasDe(segmento, traf.inicio + traf.cabecera, traf.fin)
  if (hijos.some((caja) => TIPOS_CIFRADOS.includes(caja.tipo))) return undefined

  const tfhd = hijos.find((caja) => caja.tipo === 'tfhd')
  if (tfhd === undefined) return undefined

  const inicioTfhd = tfhd.inicio + tfhd.cabecera
  const banderasTfhd = u32(segmento, inicioTfhd) & 0xffffff
  let o = inicioTfhd + 4
  const id = u32(segmento, o)
  o += 4
  // Sin base explícita (ni `base-data-offset` ni `default-base-is-moof`) el
  // desplazamiento de los `trun` depende del `traf` anterior; no se adivina:
  // se deja el segmento tal cual.
  if ((banderasTfhd & 0x1) === 0 && (banderasTfhd & 0x020000) === 0) return undefined
  let baseDatos = moof.inicio
  if ((banderasTfhd & 0x1) !== 0) {
    baseDatos = u64(segmento, o)
    o += 8
  }
  let descripcion = 1
  if ((banderasTfhd & 0x2) !== 0) {
    descripcion = u32(segmento, o)
    o += 4
  }
  let duracionPorDefecto = 0
  if ((banderasTfhd & 0x8) !== 0) {
    duracionPorDefecto = u32(segmento, o)
    o += 4
  }
  let tamanoPorDefecto = 0
  if ((banderasTfhd & 0x10) !== 0) {
    tamanoPorDefecto = u32(segmento, o)
    o += 4
  }
  let banderasPorDefecto = 0
  if ((banderasTfhd & 0x20) !== 0) {
    banderasPorDefecto = u32(segmento, o)
  }

  const tfdt = hijos.find((caja) => caja.tipo === 'tfdt')
  let dts = 0
  if (tfdt !== undefined) {
    const inicioTfdt = tfdt.inicio + tfdt.cabecera
    dts =
      (segmento[inicioTfdt] ?? 0) === 1
        ? u64(segmento, inicioTfdt + 4)
        : u32(segmento, inicioTfdt + 4)
  }

  if (!escalas.has(id)) return undefined

  const muestras: Muestra[] = []
  let cursor = 0

  for (const trun of hijos.filter((caja) => caja.tipo === 'trun')) {
    const inicioTrun = trun.inicio + trun.cabecera
    const version = segmento[inicioTrun] ?? 0
    const banderas = u32(segmento, inicioTrun) & 0xffffff
    let p = inicioTrun + 4
    const cuantas = u32(segmento, p)
    p += 4
    if (cuantas > MAX_MUESTRAS) return undefined

    let desplazamiento = cursor
    if ((banderas & 0x1) !== 0) {
      desplazamiento = i32(segmento, p)
      p += 4
    }
    let banderasPrimera: number | undefined
    if ((banderas & 0x4) !== 0) {
      banderasPrimera = u32(segmento, p)
      p += 4
    }

    let posicion = baseDatos + desplazamiento

    for (let i = 0; i < cuantas; i += 1) {
      let duracion = duracionPorDefecto
      let tamano = tamanoPorDefecto
      let banderasMuestra = banderasPorDefecto
      let cto = 0

      if ((banderas & 0x100) !== 0) {
        duracion = u32(segmento, p)
        p += 4
      }
      if ((banderas & 0x200) !== 0) {
        tamano = u32(segmento, p)
        p += 4
      }
      if ((banderas & 0x400) !== 0) {
        banderasMuestra = u32(segmento, p)
        p += 4
      } else if (i === 0 && banderasPrimera !== undefined) {
        banderasMuestra = banderasPrimera
      }
      if ((banderas & 0x800) !== 0) {
        cto = version === 1 ? i32(segmento, p) : u32(segmento, p)
        p += 4
      }

      if (
        p > trun.fin ||
        duracion <= 0 ||
        tamano <= 0 ||
        posicion < 0 ||
        posicion + tamano > segmento.byteLength
      ) {
        return undefined
      }

      muestras.push({ duracion, tamano, banderas: banderasMuestra, cto, posicion, dts })
      posicion += tamano
      dts += duracion
      cursor = posicion - baseDatos
    }
  }

  if (muestras.length === 0) return undefined

  return { id, descripcion, muestras }
}

function trocear(
  muestras: readonly Muestra[],
  escala: number,
  segundos: number,
): readonly (readonly Muestra[])[] {
  const objetivo = Math.max(1, Math.round(escala * segundos))
  const trozos: Muestra[][] = []
  let actual: Muestra[] = []
  let acumulado = 0

  for (const muestra of muestras) {
    actual.push(muestra)
    acumulado += muestra.duracion
    if (acumulado >= objetivo) {
      trozos.push(actual)
      actual = []
      acumulado = 0
    }
  }

  if (actual.length > 0) trozos.push(actual)

  return trozos
}

function cajaTfhd(id: number, descripcion: number): Uint8Array {
  const conDescripcion = descripcion !== 1
  const contenido = new Uint8Array(conDescripcion ? 12 : 8)
  const vista = new DataView(contenido.buffer)
  vista.setUint32(0, conDescripcion ? 0x020002 : 0x020000)
  vista.setUint32(4, id)
  if (conDescripcion) vista.setUint32(8, descripcion)

  return crearCaja('tfhd', contenido)
}

function cajaTfdt(dts: number): Uint8Array {
  const contenido = new Uint8Array(12)
  contenido[0] = 1
  new DataView(contenido.buffer).setBigUint64(4, BigInt(dts))

  return crearCaja('tfdt', contenido)
}

function cajaTrun(muestras: readonly Muestra[], desplazamientoDatos: number): Uint8Array {
  const conCto = muestras.some((muestra) => muestra.cto !== 0)
  const banderas = 0x1 | 0x100 | 0x200 | 0x400 | (conCto ? 0x800 : 0)
  const contenido = new Uint8Array(12 + muestras.length * (conCto ? 16 : 12))
  const vista = new DataView(contenido.buffer)
  contenido[0] = conCto ? 1 : 0
  vista.setUint32(0, (conCto ? 0x01000000 : 0) | banderas)
  vista.setUint32(4, muestras.length)
  vista.setInt32(8, desplazamientoDatos)

  let o = 12
  for (const muestra of muestras) {
    vista.setUint32(o, muestra.duracion)
    vista.setUint32(o + 4, muestra.tamano)
    vista.setUint32(o + 8, muestra.banderas)
    o += 12
    if (conCto) {
      vista.setInt32(o, muestra.cto)
      o += 4
    }
  }

  return crearCaja('trun', contenido)
}

function cajaMfhd(secuencia: number): Uint8Array {
  const contenido = new Uint8Array(8)
  new DataView(contenido.buffer).setUint32(4, secuencia >>> 0)

  return crearCaja('mfhd', contenido)
}

/**
 * Parte un segmento fMP4 en fragmentos de como mucho `segundosPorTrozo`.
 *
 * Devuelve `undefined` si el búfer no es un segmento fMP4 o si trae cifrado por
 * muestra: en ese caso quien llama reenvía los bytes originales sin tocarlos.
 * Los `sidx` y `styp` se descartan; el `#EXT-X-MAP` sigue siendo la cabecera y
 * cada trozo es un `moof`+`mdat` válido que continúa la línea de tiempo.
 */
export function reempaquetarSegmentoFmp4(
  segmento: Uint8Array,
  escalas: ReadonlyMap<number, number>,
  estado: EstadoFmp4,
  segundosPorTrozo = 1,
): Uint8Array<ArrayBuffer> | undefined {
  try {
    const moofs = cajasDe(segmento).filter((caja) => caja.tipo === 'moof')
    if (moofs.length === 0) return undefined

    const salida: Uint8Array[] = []

    for (const moof of moofs) {
      const hijos = cajasDe(segmento, moof.inicio + moof.cabecera, moof.fin)
      const pistas: Pista[] = []
      for (const traf of hijos.filter((caja) => caja.tipo === 'traf')) {
        const pista = leerPista(segmento, moof, traf, escalas)
        if (pista === undefined) return undefined
        pistas.push(pista)
      }
      if (pistas.length === 0) return undefined

      const conTrozos = pistas.map((pista) => {
        const escala = escalas.get(pista.id)
        if (escala === undefined) throw new Error('pista sin escala')
        return {
          id: pista.id,
          descripcion: pista.descripcion,
          trozos: trocear(pista.muestras, escala, segundosPorTrozo),
        }
      })
      const cuantos = Math.max(...conTrozos.map((pista) => pista.trozos.length))

      for (let k = 0; k < cuantos; k += 1) {
        const activas = conTrozos
          .map((pista) => ({
            id: pista.id,
            descripcion: pista.descripcion,
            muestras: pista.trozos[k] ?? [],
          }))
          .filter((pista) => pista.muestras.length > 0)
        if (activas.length === 0) continue

        const numero = estado.secuencia
        estado.secuencia = (estado.secuencia + 1) >>> 0
        if (estado.secuencia === 0) estado.secuencia = 1

        const construirMoof = (desplazamientos: readonly number[]): Uint8Array => {
          const trafs = activas.map((pista, i) => {
            const primera = pista.muestras[0]
            if (primera === undefined) throw new Error('trozo vacío')
            const contenido = concatenar([
              cajaTfhd(pista.id, pista.descripcion),
              cajaTfdt(primera.dts),
              cajaTrun(pista.muestras, desplazamientos[i] ?? 0),
            ])
            return crearCaja('traf', contenido)
          })
          return crearCaja('moof', concatenar([cajaMfhd(numero), ...trafs]))
        }

        const provisional = construirMoof(activas.map(() => 0))
        const inicioDatos = provisional.byteLength + 8
        const desplazamientos: number[] = []
        let cursorDatos = inicioDatos
        for (const pista of activas) {
          desplazamientos.push(cursorDatos)
          cursorDatos += pista.muestras.reduce((suma, muestra) => suma + muestra.tamano, 0)
        }

        const moofFinal = construirMoof(desplazamientos)
        if (moofFinal.byteLength !== provisional.byteLength) return undefined

        const datos = concatenar(
          activas.flatMap((pista) =>
            pista.muestras.map((muestra) =>
              segmento.subarray(muestra.posicion, muestra.posicion + muestra.tamano),
            ),
          ),
        )
        salida.push(moofFinal, crearCaja('mdat', datos))
      }
    }

    return concatenar(salida)
  } catch {
    return undefined
  }
}
