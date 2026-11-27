/**
 * La red del móvil, por los puertos de la aplicación.
 *
 * El WebView tiene un `fetch` de navegador, con CORS y sin acceso al DNS. Lo
 * que se puede conservar y lo que no:
 *
 * - **La lista blanca de hosts sigue.** `fetchAllowed` comprueba el esquema y
 *   las direcciones literales (loopback, redes privadas, metadata de nube)
 *   antes de cada salto, igual que en escritorio.
 * - **La comprobación del nombre resuelto no puede hacerse.** Ningún navegador
 *   expone el DNS. El resolutor devuelve una dirección pública fija para que la
 *   comprobación no invente un fallo; el riesgo residual —un nombre del
 *   proveedor que resuelva a loopback— queda anotado en `SECURITY.md` y es
 *   menor en una app de un solo usuario que en un servidor.
 *
 * Lo que **no** se puede: leer cuerpos de otro origen sin CORS. AniList y sus
 * imágenes sí lo permiten; los sitios de video de los proveedores, casi nunca.
 * Por eso el reproductor del móvil no puede usar el proxy de bytes sin un
 * transporte nativo; está declarado como pendiente en `docs/plan-movil-tv.md`.
 */

import type { Resolver } from '@rona/media-proxy'

/** Una función con la firma que el proxy y los clientes de terceros esperan. */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>

/**
 * `fetch` del WebView.
 *
 * Se envuelve en lugar de pasarse el global tal cual porque el tipo del proyecto
 * pide una función de dos argumentos y no el objeto `fetch` completo.
 */
export const fetchDelNavegador: FetchLike = (input, init) => globalThis.fetch(input, init)

/**
 * Resolutor de mentira para la comprobación de destinos.
 *
 * Es una dirección de documentación (TEST-NET-3): pública según la regla que
 * `destination-guard` aplica, para no rechazar un host legítimo. El comentario
 * de arriba explica por qué no se puede hacer mejor aquí.
 */
export const resolverDelNavegador: Resolver = async () => ['203.0.113.10']
