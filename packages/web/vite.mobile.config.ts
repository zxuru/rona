import { renameSync } from 'node:fs'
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
  plugins: [stubDeNode(), react(), indexDeLaCascara()],
  define: {
    'process.env': '({})',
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
