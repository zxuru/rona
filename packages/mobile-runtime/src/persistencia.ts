/**
 * La base del móvil, guardada en IndexedDB.
 *
 * No se usa el sistema de archivos de la cáscara a propósito: IndexedDB ya es
 * persistente por origen, sobrevive a la actualización del APK y no necesita un
 * permiso nuevo. El archivo se guarda entero, como lo exporta SQLite, y se
 * reemplaza en cada volcado.
 */

const NOMBRE = 'rona-mobile'
const ALMACEN = 'archivos'
const CLAVE = 'catalogo.sqlite'

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const peticion = indexedDB.open(NOMBRE, 1)

    peticion.onupgradeneeded = () => {
      peticion.result.createObjectStore(ALMACEN)
    }
    peticion.onsuccess = () => resolve(peticion.result)
    peticion.onerror = () => reject(peticion.error ?? new Error('no se pudo abrir IndexedDB'))
  })
}

async function conAlmacen<T>(
  modo: IDBTransactionMode,
  operacion: (almacen: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const base = await abrir()

  try {
    return await new Promise<T>((resolve, reject) => {
      const transaccion = base.transaction(ALMACEN, modo)
      const peticion = operacion(transaccion.objectStore(ALMACEN))
      peticion.onsuccess = () => resolve(peticion.result)
      peticion.onerror = () => reject(peticion.error ?? new Error('fallo de IndexedDB'))
    })
  } finally {
    base.close()
  }
}

/** El último volcado, si lo hay. */
export async function leerVolcado(): Promise<Uint8Array | undefined> {
  if (typeof indexedDB === 'undefined') return undefined

  try {
    const guardado = await conAlmacen<unknown>('readonly', (almacen) => almacen.get(CLAVE))
    if (guardado instanceof Uint8Array) return guardado
    if (guardado instanceof ArrayBuffer) return new Uint8Array(guardado)

    return undefined
  } catch {
    // Un IndexedDB que no abre no impide arrancar: se empieza con una base vacía
    // y se avisa por la pantalla de ajustes, no con un documento en blanco.
    return undefined
  }
}

/** Reemplaza el volcado. */
export async function escribirVolcado(bytes: Uint8Array): Promise<void> {
  if (typeof indexedDB === 'undefined') return

  try {
    // Una copia porque IndexedDB puede retener el búfer y sql.js lo reutiliza.
    await conAlmacen<IDBValidKey>('readwrite', (almacen) =>
      almacen.put(new Uint8Array(bytes), CLAVE),
    )
  } catch {
    // Perder el volcado deja la sesión sin persistencia, no rompe lo que se está
    // viendo; el siguiente intento puede funcionar.
  }
}
