/**
 * La sección «Aplicación» de Ajustes: el icono del escritorio y las versiones.
 *
 * Las dos acciones son **opt-in**: mirar esta pantalla no crea nada ni pregunta
 * a GitHub. El acceso directo se crea al pulsar, y la comprobación de versión se
 * pide al pulsar. Así una instalación sin red no arranca con dos errores que no
 * ha provocado nadie.
 *
 * El acceso directo lo crea el servidor, no el navegador: una página no puede
 * escribir en el escritorio. Si la instalación no sabe hacerlo —hoy sólo Windows—
 * lo dice y no ofrece el botón, en vez de fallar al pulsarlo.
 */

import {
  type AccesoDirectoResponse,
  type ActualizacionResponse,
  accesoDirectoResponseSchema,
  actualizacionResponseSchema,
  healthResponseSchema,
} from '@rona/core/api'
import { DEFAULT_LOCALE } from '@rona/core/i18n'
import { Download, RefreshCw } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { apiGet, apiPostJson } from '../../api/client'
import { t } from '../../i18n'
import { safeUrl } from '../../lib/safe-url'

const LOCALE = DEFAULT_LOCALE

/** El plazo de la comprobación: GitHub contesta rápido o no contesta. */
const ESPERA_MS = 8_000

function useVersion(): string | undefined {
  const [version, setVersion] = useState<string | undefined>(undefined)

  useEffect(() => {
    let vivo = true

    apiGet('/api/health', healthResponseSchema, { timeoutMs: 4_000 }).then(
      (salud) => {
        if (vivo) setVersion(salud.version)
      },
      () => {
        // Sin versión la pantalla sigue: el resto de la sección no depende de ella.
      },
    )

    return () => {
      vivo = false
    }
  }, [])

  return version
}

function useAcceso(): {
  acceso: AccesoDirectoResponse | undefined
  crear: () => Promise<void>
  creando: boolean
  error: string | undefined
} {
  const [acceso, setAcceso] = useState<AccesoDirectoResponse | undefined>(undefined)
  const [creando, setCreando] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    let vivo = true

    apiGet('/api/aplicacion/acceso', accesoDirectoResponseSchema, { timeoutMs: 4_000 }).then(
      (estado) => {
        if (vivo) setAcceso(estado)
      },
      () => {
        // Sin respuesta no se enseña el estado ni el botón: mejor callar que mentir.
      },
    )

    return () => {
      vivo = false
    }
  }, [])

  async function crear(): Promise<void> {
    setCreando(true)
    setError(undefined)

    try {
      const estado = await apiPostJson('/api/aplicacion/acceso', {}, accesoDirectoResponseSchema)

      setAcceso(estado)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setCreando(false)
    }
  }

  return { acceso, crear, creando, error }
}

export function AplicacionSettings(): ReactNode {
  const version = useVersion()
  const { acceso, crear, creando, error } = useAcceso()
  const [actualizacion, setActualizacion] = useState<ActualizacionResponse | undefined>(undefined)
  const [consultando, setConsultando] = useState(false)
  // La dirección viene del servidor, pero se pinta en un `href`: pasa por la
  // misma lista blanca que cualquier dato de un proveedor.
  const destino = safeUrl(actualizacion?.url ?? undefined)

  async function comprobar(): Promise<void> {
    setConsultando(true)

    try {
      setActualizacion(
        await apiGet('/api/aplicacion/actualizacion', actualizacionResponseSchema, {
          timeoutMs: ESPERA_MS,
        }),
      )
    } catch {
      // Un fallo de la propia petición se trata igual que «no se pudo preguntar».
      setActualizacion(undefined)
    } finally {
      setConsultando(false)
    }
  }

  return (
    <>
      <section>
        <h3>{t(LOCALE, 'settings.app.version.title')}</h3>
        <p>
          {version === undefined
            ? t(LOCALE, 'settings.app.version.unknown')
            : t(LOCALE, 'settings.app.version.current', { version })}
        </p>

        <p className="settings__actions">
          <button
            type="button"
            className="button"
            onClick={() => void comprobar()}
            disabled={consultando}
          >
            <RefreshCw aria-hidden="true" size={18} />
            {t(LOCALE, 'settings.app.update.check')}
          </button>
        </p>

        {actualizacion !== undefined && (
          <div role="status">
            {!actualizacion.consultado ? (
              <p className="field__hint">{t(LOCALE, 'settings.app.update.unknown')}</p>
            ) : actualizacion.hayNueva ? (
              <>
                <p>
                  {t(LOCALE, 'settings.app.update.available', {
                    version: actualizacion.ultima ?? '',
                  })}
                </p>
                <p className="field__hint">{t(LOCALE, 'settings.app.update.how')}</p>
                {destino !== null && (
                  <p className="settings__actions">
                    <a className="button" href={destino} target="_blank" rel="noreferrer">
                      <Download aria-hidden="true" size={18} />
                      {t(LOCALE, 'settings.app.update.open')}
                    </a>
                  </p>
                )}
              </>
            ) : (
              <p className="field__hint">
                {t(LOCALE, 'settings.app.update.current', { version: actualizacion.actual })}
              </p>
            )}
          </div>
        )}
      </section>

      <section>
        <h3>{t(LOCALE, 'settings.app.shortcut.title')}</h3>
        <p>{t(LOCALE, 'settings.app.shortcut.body')}</p>

        {acceso === undefined ? null : !acceso.soportado ? (
          <p className="field__hint">{t(LOCALE, 'settings.app.shortcut.unsupported')}</p>
        ) : acceso.existe ? (
          <p className="field__hint">
            {t(LOCALE, 'settings.app.shortcut.exists', { path: acceso.ruta ?? '' })}
          </p>
        ) : (
          <p className="settings__actions">
            <button
              type="button"
              className="button"
              onClick={() => void crear()}
              disabled={creando}
            >
              {t(LOCALE, 'settings.app.shortcut.create')}
            </button>
          </p>
        )}

        {error !== undefined && (
          <p className="field__hint" role="alert">
            {t(LOCALE, 'settings.app.shortcut.failed', { message: error })}
          </p>
        )}
      </section>
    </>
  )
}
