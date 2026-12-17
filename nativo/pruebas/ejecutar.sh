#!/usr/bin/env bash
# Prepara un entorno temporal con el proveedor de fixture y ejecuta la prueba
# de integración nativa contra el servidor Bun real.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
BASE="$RAIZ/.tmp/nativo-prueba"
rm -rf "$BASE"
mkdir -p "$BASE/config/providers" "$BASE/data"

cat > "$BASE/config/providers/fixture.ts" <<'EOF'
import { createFixtureProvider } from '@rona/providers-fixture'
export default createFixtureProvider({})
EOF

export RONA_RAIZ="$RAIZ"
export RONA_CONFIG_DIR="$BASE/config"
export RONA_DATA_DIR="$BASE/data"
export RONA_CACHE_DIR="$BASE/cache"

"$RAIZ/nativo/build/prueba-integracion" "$@"
