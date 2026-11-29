/// <reference types="vite/client" />

/**
 * Los proveedores que el build metió en el paquete.
 *
 * Lo genera el plugin de `packages/web/vite.mobile.config.ts` a partir del
 * directorio de `RONA_MOBILE_PROVIDERS`. Sin la variable, la lista está vacía y
 * el runtime cae en el proveedor de prueba.
 */
declare module 'virtual:rona-providers' {
  import type { Provider } from '@rona/provider-sdk'

  export const proveedores: readonly { readonly provider: Provider; readonly file: string }[]
}
