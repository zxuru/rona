import { describe, expect, test } from 'bun:test'
import {
  getAnime,
  getEpisode,
  getEpisodes,
  getEpisodesPage,
  getFeed,
  getLatestEpisode,
  getTrending,
  resolveStream,
  search,
} from './call'
import { createRegistry } from './registry'
import type { CallOptions, Provider } from './types'

const REF = { providerId: 'fixture', value: 'titulo-1' }

const OPTIONS: CallOptions = { signal: new AbortController().signal, timeoutMs: 8000 }

function provider(overrides: Partial<Provider> = {}): Provider {
  return {
    id: 'fixture',
    name: 'Fixture',
    apiVersion: '1',
    capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
    search: async () => [],
    getAnime: async () => ({ ref: REF, title: 'Un título', genres: [], studios: [] }),
    getEpisodes: async () => [],
    resolveStream: async () => [],
    ...overrides,
  }
}

const RESULT = { ref: REF, title: 'Un título' }

/**
 * Un proveedor registrado a partir de una forma cruda.
 *
 * Se pasa por el registro a propósito: permite escribir métodos que devuelven
 * lo que no deben —un `undefined`, un objeto al que le falta un campo— **sin
 * ninguna conversión de tipo en la prueba**. El registro valida la forma del
 * plugin, no lo que sus métodos devuelven, que es exactamente lo que aquí se
 * quiere probar.
 */
function rawProvider(overrides: Record<string, unknown> = {}): Provider {
  const registry = createRegistry([
    {
      id: 'fixture',
      name: 'Fixture',
      apiVersion: '1',
      capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
      search: async () => [],
      getAnime: async () => ({ ref: REF, title: 'Un título', genres: [], studios: [] }),
      getEpisodes: async () => [],
      resolveStream: async () => [],
      ...overrides,
    },
  ])

  const registered = registry.get('fixture')
  if (registered === undefined) throw new Error('el proveedor de prueba no se registró')

  return registered
}

describe('call: la excepción del plugin se convierte en Result', () => {
  test('un search que lanza devuelve un error y no rechaza la promesa', async () => {
    const boom = new Error('el sitio cambió de forma')
    const result = await search(
      provider({
        search: async () => {
          throw boom
        },
      }),
      'naruto',
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('fixture')
      expect(result.error.message).toContain('search')
      expect(result.error.message).toContain('el sitio cambió de forma')
      expect(result.error.context.kind).toBe('threw')
      expect(result.error.cause).toBe(boom)
    }
  })

  test('un plugin que lanza algo que no es un Error tampoco escapa', async () => {
    const result = await search(
      provider({
        search: async () => {
          throw 'texto suelto'
        },
      }),
      'naruto',
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('texto suelto')
      expect(result.error.context.kind).toBe('threw')
    }
  })

  test('un timeout y una cancelación no se confunden', async () => {
    const timeout = await search(
      provider({
        search: async () => {
          throw new DOMException('se agotó', 'TimeoutError')
        },
      }),
      'naruto',
      OPTIONS,
    )
    const aborted = await search(
      provider({
        search: async () => {
          throw new DOMException('cancelado', 'AbortError')
        },
      }),
      'naruto',
      OPTIONS,
    )

    expect(timeout.ok).toBe(false)
    expect(aborted.ok).toBe(false)
    if (!timeout.ok) expect(timeout.error.context.kind).toBe('timeout')
    if (!aborted.ok) expect(aborted.error.context.kind).toBe('aborted')
  })

  test('un proveedor que se cuelga se corta por el plazo del SDK', async () => {
    const colgado = provider({
      capabilities: { search: true, sub: true, dub: false, trending: false, feed: true },
      getFeed: () => new Promise(() => {}),
    })
    const inicio = Date.now()
    const result = await getFeed(colgado, {
      signal: new AbortController().signal,
      timeoutMs: 25,
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.context.kind).toBe('timeout')
      expect(result.error.message).toContain('no respondió en 25 ms')
    }
    expect(Date.now() - inicio).toBeLessThan(1000)
  })

  test('la cancelación del usuario se distingue por la señal que se pasó', async () => {
    const controller = new AbortController()
    const result = await search(
      provider({
        search: async (_query, options) => {
          controller.abort()
          throw options.signal.reason
        },
      }),
      'naruto',
      { signal: controller.signal, timeoutMs: 8000 },
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('aborted')
  })
})

describe('call: la capacidad declarada manda', () => {
  test('sin capabilities.search no se llama al plugin', async () => {
    let calls = 0
    const quiet = provider({
      capabilities: { search: false, sub: true, dub: false, trending: false, feed: false },
      search: async () => {
        calls += 1
        return []
      },
    })

    const result = await search(quiet, 'naruto', OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('unsupported')
    expect(calls).toBe(0)
  })

  test('sin capabilities.trending no se llama a getTrending', async () => {
    let calls = 0
    const quiet = provider({
      getTrending: async () => {
        calls += 1
        return []
      },
    })

    const result = await getTrending(quiet, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('unsupported')
    expect(calls).toBe(0)
  })

  test('con capabilities.trending pero sin método, se responde sin lanzar', async () => {
    const lying = provider({
      capabilities: { search: true, sub: true, dub: false, trending: true, feed: false },
    })

    const result = await getTrending(lying, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('unsupported')
  })

  test('con capabilities.trending y método, se devuelve lo validado', async () => {
    const trending = provider({
      capabilities: { search: true, sub: true, dub: false, trending: true, feed: false },
      getTrending: async () => [RESULT],
    })

    const result = await getTrending(trending, OPTIONS)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value).toEqual([RESULT])
  })
})

describe('call: el feed, con la capacidad como puerta', () => {
  test('sin capabilities.feed no se llama al plugin', async () => {
    let calls = 0
    const quiet = provider({
      getFeed: async () => {
        calls += 1
        return []
      },
    })

    const result = await getFeed(quiet, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('unsupported')
    expect(calls).toBe(0)
  })

  test('con capabilities.feed pero sin método, se responde sin lanzar', async () => {
    const lying = provider({
      capabilities: { search: true, sub: true, dub: false, trending: false, feed: true },
    })

    const result = await getFeed(lying, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('unsupported')
  })

  test('con capacidad y método, se devuelve lo validado, con su fecha', async () => {
    const conFecha = { ...RESULT, publishedAt: '2026-10-11T02:00:00.000Z' }
    const fuente = provider({
      capabilities: { search: true, sub: true, dub: false, trending: false, feed: true },
      getFeed: async () => [conFecha],
    })

    const result = await getFeed(fuente, OPTIONS)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value).toEqual([conFecha])
  })

  test('una fecha que no es ISO se rechaza antes de salir', async () => {
    const fuente = rawProvider({
      capabilities: { search: true, sub: true, dub: false, trending: false, feed: true },
      getFeed: async () => [{ ...RESULT, publishedAt: 'el martes' }],
    })

    const result = await getFeed(fuente, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.context.kind).toBe('invalid-shape')
      expect(result.error.message).toContain('publishedAt')
    }
  })

  test('un feed que lanza se convierte en Result, no en excepción', async () => {
    const roto = provider({
      capabilities: { search: true, sub: true, dub: false, trending: false, feed: true },
      getFeed: async () => {
        throw new Error('el XML del feed cambió de forma')
      },
    })

    const result = await getFeed(roto, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('el XML del feed cambió de forma')
      expect(result.error.context.kind).toBe('threw')
    }
  })
})

describe('call: la respuesta se valida antes de salir', () => {
  test('un campo que falta se rechaza nombrando el campo', async () => {
    const result = await search(
      rawProvider({ search: async () => [{ ref: REF }] }),
      'naruto',
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.context.kind).toBe('invalid-shape')
      expect(result.error.message).toContain('title')
    }
  })

  test('un campo de más también se rechaza, porque los schemas son estrictos', async () => {
    const result = await search(
      provider({ search: async () => [{ ...RESULT, sobra: true }] }),
      'naruto',
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).toContain('sobra')
  })

  test('un header inválido de un stream se rechaza nombrando el header', async () => {
    const result = await resolveStream(
      provider({
        resolveStream: async () => [
          {
            url: 'https://ejemplo/a.mp4',
            kind: 'file',
            headers: { 'X Malo': 'x' },
          },
        ],
      }),
      { episodeRef: REF, mode: 'sub' },
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).toContain('X Malo')
  })

  test('un body que no es el tipo prometido no llega a quien llama', async () => {
    const result = await search(rawProvider({ search: async () => undefined }), 'naruto', OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('invalid-shape')
  })

  test('una resolución de stream válida devuelve las cabeceras al consumidor', async () => {
    const source = {
      url: 'https://ejemplo/a.mp4',
      kind: 'file' as const,
      headers: { Referer: 'https://sitio.example' },
    }
    const result = await resolveStream(
      provider({ resolveStream: async () => [source] }),
      { episodeRef: REF, mode: 'sub' },
      OPTIONS,
    )

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value[0]?.headers).toEqual({ Referer: 'https://sitio.example' })
  })
})

describe('call: los otros métodos se comportan igual', () => {
  test('getAnime devuelve el detalle validado', async () => {
    const result = await getAnime(provider(), REF, OPTIONS)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.title).toBe('Un título')
  })

  test('getEpisodes convierte la excepción en error', async () => {
    const result = await getEpisodes(
      provider({
        getEpisodes: async () => {
          throw new Error('sin episodios')
        },
      }),
      REF,
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).toContain('getEpisodes')
  })

  test('un detalle sin géneros ni estudios se rechaza: el contrato los exige', async () => {
    const result = await getAnime(
      rawProvider({ getAnime: async () => ({ ref: REF, title: 'T' }) }),
      REF,
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).toContain('genres')
  })
})

describe('call: los episodios por página', () => {
  const EPISODIO = { ref: REF, animeRef: REF, number: 12.5, mode: 'sub' as const }

  /** Un plugin que declara la capacidad y cumple los tres métodos. */
  function paginado(overrides: Partial<Provider> = {}): Provider {
    return provider({
      capabilities: {
        search: true,
        sub: true,
        dub: false,
        trending: false,
        feed: false,
        episodePages: true,
      },
      getEpisodesPage: async () => ({ episodes: [EPISODIO], page: 1, hasMore: true }),
      getEpisode: async () => EPISODIO,
      getLatestEpisode: async () => EPISODIO,
      ...overrides,
    })
  }

  test('sin la capacidad declarada, la página se responde sin lanzar', async () => {
    const result = await getEpisodesPage(provider(), REF, 1, OPTIONS)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.context.kind).toBe('unsupported')
  })

  test('con la capacidad, la página se valida antes de salir', async () => {
    const result = await getEpisodesPage(paginado(), REF, 1, OPTIONS)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.page).toBe(1)
      expect(result.value.hasMore).toBe(true)
      expect(result.value.episodes[0]?.number).toBe(12.5)
    }
  })

  test('una página 0 se rechaza nombrando el campo', async () => {
    const result = await getEpisodesPage(
      paginado({ getEpisodesPage: async () => ({ episodes: [], page: 0, hasMore: false }) }),
      REF,
      1,
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).toContain('page')
  })

  test('getEpisode devuelve el episodio decimal', async () => {
    const result = await getEpisode(paginado(), REF, 12.5, OPTIONS)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.number).toBe(12.5)
  })

  test('getLatestEpisode no llama al plugin si no declaró la capacidad', async () => {
    let llamadas = 0
    const mentiroso = provider({
      getLatestEpisode: async () => {
        llamadas += 1

        return EPISODIO
      },
    })

    const result = await getLatestEpisode(mentiroso, REF, OPTIONS)

    expect(result.ok).toBe(false)
    expect(llamadas).toBe(0)
  })

  test('un episodio que no cumple el schema se rechaza nombrando el campo', async () => {
    const result = await getEpisode(
      paginado({ getEpisode: async () => ({ ref: REF, animeRef: REF, number: -1, mode: 'sub' }) }),
      REF,
      1,
      OPTIONS,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).toContain('number')
  })
})
