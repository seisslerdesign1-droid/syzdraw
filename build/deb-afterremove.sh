#!/bin/sh
# SyZDraw: entfernt Startbefehl und Desktop-Symbole wieder
[ -e /opt/SyZDraw/syzdraw ] || rm -f /usr/bin/syzdraw
for H in ${SYZ_HOMES:-/home/* /etc/skel}; do
  [ -d "$H" ] || continue
  for D in "$H/Desktop" "$H/Schreibtisch"; do rm -f "$D"/[sS]y[zZ][dD]raw*.desktop 2>/dev/null; done
  if [ -f "$H/.config/user-dirs.dirs" ]; then
    X=$(grep '^XDG_DESKTOP_DIR=' "$H/.config/user-dirs.dirs" | head -n 1 | sed 's/^XDG_DESKTOP_DIR=//; s/"//g' | sed "s|\$HOME|$H|")
    [ -n "$X" ] && rm -f "$X"/[sS]y[zZ][dD]raw*.desktop 2>/dev/null
  fi
done
exit 0
