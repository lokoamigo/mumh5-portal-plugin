#!/bin/sh
# Prints the frame geometry of the app's main window as "x y w h maximized"; with "x y w h" sets it first.
set -eu
f=$(mktemp "$MUMH5_WL_SANDBOX/geom.XXXXXX.js")
tag="GEOM$$"
set_geom=""
[ $# -eq 4 ] && set_geom="w.setMaximize(false, false); w.frameGeometry = { x: $1, y: $2, width: $3, height: $4 };"
cat >"$f" <<JS
const ws = workspace.windowList().filter(w => w.normalWindow && w.caption === '${KCAPTION:-mumh5}');
const w = ws[ws.length - 1];
if (w) { $set_geom const g = w.frameGeometry; print('$tag', Math.round(g.x), Math.round(g.y), Math.round(g.width), Math.round(g.height), w.maximizeMode === 3 ? 1 : 0, workspace.activeWindow === w ? 1 : 0); }
else print('$tag none', workspace.windowList().map(w => w.caption + '|' + w.resourceClass).join(','));
JS
id=$(gdbus call --session -d org.kde.KWin -o /Scripting -m org.kde.kwin.Scripting.loadScript "$f" "$tag" | tr -dc 0-9)
gdbus call --session -d org.kde.KWin -o "/Scripting/Script$id" -m org.kde.kwin.Script.run >/dev/null
sleep 0.3
gdbus call --session -d org.kde.KWin -o /Scripting -m org.kde.kwin.Scripting.unloadScript "$tag" >/dev/null
grep -a "$tag" "$MUMH5_WL_SANDBOX/kwin.log" | tail -1 | sed "s/.*$tag //"
