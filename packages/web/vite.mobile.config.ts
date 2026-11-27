import { existsSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Build de la cáscara móvil.
 *
 * Comparte el código de `packages/web`, pero mete en el bundle el núcleo que en
 * escritorio corre en un proceso aparte. Dos cosas lo hacen posible:
 *
 * 1. **Los módulos de Node se sustituyen.** Las rutas que los usan no se
 *    registran en móvil; el sustituto sólo existe para que el enlace resuelva y
 *    para que un uso inesperado falle diciendo qué función falta.
 * 2. **`process.env` es vacío.** Sin esto, cualquier lectura de entorno al
 *    importar el servidor revienta con «process is not defined».
 */

const STUB_NODE = fileURLToPath(new URL('./src/mobile/node-stub.ts', import.meta.url))
const RAIZ = fileURLToPath(new URL('.', import.meta.url))
const SALIDA = join(RAIZ, 'dist-mobile')

function stubDeNode(): Plugin {
  return {
    name: 'rona:stub-node',
    enforce: 'pre',
    resolveId(source) {
      if (source.startsWith('node:') || source === 'bun:sqlite') return STUB_NODE

      return null
    },
  }
}

/**
 * Los proveedores que viajan en el APK.
 *
 * El repositorio **no incorpora scrapers**: el paquete es del build, no del
 * código fuente. Se toma el directorio que diga `RONA_MOBILE_PROVIDERS` y se
 * convierte en un módulo virtual con un `import` por archivo. Sin la variable,
 * el móvil se queda con el proveedor de prueba y la app sigue arrancando.
 *
 * Un import estático y no un `fetch` en runtime a propósito: en móvil no se
 * instalan plugins, y ejecutar un archivo descargado sería justo lo que la
 * decisión de producto prohíbe.
 */
function proveedoresIncluidos(): Plugin {
  const VIRTUAL = 'virtual:rona-providers'
  const RESUELTO = '\0virtual:rona-providers'
  /*
    Dos caminos para el paquete de proveedores: la variable manda (CI y builds
    con el paquete fuera del árbol) y, si no está, se usa `mobile/providers/`,
    que está ignorado por git. Así un build local no obliga a repetir una ruta
    larga en cada comando.
  */
  const local = join(RAIZ, '..', '..', 'mobile', 'providers')
  const directorio = process.env.RONA_MOBILE_PROVIDERS ?? (existsSync(local) ? local : undefined)

  return {
    name: 'rona:proveedores-incluidos',
    resolveId(source) {
      if (source === VIRTUAL) return RESUELTO

      return null
    },
    load(id) {
      if (id !== RESUELTO) return null

      const archivos =
        directorio === undefined
          ? []
          : (() => {
              try {
                return readdirSync(directorio)
                  .filter((nombre) => nombre.endsWith('.ts') || nombre.endsWith('.js'))
                  .sort()
              } catch {
                return []
              }
            })()

      const imports = archivos
        .map((nombre, indice) => {
          const ruta = join(directorio ?? '', nombre).replaceAll('\\', '/')

          return `import p${indice} from ${JSON.stringify(ruta)}`
        })
        .join('\n')
      const entradas = archivos
        .map(
          (nombre, indice) =>
            `  { provider: p${indice}, file: ${JSON.stringify(`proveedores/${nombre}`)} },`,
        )
        .join('\n')

      return `${imports}\nexport const proveedores = [\n${entradas}\n]\n`
    },
  }
}

/**
 * Tauri sirve `index.html`; el resto del WebView enruta por el cliente.
 *
 * El origen del build se llama `mobile.html` para no confundirse con el de
 * escritorio, y se renombra al terminar.
 */
function indexDeLaCascara(): Plugin {
  return {
    name: 'rona:index-movil',
    writeBundle() {
      renameSync(join(SALIDA, 'mobile.html'), join(SALIDA, 'index.html'))
    },
  }
}

export default defineConfig({
  plugins: [stubDeNode(), proveedoresIncluidos(), react(), indexDeLaCascara()],
  define: {
    'process.env': '({})',
  },
  resolve: {
    alias: {
      '@nn-anime/provider-sdk': '@rona/provider-sdk',
      '@nn-anime/core': '@rona/core',
    },
  },
  build: {
    outDir: 'dist-mobile',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: fileURLToPath(new URL('./mobile.html', import.meta.url)),
    },
  },
})
