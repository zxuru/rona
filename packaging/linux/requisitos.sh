#!/bin/sh
# Las bibliotecas del sistema que el AppImage **no** trae y que la ventana
# necesita. Se comprueban antes de arrancar para que un fallo se lea como lo que
# es —«falta esto, instálalo así»— y no como un pánico de Rust que habla de
# `libappindicator-sys` y no dice qué hacer.
#
# El AppImage sólo lleva los dos ejecutables: GTK, WebKit y las bibliotecas del
# icono de la bandeja son del sistema. Las de GTK y WebKit las ve `ldd`; las del
# icono **no**, porque `libappindicator-sys` las carga con `dlopen` en tiempo de
# ejecución, así que aquí se buscan por su nombre.
#
# Uso: requisitos.sh /ruta/al/rona-desktop
#
# Variables pensadas para las pruebas; el AppImage no las define:
#   RONA_LDD          comando `ldd` (por defecto, `ldd`)
#   RONA_LDCONFIG     comando `ldconfig` (por defecto, `ldconfig`)
#   RONA_OS_RELEASE   archivo de distribución (por defecto, `/etc/os-release`)
#   RONA_DIALOGO      comando que enseña el aviso, con el texto por stdin
#   RONA_SIN_DIALOGO  1 para no abrir ninguna ventana y sólo escribir en stderr

set -u

host=${1:-}
faltantes=
falta_appindicator=0
falta_dbusmenu=0
falta_webkit=0
falta_gtk=0
falta_soup=0
os_release=${RONA_OS_RELEASE:-/etc/os-release}

# Un dato de `/etc/os-release` sin cargarlo con `.`: es un archivo del sistema,
# pero leerlo en vez de ejecutarlo no cuesta nada y evita depender de su sintaxis.
campo() {
  [ -r "$os_release" ] || return 1
  sed -n "s/^$1=//p" "$os_release" | head -n 1 | tr -d '"'
}

# `true` si el enlazador dinámico encontraría `nombre`.
#
# Primero `ldconfig`, que es la respuesta buena: incluye lo que hay en
# `/etc/ld.so.conf` y en los directorios de la arquitectura. Los directorios
# habituales quedan de respaldo para sistemas sin `ldconfig` (musl) o con la
# caché sin actualizar.
presente() {
  nombre=$1
  comando_ldconfig=${RONA_LDCONFIG:-ldconfig}

  if command -v "$comando_ldconfig" >/dev/null 2>&1; then
    if "$comando_ldconfig" -p 2>/dev/null |
      awk -v n="$nombre" '$1 == n { visto = 1 } END { exit !visto }'; then
      return 0
    fi
  fi

  viejas_ifs=$IFS
  IFS=:
  for dir in ${LD_LIBRARY_PATH:-} /usr/lib /usr/lib64 /lib /lib64 \
    /usr/lib/x86_64-linux-gnu /usr/lib/aarch64-linux-gnu \
    /usr/lib/arm-linux-gnueabihf ${APPDIR:-/ninguno}/usr/lib; do
    if [ -n "$dir" ] && [ -e "$dir/$nombre" ]; then
      IFS=$viejas_ifs
      return 0
    fi
  done
  IFS=$viejas_ifs

  return 1
}

# Las que ve `ldd`. `LC_ALL=C` porque «not found» se traduce y la comparación no.
if [ -n "$host" ] && [ -e "$host" ] &&
  command -v "${RONA_LDD:-ldd}" >/dev/null 2>&1; then
  otros=$(LC_ALL=C "${RONA_LDD:-ldd}" "$host" 2>/dev/null |
    awk '/=> not found/ { print $1 }')

  for lib in $otros; do
    faltantes="$faltantes  - $lib
"

    case "$lib" in
    libwebkit2gtk* | libjavascriptcoregtk*) falta_webkit=1 ;;
    libgtk-3.so*) falta_gtk=1 ;;
    libsoup-3.0.so*) falta_soup=1 ;;
    esac
  done
fi

# Las del icono de la bandeja, que `ldd` no puede ver porque se cargan con
# `dlopen`. Con una de las dos variantes basta: la biblioteca prueba las dos.
if ! presente libayatana-appindicator3.so.1 &&
  ! presente libappindicator3.so.1; then
  faltantes="$faltantes  - libayatana-appindicator3.so.1 (o libappindicator3.so.1)
"
  falta_appindicator=1
fi

if ! presente libdbusmenu-gtk3.so.4; then
  faltantes="$faltantes  - libdbusmenu-gtk3.so.4
"
  falta_dbusmenu=1
fi

[ -n "$faltantes" ] || exit 0

# Los paquetes se nombran por familia de distribución. La orden se enseña tal
# cual para que se pueda copiar; en una familia desconocida se dice qué buscar.
paquetes=
agregar() { paquetes="$paquetes $1"; }

familia=" $(campo ID) $(campo ID_LIKE) "
comando=

case "$familia" in
*arch*)
  [ "$falta_appindicator" = 1 ] && agregar libayatana-appindicator
  [ "$falta_dbusmenu" = 1 ] && agregar libdbusmenu-gtk3
  [ "$falta_webkit" = 1 ] && agregar webkit2gtk-4.1
  [ "$falta_gtk" = 1 ] && agregar gtk3
  [ "$falta_soup" = 1 ] && agregar libsoup3
  [ -n "$paquetes" ] && comando="sudo pacman -S --needed$paquetes"
  ;;
*debian* | *ubuntu*)
  [ "$falta_appindicator" = 1 ] && agregar libayatana-appindicator3-1
  [ "$falta_dbusmenu" = 1 ] && agregar libdbusmenu-gtk3-4
  [ "$falta_webkit" = 1 ] && agregar libwebkit2gtk-4.1-0
  [ "$falta_gtk" = 1 ] && agregar libgtk-3-0
  [ "$falta_soup" = 1 ] && agregar libsoup-3.0-0
  [ -n "$paquetes" ] && comando="sudo apt install$paquetes"
  ;;
*fedora* | *rhel*)
  [ "$falta_appindicator" = 1 ] && agregar libayatana-appindicator-gtk3
  [ "$falta_dbusmenu" = 1 ] && agregar libdbusmenu-gtk3
  [ "$falta_webkit" = 1 ] && agregar webkit2gtk4.1
  [ "$falta_gtk" = 1 ] && agregar gtk3
  [ "$falta_soup" = 1 ] && agregar libsoup3
  [ -n "$paquetes" ] && comando="sudo dnf install$paquetes"
  ;;
esac

mensaje="RoNa no puede arrancar todavía: al AppImage le faltan bibliotecas del sistema.

Faltan:
$faltantes"

if [ -n "$comando" ]; then
  mensaje="$mensaje
Instálalas con:
  $comando

Después, vuelve a abrir el AppImage."
else
  mensaje="$mensaje
Instálalas con el gestor de paquetes de tu distribución y vuelve a abrir el AppImage."
fi

# En una terminal, stderr; en un doble clic, un diálogo. `zenity` y `kdialog`
# son los de GNOME y KDE; `xmessage` cubre el resto de X11. Sin ninguno de los
# tres, el aviso queda en el registro de la sesión.
printf '%s\n' "$mensaje" >&2

if [ "${RONA_SIN_DIALOGO:-0}" != 1 ]; then
  if [ -n "${RONA_DIALOGO:-}" ]; then
    printf '%s\n' "$mensaje" | "$RONA_DIALOGO"
  elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    if command -v zenity >/dev/null 2>&1; then
      printf '%s\n' "$mensaje" |
        zenity --text-info --title="RoNa" --width=720 --height=420 2>/dev/null
    elif command -v kdialog >/dev/null 2>&1; then
      printf '%s\n' "$mensaje" | kdialog --title "RoNa" --textbox - 720 420 2>/dev/null
    elif command -v xmessage >/dev/null 2>&1; then
      xmessage -center "$mensaje" 2>/dev/null
    elif command -v notify-send >/dev/null 2>&1; then
      notify-send "RoNa" "$mensaje" 2>/dev/null
    fi
  fi
fi

exit 1
