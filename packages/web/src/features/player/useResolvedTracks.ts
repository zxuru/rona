/**
 * Las pistas de subtítulos, con sus rutas resueltas para la cáscara.
 *
 * En escritorio el `<track>` pide `/api/subtitles/...` al servidor. En el móvil
 * no hay servidor detrás del origen: el WebView pediría `index.html` y la pista
 * no llegaría. Se piden por el transporte y se convierten en `blob:`, igual que
 * las portadas.
 *
 * La lista se resuelve **entera antes de pintarla** para que el orden de los
 * `<track>` coincida con el de la lista que usa el menú: un índice que se
 * desplaza enciende el subtítulo equivocado.
 */

import { useEffect, useRef, useState } from 'react'
import { resourceLoader } from '../../api/resources'
import type { SafeTrack } from './usePlayer'

export function useResolvedTracks(tracks: readonly SafeTrack[]): readonly SafeTrack[] {
  const [resueltas, setResueltas] = useState<readonly SafeTrack[]>(() =>
    resourceLoader() === undefined ? tracks : [],
  )
  const clave = tracks.map((track) => track.url).join('\n')
  const ultimas = useRef(tracks)
  ultimas.current = tracks

  useEffect(() => {
    const cargar = resourceLoader()
    const actuales = clave === '' ? [] : ultimas.current

    if (cargar === undefined) {
      setResueltas(actuales)

      return
    }

    let vivo = true
    setResueltas([])

    void Promise.allSettled(
      actuales.map(async (track) => ({ ...track, url: await cargar(track.url) })),
    ).then((resultados) => {
      if (!vivo) return

      // Una pista que no llegó se cae de la lista: el menú no debe ofrecer un
      // subtítulo que el `<track>` va a dejar en blanco.
      setResueltas(
        resultados.flatMap((resultado) =>
          resultado.status === 'fulfilled' ? [resultado.value] : [],
        ),
      )
    })

    return () => {
      vivo = false
    }
    // La clave resume las rutas: un array nuevo con las mismas pistas no tiene
    // que volver a pedirlas.
  }, [clave])

  return resueltas
}
