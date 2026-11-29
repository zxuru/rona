/**
 * Montaje de la interfaz, compartido por el escritorio y el móvil.
 *
 * El árbol es el mismo en las dos cáscaras: lo único que cambia es quién
 * responde a la API. Tenerlo en un solo sitio evita que el móvil se quede sin
 * una pantalla de error o sin las capacidades que el escritorio ya monta.
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { CapabilitiesProvider } from './capabilities'
import { ErrorBoundary } from './components/ErrorBoundary'
import { createBrowserHistory, HistoryProvider } from './router'
// Las hojas de driver.js van primero: traen `all: unset` y colores fijos, y las
// de la casa —que vienen después— son las que visten la guía. El orden importa
// más que la especificidad.
import 'driver.js/dist/driver.css'
import 'driver.js/dist/hints.css'
import './styles/tokens.css'
import './styles/shell.css'

export function mountApp(): void {
  const container = document.getElementById('root')
  if (container === null) throw new Error('falta el elemento #root')

  createRoot(container).render(
    <StrictMode>
      {/*
        La red va por fuera del armazón: un fallo dentro de la aplicación —incluido
        el armazón y el enrutado— tiene que acabar en una pantalla que se pueda
        recargar, no en un documento en blanco.
      */}
      <ErrorBoundary>
        {/*
          Las capacidades van por fuera del historial: no dependen de la ruta y una
          pantalla nueva las hereda sin pedirlas. En escritorio el global no existe
          y el proveedor cae en el valor de siempre; una cáscara móvil lo escribe
          antes de montar.
        */}
        <CapabilitiesProvider>
          <HistoryProvider history={createBrowserHistory()}>
            <App />
          </HistoryProvider>
        </CapabilitiesProvider>
      </ErrorBoundary>
    </StrictMode>,
  )
}
