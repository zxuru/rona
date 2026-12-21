#!/usr/bin/env bash
# Instala el cliente Qt en el perfil del usuario (o en el prefijo indicado):
#   bin/rona-nativa
#   lib/rona/rona-servidor   (opcional, si se pasa --servidor)
#   share/applications/rona.desktop
#   share/icons/hicolor/<talla>/apps/rona.png
#
# No requiere root con el prefijo por defecto (`$HOME/.local`). No toca la
# configuración de datos de RoNa ni descarga nada.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
PREFIJO="${HOME:-}/.local"
BINARIO="$RAIZ/nativo/build/rona-nativa"
SERVIDOR=""
REGISTRAR=1

while [ "$#" -gt 0 ]; do
  case "$1" in
    --prefijo)
      PREFIJO="${2:?falta la ruta del prefijo}"
      shift 2
      ;;
    --binario)
      BINARIO="${2:?falta la ruta del binario}"
      shift 2
      ;;
    --servidor)
      SERVIDOR="${2:?falta la ruta del servidor empaquetado}"
      shift 2
      ;;
    --sin-registrar)
      REGISTRAR=0
      shift
      ;;
    *)
      echo "Uso: $0 [--prefijo DIR] [--binario RUTA] [--servidor RUTA] [--sin-registrar]" >&2
      exit 2
      ;;
  esac
done

if [ ! -x "$BINARIO" ]; then
  echo "No existe el ejecutable $BINARIO. Compila antes con: bun run nativo:build" >&2
  exit 1
fi

mkdir -p "$PREFIJO/bin" "$PREFIJO/lib/rona" "$PREFIJO/share/applications"
install -m 0755 "$BINARIO" "$PREFIJO/bin/rona-nativa"
if [ -n "$SERVIDOR" ]; then
  if [ ! -x "$SERVIDOR" ]; then
    echo "No existe el servidor empaquetado $SERVIDOR" >&2
    exit 1
  fi
  install -m 0755 "$SERVIDOR" "$PREFIJO/lib/rona/rona-servidor"
fi

# El lanzador usa la ruta absoluta instalada para no depender de que
# `~/.local/bin` esté en el PATH del gestor de ventanas.
sed "s|^Exec=.*|Exec=$PREFIJO/bin/rona-nativa %U|" \
  "$RAIZ/packaging/linux/rona.desktop" > "$PREFIJO/share/applications/rona.desktop"

for talla in 16 32 48 64 128 256 512; do
  mkdir -p "$PREFIJO/share/icons/hicolor/${talla}x${talla}/apps"
  install -m 0644 "$RAIZ/packaging/icons/icon-$talla.png" \
    "$PREFIJO/share/icons/hicolor/${talla}x${talla}/apps/rona.png"
done
mkdir -p "$PREFIJO/share/icons/hicolor/scalable/apps"
install -m 0644 "$RAIZ/packaging/icons/icon.svg" \
  "$PREFIJO/share/icons/hicolor/scalable/apps/rona.svg"

if [ "$REGISTRAR" -eq 1 ]; then
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database -q "$PREFIJO/share/applications" || true
  fi
  if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -q -t -f "$PREFIJO/share/icons/hicolor" >/dev/null 2>&1 || true
  fi
  if command -v xdg-mime >/dev/null 2>&1; then
    xdg-mime default rona.desktop x-scheme-handler/rona >/dev/null 2>&1 || true
  fi
fi

echo "RoNa instalado en $PREFIJO"
echo "  ejecutable: $PREFIJO/bin/rona-nativa"
if [ -n "$SERVIDOR" ]; then echo "  servidor:   $PREFIJO/lib/rona/rona-servidor"; else echo "  servidor:   se usará bun + packages/cli (no se instaló uno empaquetado)"; fi
echo "  lanzador:   $PREFIJO/share/applications/rona.desktop"
