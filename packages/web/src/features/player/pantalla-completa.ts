/**
 * La pantalla completa del reproductor y el contenedor que la conserva.
 *
 * El navegador quita la pantalla completa cuando el elemento que la ocupa sale
 * del documento. El escenario del reproductor se desmonta con cada episodio, así
 * que ocuparla con él perdía la pantalla completa al pasar al siguiente, y
 * volver a pedirla sin un gesto no se puede: la API exige activación del usuario,
 * y la cuenta atrás la gasta mucho antes.
 *
 * Por eso la ocupa la raíz de la aplicación —`#root`—, que no se desmonta nunca.
 * El reproductor sólo enciende un atributo mientras dura para que la hoja
 * esconda el resto de la página y deje el video a pantalla completa. El
 * escenario sigue siendo el mismo nodo: el `<video>` no se vuelve a montar y la
 * reproducción no se corta.
 */

const ID_RAIZ = 'root'

/** La raíz de la aplicación, si la página la tiene montada. */
export function raizDeLaAplicacion(): HTMLElement | null {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return null

  return document.getElementById(ID_RAIZ)
}

/** ¿Este elemento es la pantalla completa del reproductor? */
export function esPantallaDelReproductor(
  elemento: Element | null | undefined,
  escenario: HTMLElement | null,
): boolean {
  if (elemento === null || elemento === undefined) return false

  return elemento === escenario || elemento === raizDeLaAplicacion()
}

/**
 * ¿La dirección sigue siendo la de una pantalla de reproducción?
 *
 * Sirve para no salir de la pantalla completa al desmontar el reproductor entre
 * episodios —la ruta sigue siendo `/watch/…` o `/library/…` y el siguiente está
 * por montarse— y sí salir al volver a la ficha o a la home.
 */
export function sigueEnPantallaDeReproduccion(): boolean {
  if (typeof window === 'undefined') return false

  return /^\/(watch|library)\//.test(window.location.pathname)
}
