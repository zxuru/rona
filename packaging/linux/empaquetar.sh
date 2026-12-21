#!/usr/bin/env bash
# Empaqueta RoNa para Linux x86_64 como AppImage autocontenido:
#   - `rono-nativa` (cliente Qt 6 Quick/Multimedia/Network/Widgets)
#   - `rona-servidor` (servidor Bun compilado con las migraciones incrustadas)
#   - bibliotecas Qt y plugins necesarios (plataformas xcb/Wayland/offscreen,
#     multimedia FFmpeg, formatos de imagen, TLS, integración Wayland/xcb)
#   - módulos QML que importa la interfaz
#   - `rona.desktop` e iconos de la marca
#
# No incluye WebKitGTK, GTK 3 ni el plugin de tema Qt `libqgtk3.so`; el script
# comprueba al final que no haya enlaces a `webkit` ni `gtk`.
#
# Requiere: bun, cmake, Qt 6.8+ (Arch: qt6-declarative qt6-multimedia),
#   patchelf, ldd y curl (sólo si hay que descargar appimagetool).
#
# Uso:
#   packaging/linux/empaquetar.sh [--salida DIR]
#   APPIMAGETOOL=/ruta/appimagetool packaging/linux/empaquetar.sh
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
SALIDA="$RAIZ/dist"
OBRA="$RAIZ/.tmp/empaquetado"

# Localización de plugins, módulos QML y bibliotecas de Qt. En Arch/CachyOS
# viven en /usr/lib/qt6 (y /usr/lib); con el Qt oficial de Qt Group
# (install-qt-action, aqtinstall) cuelgan de $QT_ROOT_DIR. RONA_QT_PLUGINS,
# RONA_QT_QML y RONA_QT_LIBS permiten fijarlos a mano.
detectar_qt() {
  QTLIB="${RONA_QT_LIBS:-}"
  if [ -n "${RONA_QT_PLUGINS:-}" ] || [ -n "${RONA_QT_QML:-}" ]; then
    QTP="${RONA_QT_PLUGINS:-}"
    QML="${RONA_QT_QML:-}"
    return
  fi
  if [ -n "${QT_ROOT_DIR:-}" ] && [ -d "$QT_ROOT_DIR/plugins" ] && [ -d "$QT_ROOT_DIR/qml" ]; then
    QTP="$QT_ROOT_DIR/plugins"
    QML="$QT_ROOT_DIR/qml"
    if [ -z "$QTLIB" ] && [ -d "$QT_ROOT_DIR/lib" ]; then QTLIB="$QT_ROOT_DIR/lib"; fi
    return
  fi
  local consulta ruta_plugins ruta_qml ruta_libs
  for consulta in qmake6 qmake; do
    if command -v "$consulta" >/dev/null 2>&1; then
      ruta_plugins="$("$consulta" -query QT_INSTALL_PLUGINS 2>/dev/null || true)"
      ruta_qml="$("$consulta" -query QT_INSTALL_QML 2>/dev/null || true)"
      if [ -n "$ruta_plugins" ] && [ -n "$ruta_qml" ] \
         && [ -d "$ruta_plugins" ] && [ -d "$ruta_qml" ]; then
        QTP="$ruta_plugins"
        QML="$ruta_qml"
        if [ -z "$QTLIB" ]; then
          ruta_libs="$("$consulta" -query QT_INSTALL_LIBS 2>/dev/null || true)"
          if [ -n "$ruta_libs" ] && [ -d "$ruta_libs" ]; then QTLIB="$ruta_libs"; fi
        fi
        return
      fi
    fi
  done
  QTP="${RONA_QT_PLUGINS:-/usr/lib/qt6/plugins}"
  QML="${RONA_QT_QML:-/usr/lib/qt6/qml}"
}
detectar_qt

# appimagetool "continuous" probado al escribir el script. Si upstream cambia el
# archivo, se puede pasar otro con APPIMAGETOOL=... o permitir el cambio con
# RONA_PERMITIR_APPIMAGETOOL_DISTINTO=1.
APPIMAGETOOL_URL="https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage"
APPIMAGETOOL_SHA256="e8c1169c4af66c3184d7ee110713d4be04befe671fa358e2c1591ee840553b03"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --salida)
      SALIDA="${2:?falta la carpeta de salida}"
      shift 2
      ;;
    *)
      echo "Uso: $0 [--salida DIR]" >&2
      exit 2
      ;;
  esac
done

for herramienta in bun cmake patchelf ldd; do
  if ! command -v "$herramienta" >/dev/null 2>&1; then
    echo "Falta $herramienta en el PATH." >&2
    exit 1
  fi
done
if [ ! -d "$QTP" ] || [ ! -d "$QML" ]; then
  echo "No encuentro los plugins/QML de Qt en $QTP y $QML." >&2
  echo "Instala Qt 6.8+ o define QT_ROOT_DIR (Qt oficial), RONA_QT_PLUGINS y RONA_QT_QML." >&2
  exit 1
fi

VERSION="$(sed -n 's/^[[:space:]]*"version":[[:space:]]*"\([^"]*\)".*/\1/p' "$RAIZ/package.json" | head -1)"
if [ -z "$VERSION" ]; then
  echo "No pude leer la versión de package.json" >&2
  exit 1
fi

echo "==> Compilando cliente Qt $VERSION"
(cd "$RAIZ" && bun run nativo:build >/dev/null)

if [ ! -x "$RAIZ/nativo/build/rona-nativa" ]; then
  echo "No se generó nativo/build/rona-nativa" >&2
  exit 1
fi

rm -rf "$OBRA"
mkdir -p "$OBRA" "$OBRA/AppDir/usr/bin" "$OBRA/AppDir/usr/lib" \
  "$OBRA/AppDir/usr/plugins" "$OBRA/AppDir/usr/qml" \
  "$OBRA/AppDir/usr/share/applications" "$OBRA/AppDir/usr/share/icons/hicolor"

echo "==> Compilando servidor Bun autocontenido (con migraciones incrustadas)"
(cd "$RAIZ" && bun build --compile packages/cli/src/index.ts \
  --outfile "$OBRA/rona-servidor" \
  --asset packages/catalog-store/src/migrations >/dev/null)

APPDIR="$OBRA/AppDir"

echo "==> Copiando ejecutables, lanzador, .desktop e iconos"
install -m 0755 "$RAIZ/nativo/build/rona-nativa" "$APPDIR/usr/bin/rona-nativa"
install -m 0755 "$OBRA/rona-servidor" "$APPDIR/usr/bin/rona-servidor"
# `usr/bin/qt.conf` hace que Qt busque plugins en usr/plugins y QML en usr/qml.
cat > "$APPDIR/usr/bin/qt.conf" <<'EOF'
[Paths]
Prefix = ..
EOF

cat > "$APPDIR/AppRun" <<'EOF'
#!/bin/sh
# Lanzador del AppImage: resuelve el AppDir tanto montado como extraído.
aqui=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
export LD_LIBRARY_PATH="$aqui/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export QT_PLUGIN_PATH="$aqui/usr/plugins"
export QML2_IMPORT_PATH="$aqui/usr/qml"
exec "$aqui/usr/bin/rona-nativa" "$@"
EOF
chmod 0755 "$APPDIR/AppRun"

cp "$RAIZ/packaging/linux/rona.desktop" "$APPDIR/rona.desktop"
cp "$RAIZ/packaging/linux/rona.desktop" "$APPDIR/usr/share/applications/rona.desktop"
cp "$RAIZ/packaging/icons/icon-256.png" "$APPDIR/rona.png"
cp "$RAIZ/packaging/icons/icon.svg" "$APPDIR/rona.svg"
for talla in 16 32 48 64 128 256 512; do
  mkdir -p "$APPDIR/usr/share/icons/hicolor/${talla}x${talla}/apps"
  install -m 0644 "$RAIZ/packaging/icons/icon-$talla.png" \
    "$APPDIR/usr/share/icons/hicolor/${talla}x${talla}/apps/rona.png"
done
mkdir -p "$APPDIR/usr/share/icons/hicolor/scalable/apps"
install -m 0644 "$RAIZ/packaging/icons/icon.svg" \
  "$APPDIR/usr/share/icons/hicolor/scalable/apps/rona.svg"

echo "==> Copiando plugins de Qt (sin temas GTK ni WebKit)"
copiar_plugin() {
  local sub="$1"; shift
  local destino="$APPDIR/usr/plugins/$sub"
  mkdir -p "$destino"
  for archivo in "$@"; do
    if [ -f "$QTP/$sub/$archivo" ]; then
      cp -L "$QTP/$sub/$archivo" "$destino/$archivo"
    fi
  done
}
# El Qt de Arch trae `libqwayland.so` y el oficial de Qt Group separa
# `libqwayland-egl.so` y `libqwayland-generic.so`; se copian las que existan.
copiar_plugin platforms libqwayland.so libqwayland-egl.so libqwayland-generic.so \
  libqxcb.so libqoffscreen.so libqminimal.so
copiar_plugin multimedia libffmpegmediaplugin.so
copiar_plugin imageformats libqgif.so libqico.so libqjpeg.so libqsvg.so
copiar_plugin iconengines libqsvgicon.so
copiar_plugin tls libqopensslbackend.so libqcertonlybackend.so
copiar_plugin platforminputcontexts libcomposeplatforminputcontextplugin.so
for sub in wayland-decoration-client wayland-graphics-integration-client \
           wayland-shell-integration xcbglintegrations; do
  mkdir -p "$APPDIR/usr/plugins/$sub"
  cp -L "$QTP/$sub"/*.so "$APPDIR/usr/plugins/$sub/" 2>/dev/null || true
done
# `platformthemes/libqgtk3.so` se omite a propósito: enlaza GTK 3 y la interfaz
# usa el estilo Basic propio de QML, no el tema del escritorio.

echo "==> Copiando módulos QML"
for modulo in QML QtMultimedia QtQml QtQuick; do
  if [ -d "$QML/$modulo" ]; then
    cp -a "$QML/$modulo" "$APPDIR/usr/qml/"
  fi
done

echo "==> Reuniendo bibliotecas compartidas necesarias"
# `ldd` necesita encontrar las bibliotecas de Qt y su FFmpeg aunque el Qt
# oficial no tenga RPATH global (viven en $QT_ROOT_DIR/lib, fuera de las rutas
# del sistema). Con Arch no estorba: sus rutas ya están en el ldconfig.
if [ -n "$QTLIB" ] && [ -d "$QTLIB" ]; then
  export LD_LIBRARY_PATH="$QTLIB${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
# Se quedan en el sistema las bibliotecas base del escritorio (glibc, C++,
# OpenGL, X11/xcb, Wayland, audio, glib/fontconfig...). Se empaquetan Qt,
# FFmpeg y el resto de dependencias de plugins y QML.
EXCLUIR='^(linux-vdso|ld-linux|libc\.so|libm\.so|libdl\.so|librt\.so|libpthread\.so|libresolv\.so|libutil\.so|libnsl\.so|libstdc\+\+\.so|libgcc_s\.so|libGL\.so|libGLX\.so|libEGL\.so|libOpenGL\.so|libGLdispatch\.so|libGLESv2\.so|libdrm\.so|libgbm\.so|libglapi\.so|libX11\.so|libX11-xcb\.so|libxcb.*\.so|libXau\.so|libXdmcp\.so|libwayland.*\.so|libvulkan\.so|libasound\.so|libpulse\.so|libpipewire.*\.so|libudev\.so|libsystemd\.so|libdbus-1\.so|libselinux\.so|libmount\.so|libblkid\.so|libexpat\.so|libz\.so|libzstd\.so|libbz2\.so|liblzma\.so|libffi\.so|libpcre2.*\.so|libglib-2\.0\.so|libgio-2\.0\.so|libgobject-2\.0\.so|libgmodule-2\.0\.so|libfontconfig\.so|libfreetype\.so|libharfbuzz\.so|libpng16\.so|libgraphite2\.so|libgtk-3\.so|libgtk-4\.so|libwebkit.*\.so)'

FALTAN=0
while IFS= read -r elf; do
  [ -n "$elf" ] || continue
  while IFS= read -r linea; do
    if [[ "$linea" == *"=> not found"* ]]; then
      echo "Dependencia sin resolver: $linea (para $elf)" >&2
      FALTAN=1
      continue
    fi
    [ "${linea#*=> }" != "$linea" ] || continue
    ruta="${linea#*=> }"
    ruta="${ruta%% (*}"
    [ -f "$ruta" ] || continue
    base="$(basename "$ruta")"
    if [[ "$base" =~ $EXCLUIR ]]; then continue; fi
    if [ ! -e "$APPDIR/usr/lib/$base" ]; then
      cp -L "$ruta" "$APPDIR/usr/lib/$base"
      chmod 0644 "$APPDIR/usr/lib/$base"
    fi
  done < <(ldd "$elf" 2>/dev/null || true)
done < <(find "$APPDIR/usr/bin/rona-nativa" "$APPDIR/usr/plugins" "$APPDIR/usr/qml" \
           -type f \( -name '*.so' -o -name '*.so.*' -o -name 'rona-nativa' \))

if [ "$FALTAN" -ne 0 ]; then
  echo "El AppDir tiene dependencias sin resolver; no se genera el AppImage." >&2
  exit 1
fi
# Las bibliotecas copiadas se encuentran entre sí por LD_LIBRARY_PATH de AppRun;
# se les da además `$ORIGIN` para que `ldd` y ejecuciones directas sean claras.
for so in "$APPDIR"/usr/lib/*.so*; do
  [ -f "$so" ] && [ ! -L "$so" ] && patchelf --set-rpath '$ORIGIN' "$so" 2>/dev/null || true
done
patchelf --set-rpath '$ORIGIN/../lib' "$APPDIR/usr/bin/rona-nativa"

echo "==> Comprobando que no se cuela WebKitGTK ni GTK"
if find "$APPDIR" \( -iname '*webkit*' -o -iname 'libgtk-3*' -o -iname 'libgtk-4*' -o -iname 'libqgtk3*' \) | grep -q .; then
  echo "El AppDir contiene bibliotecas WebKit/GTK prohibidas:" >&2
  find "$APPDIR" \( -iname '*webkit*' -o -iname 'libgtk-3*' -o -iname 'libgtk-4*' -o -iname 'libqgtk3*' \) >&2
  exit 1
fi

echo "==> Obteniendo appimagetool"
if [ -n "${APPIMAGETOOL:-}" ]; then
  AI="$APPIMAGETOOL"
else
  mkdir -p "$RAIZ/.tmp/herramientas"
  AI="$RAIZ/.tmp/herramientas/appimagetool.AppImage"
  if [ ! -f "$AI" ]; then
    curl -fL --retry 3 --max-time 180 -o "$AI" "$APPIMAGETOOL_URL"
  fi
  if [ "$(sha256sum "$AI" | cut -d' ' -f1)" != "$APPIMAGETOOL_SHA256" ]; then
    if [ "${RONA_PERMITIR_APPIMAGETOOL_DISTINTO:-0}" = "1" ]; then
      echo "Aviso: appimagetool no coincide con el SHA-256 probado; se usa igual." >&2
    else
      echo "appimagetool no coincide con el SHA-256 probado ($APPIMAGETOOL_SHA256)." >&2
      echo "Borra $AI, pasa APPIMAGETOOL=... o define RONA_PERMITIR_APPIMAGETOOL_DISTINTO=1." >&2
      exit 1
    fi
  fi
  chmod +x "$AI"
fi

echo "==> Generando AppImage"
mkdir -p "$SALIDA"
DESTINO="$SALIDA/rona-${VERSION}-x86_64.AppImage"
rm -f "$DESTINO"
ARCH=x86_64 VERSION="$VERSION" APPIMAGE_EXTRACT_AND_RUN=1 \
  "$AI" --no-appstream "$APPDIR" "$DESTINO" >/dev/null
chmod 0755 "$DESTINO"

echo "Listo: $DESTINO ($(du -h "$DESTINO" | cut -f1))"
echo "AppDir de trabajo: $APPDIR"
