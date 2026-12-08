#!/bin/sh
# SyZDraw: Startbefehl, Sandbox-Rechte und Desktop-Symbol nach der Installation
if [ -x /opt/SyZDraw/syzdraw ]; then ln -sf /opt/SyZDraw/syzdraw /usr/bin/syzdraw 2>/dev/null; fi
if [ -f /opt/SyZDraw/chrome-sandbox ]; then chmod 4755 /opt/SyZDraw/chrome-sandbox 2>/dev/null; fi
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications 2>/dev/null
SRC=$(ls /usr/share/applications/[sS]y[zZ][dD]raw*.desktop 2>/dev/null | head -n 1)
[ -n "$SRC" ] || exit 0
NAME=$(basename "$SRC")
for H in ${SYZ_HOMES:-/home/* /etc/skel}; do
  [ -d "$H" ] || continue
  OWNER=$(stat -c %U "$H" 2>/dev/null)
  [ "$H" = /etc/skel ] || { [ -n "$OWNER" ] && [ "$OWNER" != root ]; } || continue
  D="$H/Desktop"
  if [ -f "$H/.config/user-dirs.dirs" ]; then
    X=$(grep '^XDG_DESKTOP_DIR=' "$H/.config/user-dirs.dirs" | head -n 1 | sed 's/^XDG_DESKTOP_DIR=//; s/"//g' | sed "s|\$HOME|$H|")
    [ -n "$X" ] && D="$X"
  fi
  mkdir -p "$D" 2>/dev/null || continue
  cp -f "$SRC" "$D/$NAME" 2>/dev/null || continue
  chmod 755 "$D/$NAME"
  if [ "$H" != /etc/skel ]; then
    chown "$OWNER:$(stat -c %G "$H")" "$D" "$D/$NAME" 2>/dev/null
    # Gnome/Cinnamon: Starter als vertrauenswürdig markieren (KDE braucht das nicht)
    if command -v gio >/dev/null 2>&1; then su -s /bin/sh -c "gio set '$D/$NAME' metadata::trusted true" "$OWNER" >/dev/null 2>&1 || true; fi
  fi
done
exit 0
