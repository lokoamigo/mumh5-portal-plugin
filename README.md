# Portal for mumh5

Two color schemes, **Portal** (light) and **Portal dark**, in one theme plugin for
[mumh5](https://github.com/licentiapoetica/mumh5). The whole app sits inside a glowing portal rim,
pictures and videos open in small portals, and the panels, tabs and bars follow its curves.

In the desktop app the plugin replaces the system window frame: the rim is the window's edge, the
corners outside it are clear, and the window buttons sit inside the rim. The rim has square corners
when maximized, fullscreen or snapped. On X11 and KDE Plasma 6 Wayland it squares off next to a
touching window and rounds again when floating freely. KWin tiles also get square corners. App windows opened while Portal is active (Settings,
theme creator, roles, stream) get the same frame. In the browser the colors and effects apply, the
window keeps the browser's frame.

## Install

1. Run `npm run build` (no dependencies). It checks `portal.mumh5-theme.css` by the importer's rules
   (manifest, size, allowed CSS functions and at-rules, name prefixes) and writes the file to import
   to `dist/portal.mumh5-theme.css`. The CSS is not changed, so the file in the project root imports
   the same way.
2. In mumh5 open **Settings → Appearance → Color scheme → Theme plugins → Import plugin** and choose
   the file.
3. Pick **Portal** or **Portal dark** in the color scheme list.

Importing a newer file replaces the plugin; your selection and any colors you changed in the theme
creator stay. Delete it in the same place.

Needs a mumh5 build with the theme plugin API: `desktopFrame`, `transparentBackground`, and
`data-window-frame` and `data-window-state` on `.app-frame`. It is in `main` since
[pull request #178](https://github.com/licentiapoetica/mumh5/pull/178); the format is described in
[`docs/theme-plugins.md`](https://github.com/licentiapoetica/mumh5/blob/main/docs/theme-plugins.md).

The rules for the media player of a channel (`.channel-player`, `section.addon`) need a mumh5 build that has
it ([pull request #196](https://github.com/licentiapoetica/mumh5/pull/196)); without it they do nothing.

## Tests

The tests run against a checkout of [mumh5](https://github.com/licentiapoetica/mumh5) with the theme
plugin API, `../mumh5` by default or `MUMH5_DIR`. Build it there first
(`npm ci && npm run build`); this project has no dependencies of its own.

```bash
npm run build             # check by the importer's rules, then dist/portal.mumh5-theme.css
npm test                  # contrast of both variants, by mumh5's rules
npm run test:e2e          # in the built desktop app: frame, rim, popups, media, square corners when maximized
```

On Linux the E2E needs a window manager. `tools/wayland/wl.sh` starts a private headless KWin
(`kwin_wayland --virtual`, its own runtime dir and D-Bus, nothing shows on screen):

```bash
npm run test:e2e:wayland                                 # as a native Wayland client
XWAYLAND=1 tools/wayland/wl.sh node test/portal.e2e.ts   # as an X11 client through Xwayland
npm run test:wayland:input                               # real pointer input: drag, every edge and corner, buttons
KWIN_SCALE=1.5 npm run test:wayland:input                # the same at a fractional scale
```

`test:wayland:input` compiles `tools/wayland/eiptr.c`, which sends pointer input through KWin's EIS
remote desktop interface (needs libei and libsystemd headers). `kgeom.sh` reads and sets window
geometry through KWin scripting.

On Wayland the compositor places windows: switching between a framed scheme and Portal opens the
main window again, with the same size and state, where KWin puts it.

## History

See [HISTORY.md](HISTORY.md).
