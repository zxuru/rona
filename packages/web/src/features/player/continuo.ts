/**
 * La marca de una reproducción continua.
 *
 * Cuando la cuenta atrás del final del capítulo pasa sola al siguiente, la
 * pantalla recuerda que el salto fue automático: el nuevo episodio arranca sin
 * otro clic. La pantalla completa no viaja aquí porque el contenedor que la
 * ocupa sobrevive al cambio de episodio y la conserva solo.
 *
 * El estado de una entrada del historial es un sitio donde puede haber
 * cualquier cosa, así que se valida siempre, igual que el adelanto de la ficha.
 * Lo que no tiene la forma esperada se descarta y el episodio se abre como
 * cualquier otro: en pausa.
 */

/** Lo que deja la pantalla al pasar sola al episodio siguiente. */
export interface ContinuoNavState {
  /** Marca la entrada: sin ella no es una reproducción continua. */
  readonly continuo: true
}

/** Lo que el episodio nuevo tiene que hacer al abrirse. */
export interface Continuo {
  /** Empezar a reproducir sin esperar a un gesto. */
  readonly autoStart: true
}

export function navStateDeContinuo(): ContinuoNavState {
  return { continuo: true }
}

export function leerContinuo(raw: unknown): Continuo | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  if (Reflect.get(raw, 'continuo') !== true) return undefined

  return { autoStart: true }
}
