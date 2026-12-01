/**
 * El aviso de versión nueva en el teléfono.
 *
 * En escritorio de Windows la app se actualiza sola y el aviso vive en Ajustes.
 * En Android no hay tienda ni actualizador: el archivo se descarga y se instala
 * encima. Sin este renglón, quien tiene la app abierta no se entera de que hay
 * una versión nueva, y el único camino sería acordarse de mirar Ajustes.
 *
 * Tres decisiones:
 *
 * 1. **Sólo en móvil.** En escritorio ya existe su propia vía y duplicarla sería
 *    dos avisos para lo mismo.
 * 2. **Sólo si se pudo preguntar.** Un fallo de red no se convierte en «hay
 *    versión nueva» ni en «estás al día».
 * 3. **Se puede posponer por versión.** «Ahora no» guarda la versión pospuesta y
 *    el aviso no vuelve hasta la siguiente: un renglón que reaparece en cada
 *    arranque se acaba ignorando.
 */

import { type ActualizacionResponse, actualizacionResponseSchema } from '@rona/core/api'
import { DEFAULT_LOCALE } from '@rona/core/i18n'
import { Download } from 'lucide-react'
import { type MouseEvent, type ReactNode, useEffect, useState } from 'react'
import { apiGet } from '../../api/client'
import { useCapabilities } from '../../capabilities'
import { t } from '../../i18n'
import { safeUrl } from '../../lib/safe-url'
import { instalarActualizacion } from '../settings/instalar'

/** La versión que el usuario ya pospuso. */
export const CLAVE_POSPUESTA = 'rona.aviso-actualizacion'

/** El plazo de la consulta: GitHub contesta rápido o no contesta. */
const ESPERA_MS = 8_000

function versionPospuesta(): string | null {
  try {
    return localStorage.getItem(CLAVE_POSPUESTA)
  } catch {
    // Sin almacenamiento el aviso simplemente vuelve a salir: no rompe la home.
    return null
  }
}

function posponer(version: string): void {
  try {
    localStorage.setItem(CLAVE_POSPUESTA, version)
  } catch {
    // Igual que arriba: se pierde la preferencia, no la pantalla.
  }
}

export interface AvisoActualizacionProps {
  readonly version: string
  readonly destino: string | null
  readonly descargando?: boolean | undefined
  readonly onDescargar?: (() => void) | undefined
  readonly onPosponer: () => void
}

/**
 * El renglón, sin efectos: la versión y el enlace ya resueltos.
 *
 * Está separado para poder comprobarlo sin montar la home entera.
 */
export function AvisoActualizacionContenido(props: AvisoActualizacionProps): ReactNode {
  /*
    Si la app corre en Android, el toque se queda dentro: descarga e instalador
    del sistema. Si no hay puente, el enlace sigue su curso normal.
  */
  function descargar(evento: MouseEvent<HTMLAnchorElement>): void {
    if (props.destino === null) return
    if (!instalarActualizacion(props.destino)) return

    evento.preventDefault()
    props.onDescargar?.()
  }

  return (
    <div className="aviso-actualizacion" role="status">
      <div>
        <p className="aviso-actualizacion__titulo">
          {t(DEFAULT_LOCALE, 'home.update.title', { version: props.version })}
        </p>
        <p className="field__hint">{t(DEFAULT_LOCALE, 'home.update.body')}</p>
      </div>

      <p className="settings__actions">
        {props.destino === null ? null : (
          <a
            className="button"
            href={props.destino}
            target="_blank"
            rel="noreferrer"
            onClick={descargar}
            aria-disabled={props.descargando === true}
          >
            <Download aria-hidden="true" size={18} />
            {t(
              DEFAULT_LOCALE,
              props.descargando === true ? 'home.update.downloading' : 'home.update.action',
            )}
          </a>
        )}
        <button type="button" className="button" onClick={props.onPosponer}>
          {t(DEFAULT_LOCALE, 'home.update.later')}
        </button>
      </p>
    </div>
  )
}

export function AvisoActualizacion(): ReactNode {
  const { platform } = useCapabilities()
  const [estado, setEstado] = useState<ActualizacionResponse | undefined>(undefined)
  const [oculto, setOculto] = useState(false)
  // La descarga la hace Android; aquí sólo se cambia el texto del botón.
  const [descargando, setDescargando] = useState(false)

  useEffect(() => {
    if (platform !== 'mobile') return

    let vivo = true

    apiGet('/api/aplicacion/actualizacion', actualizacionResponseSchema, {
      timeoutMs: ESPERA_MS,
    }).then(
      (respuesta) => {
        if (vivo) setEstado(respuesta)
      },
      () => {
        // Sin respuesta no se avisa: callar es mejor que inventar una versión.
      },
    )

    return () => {
      vivo = false
    }
  }, [platform])

  if (platform !== 'mobile' || oculto) return null

  const version = estado?.ultima ?? null
  if (estado === undefined || !estado.consultado || !estado.hayNueva || version === null) {
    return null
  }

  if (versionPospuesta() === version) return null

  return (
    <AvisoActualizacionContenido
      version={version}
      destino={safeUrl(estado.apk ?? estado.url ?? undefined)}
      descargando={descargando}
      onDescargar={() => setDescargando(true)}
      onPosponer={() => {
        posponer(version)
        setOculto(true)
      }}
    />
  )
}
