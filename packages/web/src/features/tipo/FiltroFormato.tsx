/**
 * El filtro de formato: `Todo` · `Series` · `Películas`.
 *
 * Es el **único** eje que queda desde T372: la aplicación sirve anime y películas
 * de anime, así que la familia de contenido desapareció. Por eso puede llevar su
 * rótulo visible, medir lo que mide un mando y quedarse pegado bajo la cabecera:
 * antes competía con la píldora de familia que vivía arriba y se leía como una
 * fila suelta.
 *
 * **En el móvil no es una fila.** El carril de tres píldoras ocupaba el sitio del
 * contenido y se leía como una segunda cabecera; ahí el filtro es una píldora
 * compacta dentro de la cabecera, con el formato actual como texto y un
 * desplegable. La fila de la pantalla se apaga por hoja y la compacta se pinta
 * sólo en `home` y `search`, que son las listas que filtra. El ancla de la guía
 * se resuelve sola: `elementoDeAncla` se queda con la copia visible.
 *
 * Son enlaces con `aria-current` en el carril: el formato vive en la dirección
 * (`?formato=`), se puede abrir en otra pestaña y el botón de atrás deshace el
 * cambio. Sin `formato=` la opción activa es «Todo».
 */

import { DEFAULT_LOCALE } from '@rona/core/i18n'
import type { MediaFormat } from '@rona/core/models'
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import { Link, useNavigate, usePath } from '../../router'
import { ANCLAS } from '../guia/guia'
import { formatoFromPath, pathConFormato } from './tipo'

/** Las tres opciones, en el orden en que se enseñan. */
const OPCIONES: readonly (MediaFormat | undefined)[] = [undefined, 'series', 'movie']

/** Las tres claves, escritas una por una: el catálogo se lee así. */
const CLAVE: Readonly<Record<'all' | 'series' | 'movie', string>> = {
  all: 'media.format.all',
  series: 'media.format.series',
  movie: 'media.format.movie',
}

function claveDeFormato(formato: MediaFormat | undefined): string {
  return CLAVE[formato ?? 'all']
}

/** El formato de un valor del `select`, sin aceptar cualquier texto. */
function formatoDeValor(valor: string): MediaFormat | undefined {
  return valor === 'series' || valor === 'movie' ? valor : undefined
}

/** El valor del `select` para un formato de la dirección. */
function valorDeFormato(formato: MediaFormat | undefined): string {
  return formato ?? 'all'
}

export interface FiltroFormatoProps {
  /**
   * La variante de la cabecera.
   *
   * Es un desplegable de una sola línea en vez del carril de tres píldoras: en
   * un teléfono el carril entero no cabe sin convertirse en una segunda
   * cabecera, y el formato activo basta para saber qué se está mirando.
   */
  readonly compacto?: boolean
}

export function FiltroFormato(props: FiltroFormatoProps): ReactNode {
  const path = usePath()
  const navigate = useNavigate()
  const actual = formatoFromPath(path)

  if (props.compacto === true) {
    return (
      <div className="filtro-compacto" data-tour={ANCLAS.tipo}>
        <label className="formato__select">
          <span className="solo-lectores">{t(DEFAULT_LOCALE, 'media.format.label')}</span>
          <select
            value={valorDeFormato(actual)}
            onChange={(evento) =>
              navigate.push(pathConFormato(path, formatoDeValor(evento.target.value)))
            }
          >
            {OPCIONES.map((opcion) => (
              <option key={opcion ?? 'all'} value={valorDeFormato(opcion)}>
                {t(DEFAULT_LOCALE, claveDeFormato(opcion))}
              </option>
            ))}
          </select>
          <ChevronDown className="formato__select-icono" size={16} aria-hidden="true" />
        </label>
      </div>
    )
  }

  return (
    <div className="formato" data-tour={ANCLAS.tipo}>
      <span className="formato__rotulo" id="formato-rotulo">
        {t(DEFAULT_LOCALE, 'media.format.label')}
      </span>
      <nav className="formato__opciones" aria-labelledby="formato-rotulo">
        {OPCIONES.map((opcion) => (
          <Link
            key={opcion ?? 'all'}
            to={pathConFormato(path, opcion)}
            className="formato__opcion"
            ariaCurrent={opcion === actual ? 'page' : undefined}
          >
            {t(DEFAULT_LOCALE, claveDeFormato(opcion))}
          </Link>
        ))}
      </nav>
    </div>
  )
}
