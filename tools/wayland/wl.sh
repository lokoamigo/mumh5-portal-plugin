#!/bin/sh
# Runs "$@" inside a private headless KWin Wayland session with its own D-Bus.
set -u
sb=$(mktemp -d "${TMPDIR:-/tmp}/mumh5-wl.XXXXXX")
mkdir -m 700 "$sb/run"; mkdir "$sb/config" "$sb/cache" "$sb/data"
export XDG_RUNTIME_DIR="$sb/run" XDG_CONFIG_HOME="$sb/config" XDG_CACHE_HOME="$sb/cache" XDG_DATA_HOME="$sb/data"
export XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=KDE QT_FORCE_STDERR_LOGGING=1 QT_LOGGING_RULES="kwin_scripting.debug=true;js.debug=true"
unset DISPLAY WAYLAND_DISPLAY WAYLAND_SOCKET
bus="unix:path=$sb/run/bus"
dbus-daemon --session --address="$bus" --nofork --nopidfile </dev/null >/dev/null 2>&1 &
busd=$!
export DBUS_SESSION_BUS_ADDRESS="$bus"
# XWAYLAND=1 also starts Xwayland; KWin hands DISPLAY to the programs it starts, so one writes it down
if [ "${XWAYLAND:-}" = 1 ]; then
  printf '#!/bin/sh\necho "$DISPLAY" > "%s/display"\nexec sleep infinity\n' "$sb" > "$sb/hold.sh"; chmod +x "$sb/hold.sh"
  kwin_wayland --virtual --socket mumh5-test --width 1540 --height 940 --no-lockscreen --no-kactivities --no-global-shortcuts \
    --xwayland "$sb/hold.sh" </dev/null >"$sb/kwin.log" 2>&1 &
  kw=$!
  xw=1
else
  kwin_wayland --virtual --socket mumh5-test --width 1540 --height 940 --no-lockscreen --no-kactivities --no-global-shortcuts \
    </dev/null >"$sb/kwin.log" 2>&1 &
  kw=$!
  xw=""
fi
cleanup() {
  [ -n "${KWIN_LOG:-}" ] && cp "$sb/kwin.log" "$KWIN_LOG"
  # Everything started on this private bus, including services it activated
  for p in /proc/[0-9]*; do
    { tr "\0" "\n" < "$p/environ"; } 2>/dev/null | grep -qxF "DBUS_SESSION_BUS_ADDRESS=$bus" && kill "${p#/proc/}" 2>/dev/null
  done
  kill "$kw" "$busd" 2>/dev/null
  sleep 0.5
  for m in "$sb/run/doc" "$sb/run/gvfs"; do mountpoint -q "$m" && fusermount3 -u "$m"; done
  rm -rf "$sb"
}
trap cleanup EXIT
export WAYLAND_DISPLAY=mumh5-test MUMH5_WL_SANDBOX="$sb"
for i in $(seq 1 50); do [ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ] && break; sleep 0.1; done
if [ -n "$xw" ]; then
  for i in $(seq 1 100); do [ -s "$sb/display" ] && break; sleep 0.1; done
  export DISPLAY=$(cat "$sb/display")
fi
# KWIN_SCALE=1.5 sets a fractional output scale, as on many laptops
[ -n "${KWIN_SCALE:-}" ] && kscreen-doctor output.Virtual-0.scale.$KWIN_SCALE >/dev/null 2>&1 && sleep 0.5
"$@"
