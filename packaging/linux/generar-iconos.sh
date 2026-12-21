#!/usr/bin/env bash
# Rasteriza el maestro `packaging/icons/icon.svg` a los PNG que usan la ventana,
# la bandeja y el menú de aplicaciones. Requiere `rsvg-convert` (librsvg).
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
ICONOS="$RAIZ/packaging/icons"
SVG="$ICONOS/icon.svg"

if ! command -v rsvg-convert >/dev/null 2>&1; then
  echo "Falta rsvg-convert (paquete librsvg en Arch, librsvg2-bin en Debian/Ubuntu)." >&2
  exit 1
fi
if [ ! -f "$SVG" ]; then
  echo "No existe el maestro $SVG" >&2
  exit 1
fi

for talla in 16 32 48 64 128 256 512 1024; do
  rsvg-convert -w "$talla" -h "$talla" "$SVG" -o "$ICONOS/icon-$talla.png"
done
cp "$ICONOS/icon-256.png" "$ICONOS/icon.png"
echo "Iconos regenerados en $ICONOS"
