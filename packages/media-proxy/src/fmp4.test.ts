import { describe, expect, test } from 'bun:test'
import { escalasDeInit, reempaquetarSegmentoFmp4 } from './fmp4'

function u32(valor: number): Uint8Array {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, valor)

  return bytes
}

function juntar(partes: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = partes.reduce((suma, parte) => suma + parte.byteLength, 0)
  const salida = new Uint8Array(total)
  let o = 0
  for (const parte of partes) {
    salida.set(parte, o)
    o += parte.byteLength
  }

  return salida
}

function caja(tipo: string, ...partes: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const contenido = juntar(partes)
  return juntar([u32(8 + contenido.byteLength), new TextEncoder().encode(tipo), contenido])
}

function initFmp4(): Uint8Array<ArrayBuffer> {
  const trak = (id: number, escala: number): Uint8Array<ArrayBuffer> => {
    const tkhd = new Uint8Array(84)
    new DataView(tkhd.buffer).setUint32(12, id)
    const mdhd = new Uint8Array(24)
    new DataView(mdhd.buffer).setUint32(12, escala)
    const mdia = caja('mdia', caja('mdhd', mdhd), caja('hdlr'))
    return caja('trak', caja('tkhd', tkhd), mdia)
  }
  return caja('moov', caja('mvhd'), trak(1, 12288), trak(2, 48000), caja('mvex'))
}

function trunConMuestras(
  duraciones: readonly number[],
  tamanos: readonly number[],
  banderasPorMuestra: readonly number[],
  desplazamiento: number,
): Uint8Array<ArrayBuffer> {
  const contenido = new Uint8Array(12 + duraciones.length * 12)
  const vista = new DataView(contenido.buffer)
  vista.setUint32(0, 0x701)
  vista.setUint32(4, duraciones.length)
  vista.setInt32(8, desplazamiento)
  let o = 12
  for (let i = 0; i < duraciones.length; i += 1) {
    vista.setUint32(o, duraciones[i] ?? 0)
    vista.setUint32(o + 4, tamanos[i] ?? 0)
    vista.setUint32(o + 8, banderasPorMuestra[i] ?? 0)
    o += 12
  }

  return caja('trun', contenido)
}

function segmentoFmp4(cifrado = false): {
  bytes: Uint8Array<ArrayBuffer>
  datosVideo: Uint8Array<ArrayBuffer>
  datosAudio: Uint8Array<ArrayBuffer>
} {
  const video = {
    duraciones: Array.from({ length: 72 }, () => 512),
    tamanos: Array.from({ length: 72 }, () => 4),
    datos: Array.from({ length: 72 }, (_, i) => new Uint8Array([0, 0, 0, i + 1])),
  }
  const audio = {
    duraciones: Array.from({ length: 141 }, () => 1024),
    tamanos: Array.from({ length: 141 }, () => 3),
    datos: Array.from({ length: 141 }, (_, i) => new Uint8Array([0xa0, 0xa1, i & 0xff])),
  }
  const datosVideo = juntar(video.datos)
  const datosAudio = juntar(audio.datos)

  const construirMoof = (
    desplazamientoVideo: number,
    desplazamientoAudio: number,
  ): Uint8Array<ArrayBuffer> => {
    const trafVideo = caja(
      'traf',
      caja('tfhd', juntar([u32(0x020038), u32(1), u32(512), u32(4), u32(0x01010000)])),
      caja('tfdt', juntar([new Uint8Array([1]), new Uint8Array(7), u32(0)])),
      trunConMuestras(
        video.duraciones,
        video.tamanos,
        video.duraciones.map((_, i) => (i === 0 ? 0x02000000 : 0x01010000)),
        desplazamientoVideo,
      ),
    )
    const trafAudio = caja(
      'traf',
      caja('tfhd', juntar([u32(0x020018), u32(2), u32(1024), u32(3)])),
      caja('tfdt', juntar([new Uint8Array([1]), new Uint8Array(7), u32(0)])),
      ...(cifrado ? [caja('senc', new Uint8Array(8))] : []),
      trunConMuestras(
        audio.duraciones,
        audio.tamanos,
        audio.duraciones.map(() => 0),
        desplazamientoAudio,
      ),
    )
    return caja('moof', caja('mfhd', new Uint8Array(8)), trafVideo, trafAudio)
  }

  // El desplazamiento de cada trun es relativo al inicio del moof y apunta al
  // primer byte de su pista dentro del mdat, igual que en los segmentos reales.
  const provisional = construirMoof(0, 0)
  const inicioDatos = provisional.byteLength + 8
  const moof = construirMoof(inicioDatos, inicioDatos + datosVideo.byteLength)

  return {
    bytes: juntar([
      caja('styp', new TextEncoder().encode('msdh')),
      moof,
      caja('mdat', datosVideo, datosAudio),
    ]),
    datosVideo,
    datosAudio,
  }
}

interface CajaLeida {
  readonly tipo: string
  readonly inicio: number
  readonly fin: number
  readonly cabecera: number
}

function leerCajas(buf: Uint8Array, desde = 0, hasta = buf.byteLength): CajaLeida[] {
  const vista = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const lista: CajaLeida[] = []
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
      tamano = Number(vista.getBigUint64(o + 8))
      cabecera = 16
    } else if (tamano === 0) tamano = hasta - o
    lista.push({ tipo, inicio: o, fin: o + tamano, cabecera })
    o += tamano
  }

  return lista
}

interface MuestraLeida {
  readonly duracion: number
  readonly tamano: number
}

interface TrafLeido {
  readonly id: number
  readonly base: number
  readonly desplazamiento: number
  readonly muestras: readonly MuestraLeida[]
}

function leerTraf(buf: Uint8Array, traf: CajaLeida): TrafLeido {
  const hijos = leerCajas(buf, traf.inicio + traf.cabecera, traf.fin)
  const tfhd = hijos.find((hijo) => hijo.tipo === 'tfhd')
  const tfdt = hijos.find((hijo) => hijo.tipo === 'tfdt')
  const trun = hijos.find((hijo) => hijo.tipo === 'trun')
  if (tfhd === undefined || tfdt === undefined || trun === undefined) {
    throw new Error('traf incompleto')
  }
  const vista = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const id = vista.getUint32(tfhd.inicio + tfhd.cabecera + 4)
  const base = Number(vista.getBigUint64(tfdt.inicio + tfdt.cabecera + 4))
  const banderas = vista.getUint32(trun.inicio + trun.cabecera) & 0xffffff
  const cuantas = vista.getUint32(trun.inicio + trun.cabecera + 4)
  const desplazamiento = vista.getInt32(trun.inicio + trun.cabecera + 8)
  let p = trun.inicio + trun.cabecera + 12
  const muestras: MuestraLeida[] = []
  for (let i = 0; i < cuantas; i += 1) {
    const duracion = (banderas & 0x100) !== 0 ? vista.getUint32(p) : 0
    if ((banderas & 0x100) !== 0) p += 4
    const tamano = (banderas & 0x200) !== 0 ? vista.getUint32(p) : 0
    if ((banderas & 0x200) !== 0) p += 4
    if ((banderas & 0x400) !== 0) p += 4
    if ((banderas & 0x800) !== 0) p += 4
    muestras.push({ duracion, tamano })
  }
  return { id, base, desplazamiento, muestras }
}

describe('fMP4 para el cliente nativo', () => {
  test('lee las escalas de tiempo de cada trak del init', () => {
    const escalas = escalasDeInit(initFmp4())
    expect(escalas.get(1)).toBe(12288)
    expect(escalas.get(2)).toBe(48000)
  })

  test('un segmento con vídeo primero y audio después se parte en trozos intercalados', () => {
    const { bytes, datosVideo, datosAudio } = segmentoFmp4()
    const estado = { secuencia: 1 }
    const salida = reempaquetarSegmentoFmp4(bytes, escalasDeInit(initFmp4()), estado, 1)
    expect(salida).toBeDefined()
    if (salida === undefined) return

    const cajas = leerCajas(salida)
    const moofs = cajas.filter((caja) => caja.tipo === 'moof')
    const mdats = cajas.filter((caja) => caja.tipo === 'mdat')
    expect(moofs).toHaveLength(3)
    expect(cajas.map((caja) => caja.tipo)).toEqual(['moof', 'mdat', 'moof', 'mdat', 'moof', 'mdat'])
    expect(estado.secuencia).toBe(4)

    const trafsDe = (moof: CajaLeida): TrafLeido[] =>
      leerCajas(salida, moof.inicio + moof.cabecera, moof.fin)
        .filter((caja) => caja.tipo === 'traf')
        .map((traf) => leerTraf(salida, traf))

    // El primer fragmento ya trae vídeo y audio: el demuxer no tiene que
    // esperar al final del segmento para encontrar el primer paquete de audio.
    const primero = moofs[0]
    if (primero === undefined) return
    const trafsPrimero = trafsDe(primero)
    expect(trafsPrimero.map((traf) => traf.id)).toEqual([1, 2])
    expect(trafsPrimero[0]?.muestras.length).toBeLessThan(72)
    expect(trafsPrimero[1]?.muestras.length).toBeGreaterThan(0)
    expect(trafsPrimero[0]?.base).toBe(0)
    expect(trafsPrimero[1]?.base).toBe(0)

    // El segundo trozo de cada pista empieza justo donde acabó el primero.
    const segundo = moofs[1]
    if (segundo === undefined) return
    const trafsSegundo = trafsDe(segundo)
    expect(trafsSegundo[0]?.base).toBe((trafsPrimero[0]?.muestras.length ?? 0) * 512)
    expect(trafsSegundo[1]?.base).toBe((trafsPrimero[1]?.muestras.length ?? 0) * 1024)

    // Las muestras se copian íntegras y en su orden: al juntar los trozos de
    // cada pista sale exactamente la pista original.
    const videoReconstruido: Uint8Array[] = []
    const audioReconstruido: Uint8Array[] = []
    for (let k = 0; k < moofs.length; k += 1) {
      const moof = moofs[k]
      const mdat = mdats[k]
      if (moof === undefined || mdat === undefined) continue
      const trafs = trafsDe(moof)
      const datosDelMdat = salida.subarray(mdat.inicio + mdat.cabecera, mdat.fin)
      for (const traf of trafs) {
        let pos = moof.inicio + traf.desplazamiento
        const destino = traf.id === 1 ? videoReconstruido : audioReconstruido
        for (const muestra of traf.muestras) {
          expect(pos).toBeGreaterThanOrEqual(mdat.inicio + mdat.cabecera)
          expect(pos + muestra.tamano).toBeLessThanOrEqual(mdat.fin)
          destino.push(
            datosDelMdat.subarray(
              pos - (mdat.inicio + mdat.cabecera),
              pos - (mdat.inicio + mdat.cabecera) + muestra.tamano,
            ),
          )
          pos += muestra.tamano
        }
      }
    }
    expect(Array.from(juntar(videoReconstruido))).toEqual(Array.from(datosVideo))
    expect(Array.from(juntar(audioReconstruido))).toEqual(Array.from(datosAudio))
  })

  test('un búfer que no es fMP4 o que viene cifrado se deja pasar sin tocar', () => {
    const escalas = escalasDeInit(initFmp4())
    const estado = { secuencia: 1 }
    expect(reempaquetarSegmentoFmp4(new Uint8Array([1, 2, 3, 4]), escalas, estado)).toBeUndefined()

    const { bytes } = segmentoFmp4(true)
    expect(reempaquetarSegmentoFmp4(bytes, escalas, estado)).toBeUndefined()

    const { bytes: limpio } = segmentoFmp4()
    const sinEscala = new Map<number, number>([[1, 12288]])
    expect(reempaquetarSegmentoFmp4(limpio, sinEscala, estado)).toBeUndefined()
  })
})
