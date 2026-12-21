#!/usr/bin/env bash
# Prepara un entorno temporal con proveedores de prueba y ejecuta la prueba de
# integración nativa contra el servidor Bun real.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
BASE="$RAIZ/.tmp/nativo-prueba"
rm -rf "$BASE"
mkdir -p "$BASE/config/providers" "$BASE/data"

cat > "$BASE/config/providers/fixture.ts" <<'EOF'
import { createFixtureProvider } from '@rona/providers-fixture'
export default createFixtureProvider({})
EOF

cat > "$BASE/config/providers/prueba.ts" <<'EOF'
const upstream = process.env.RONA_PRUEBA_UPSTREAM

export default {
  id: 'prueba',
  name: 'Proveedor de integración',
  apiVersion: '1',
  capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
  async search() {
    return [{
      ref: { providerId: 'prueba', value: 'titulo-prueba' },
      title: 'Título de prueba',
      coverUrl: `${upstream}/portada.png`,
      year: 2024,
      kind: 'tv',
      format: 'series',
    }]
  },
  async getAnime(ref) {
    return {
      ref,
      title: 'Título de prueba',
      coverUrl: `${upstream}/portada.png`,
      year: 2024,
      kind: 'tv',
      format: 'series',
      synopsis: 'Ficha del proveedor de integración.',
      status: 'finished',
      episodeCount: 1,
      genres: ['Drama'],
      studios: ['Estudio Prueba'],
    }
  },
  async getEpisodes(ref) {
    return [{
      ref: { providerId: 'prueba', value: 'titulo-prueba#1' },
      animeRef: ref,
      number: 1,
      title: 'Episodio 1',
      durationS: 1440,
      mode: 'sub',
    }]
  },
  async resolveStream() {
    return [
      {
        url: `${upstream}/roto/master.m3u8`,
        kind: 'hls',
        quality: '1080p',
        subtitles: [
          { lang: 'es', label: 'Español (VTT)', url: `${upstream}/subs/es.vtt`, format: 'vtt', default: true },
          { lang: 'es', label: 'Español (ASS)', url: `${upstream}/subs/es.ass`, format: 'ass' },
        ],
      },
      {
        url: `${upstream}/video/master.m3u8`,
        kind: 'hls',
        quality: '720p',
        subtitles: [
          { lang: 'es', label: 'Español (SRT)', url: `${upstream}/subs/es.srt`, format: 'srt' },
        ],
      },
      {
        url: `${upstream}/video.mp4`,
        kind: 'file',
        quality: '480p',
        subtitles: [],
      },
    ]
  },
}
EOF

export RONA_RAIZ="$RAIZ"
export RONA_CONFIG_DIR="$BASE/config"
export RONA_DATA_DIR="$BASE/data"
export RONA_CACHE_DIR="$BASE/cache"
export RONA_ALLOW_LOOPBACK=1
export RONA_ANILIST_OFFLINE=1
export RONA_ANISKIP_OFFLINE=1

"$RAIZ/nativo/build/prueba-integracion" "$@"
QT_QPA_PLATFORM=offscreen "$RAIZ/nativo/build/prueba-reproductor" "$@"
QT_QPA_PLATFORM=offscreen "$RAIZ/nativo/build/prueba-inicio" "$@"
QT_QPA_PLATFORM=offscreen "$RAIZ/nativo/build/prueba-buscar" "$@"
QT_QPA_PLATFORM=offscreen "$RAIZ/nativo/build/prueba-pantallas" "$@"
QT_QPA_PLATFORM=offscreen "$RAIZ/nativo/build/prueba-escritorio" "$@"
"$RAIZ/nativo/build/prueba-api" "$@"
"$RAIZ/nativo/build/prueba-consumo" "$@"
"$RAIZ/nativo/build/prueba-servidor" "$@"
