# History

Portal started inside mumh5 as two built-in color schemes and became this plugin. The commits of
`portal.mumh5-theme.css` in this repository are replayed from mumh5 with their original authors, dates
and messages. The earlier work, from before Portal was a plugin file (in `src/themes.css` and the app
code), was on the mumh5 branch `portal-borders`, which is gone from GitHub. The whole branch is kept
in [history/portal-borders.bundle](history/portal-borders.bundle), merge included. It needs mumh5's
`e6f136d` (on `main`); in a mumh5 clone:

```bash
git fetch /path/to/mumh5-portal-plugin/history/portal-borders.bundle portal-borders:portal-borders
```

- `b6a73c9` fix(theme): make the Portal frame Wayland ready (2026-12-21)
- `e1a5c85` feat(theme): extend the Portal frame to app popups (2026-12-21)
- `516be57` feat(theme): integrate Electron window controls into the Portal frame (2026-12-20)
- `3b91978` Merge remote Portal history (2026-12-20)
- `0ee649a` feat(theme): package Portal as an importable plugin (2026-12-20)
- `4e847d6` feat(theme): frame the entire app in a portal (2026-12-18)
- `b710d06` Checkpoint: rebased Portal themes (2026-12-18)
- `7c13727` feat(theme): animate the Portal media frames (2026-12-01)
- `2c17d30` feat(theme): Portal and Portal dark schemes with media in portals (2026-12-01)
- `14c4f90` feat(theme): animate the Portal media frames (2026-12-01)
- `fd51e6f` feat(theme): Portal and Portal dark schemes with media in portals (2026-12-01)

The window frame, its caption and the plugin format stayed in mumh5 as the theme plugin API.
