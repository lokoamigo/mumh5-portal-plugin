// Portal in the built mumh5 desktop app: imported as a plugin, its frame, rim and media styling.
// Needs a built mumh5 checkout (npm run build there); MUMH5_DIR points at it, ../mumh5 by default.
// Requires a window manager on Linux. MUMH5_E2E_WAYLAND=1 runs it as a native Wayland client;
// tools/wayland/wl.sh gives it a headless KWin.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const mumh5 = path.resolve(process.env.MUMH5_DIR ?? path.join(import.meta.dirname, '../../mumh5'));
const pluginFile = path.resolve(import.meta.dirname, '../portal.mumh5-theme.css');
// The app follows LANGUAGE on Linux; the steps look for English text
process.env.LANGUAGE = 'en_US';
const { _electron: electron } = await import(path.join(mumh5, 'node_modules/playwright-core/index.mjs'));
const { IdentityStore } = await import(path.join(mumh5, 'electron/identity-store.ts'));

const wayland = process.platform === 'linux' && process.env.MUMH5_E2E_WAYLAND === '1';
const profile = await mkdtemp(path.join(tmpdir(), 'mumh5-e2e-portal-'));
await new IdentityStore(profile).finishSetup();
const { ELECTRON_RUN_AS_NODE, VITE_DEV_SERVER_URL, ...env } = process.env;
const app = await electron.launch({
  executablePath: path.join(mumh5, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron'),
  args: [mumh5, `--user-data-dir=${profile}`, ...(process.platform === 'linux' ? [`--ozone-platform=${wayland ? 'wayland' : 'x11'}`] : []), '--disable-audio-output'],
  // Exercise the standalone X11 watcher in the private Xwayland session, without KWin D-Bus in the app.
  env: !wayland && env.MUMH5_WL_SANDBOX
    ? { ...env, DBUS_SESSION_BUS_ADDRESS: `unix:path=${env.MUMH5_WL_SANDBOX}/no-bus` }
    : env
});
try {
  const page = await app.firstWindow();
  const appFrame = page.locator('.app-frame');
  const caption = page.locator('.window-caption');
  const configure = page.getByRole('button', { name: 'Configure', exact: true });
  const frame = () => app.evaluate(({ BaseWindow, WebContentsView }) => {
    const isMain = (view: unknown): view is Electron.WebContentsView =>
      view instanceof WebContentsView && view.webContents.getURL().startsWith('file:');
    const main = BaseWindow.getAllWindows().find(win => win.contentView.children.some(isMain))!;
    const view = main.contentView.children.find(isMain)!;
    return { id: main.id, contents: view.webContents.id, maximized: main.isMaximized(), fullscreen: main.isFullScreen(), size: main.getSize() };
  });
  const waitFor = async (check: () => Promise<boolean>) => {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail('The native window did not change state');
  };
  const rootVar = (name: string) => page.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  const openSettings = async () => {
    const [settings] = await Promise.all([app.waitForEvent('window'), configure.click()]);
    await settings.getByRole('tab', { name: 'Appearance' }).click();
    return settings;
  };

  await configure.waitFor();
  const native = await frame();
  let settings = await openSettings();
  await settings.getByLabel('Import theme plugin file').setInputFiles(pluginFile);
  await settings.getByRole('status').filter({ hasText: 'Portal installed' }).waitFor();
  const portalLight = settings.getByRole('radio', { name: 'Portal', exact: true });
  const portalDark = settings.getByRole('radio', { name: 'Portal dark', exact: true });

  // Colors and the preview
  await portalLight.click();
  await caption.waitFor();
  assert.equal(await rootVar('--accent'), '#075fb4');
  assert.equal(await appFrame.getAttribute('data-window-frame'), 'transparent');
  const portal = await frame();
  assert.notEqual(portal.id, native.id, 'the frameless window replaces the framed one');
  assert.equal(portal.contents, native.contents, 'the app session moves along');
  await portalDark.click();
  assert.equal(await rootVar('--accent'), '#ff8a1f');
  assert.equal((await frame()).id, portal.id, 'both variants share the frame');
  assert.match(await appFrame.evaluate(el => getComputedStyle(el).backgroundImage), /conic-gradient/);
  assert.equal(await portalDark.locator('.mini .m-chat i.short').evaluate(el => getComputedStyle(el).borderRadius), '50%');
  console.log('ok: Portal colors, frame and preview');

  // Media open in small portals, still without motion
  const mediaStyle = () => appFrame.evaluate(el => {
    const media = document.createElement('span');
    media.className = 'html';
    const picture = document.createElement('img');
    media.append(picture);
    el.append(media);
    const { borderRadius, animationName } = getComputedStyle(picture);
    media.remove();
    return { borderRadius, animationName };
  });
  assert.match((await mediaStyle()).animationName, /portal_open/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(await mediaStyle(), { borderRadius: '50%', animationName: 'none' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('ok: media portals, reduced motion respected');

  // The channel's media player: a wide portal for the picture, and none opens in the empty place under an add-on's
  // player
  const player = () => appFrame.evaluate(el => {
    const section = document.createElement('section');
    section.className = 'channel-player';
    section.innerHTML = '<div class="media-stage"><div class="pic"><video></video></div></div><div class="media-stage"><div class="pic"></div></div>';
    const addon = document.createElement('section');
    addon.className = 'addon';
    addon.style.cssText = 'position: fixed; width: 300px; height: 200px';
    el.append(section);
    el.parentElement!.append(addon);
    const [film, place] = [...section.querySelectorAll('.pic')].map(pic => getComputedStyle(pic));
    const over = getComputedStyle(addon);
    const found = { film: [film!.borderRadius, film!.animationName], place: place!.animationName, same: place!.borderRadius === over.borderRadius, rim: over.borderTopWidth, room: [addon.clientWidth, addon.clientHeight], stage: getComputedStyle(section.querySelectorAll('.media-stage')[1]!).paddingBlock };
    section.remove();
    addon.remove();
    return found;
  });
  assert.deepEqual(await player(), { film: ['18% / 50%', 'portal_open, portal_orbit, portal_circulate'], place: 'portal_orbit, portal_circulate', same: true, rim: '3px', room: [300, 200], stage: '0px' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual((await player()).film, ['18% / 50%', 'none']);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('ok: the media player of a channel');
  await settings.getByRole('button', { name: 'Done', exact: true }).click();

  // Popups get the frame and their own controls
  settings = await openSettings();
  const popupCaption = settings.locator('.popup-frame[data-window-frame="transparent"] .window-caption');
  await popupCaption.waitFor();
  assert.equal(await popupCaption.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  await Promise.all([settings.waitForEvent('close'), popupCaption.getByRole('button', { name: 'Close window' }).click()]);
  console.log('ok: popup in the Portal frame');

  // The rim is the window's edge: only it and the inside are painted
  assert.deepEqual(await appFrame.evaluate(el => {
    const rim = el.getBoundingClientRect();
    return [rim.left, rim.top, innerWidth - rim.right, innerHeight - rim.bottom];
  }), [0, 0, 0, 0], 'the visible rim meets the native resize edges');
  const png = await app.evaluate(async ({ BaseWindow, WebContentsView }) => {
    const view = BaseWindow.getAllWindows().flatMap(win => win.contentView.children)
      .find(view => view instanceof WebContentsView && view.webContents.getURL().startsWith('file:')) as Electron.WebContentsView;
    return (await view.webContents.capturePage()).toPNG().toString('base64');
  });
  const alpha = await page.evaluate(async data => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const opacity = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    const right = image.width - 1, bottom = image.height - 1;
    return [opacity(0, 0), opacity(right, 0), opacity(0, bottom), opacity(right, bottom), opacity(right / 2, bottom / 2)];
  }, png);
  assert.deepEqual(alpha, [0, 0, 0, 0, 255], 'only the portal and its rim are painted');
  assert.equal(await caption.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await appFrame.evaluate(el => getComputedStyle(el).boxShadow), 'none', 'no glow cut off square in the corners');

  const contentsInsideRim = () => appFrame.evaluate(el => {
    const outer = el.getBoundingClientRect();
    const inner = el.querySelector('.app')!.getBoundingClientRect();
    const style = getComputedStyle(el);
    const border = parseFloat(style.borderTopWidth);
    const [rx, ry = rx] = style.borderTopLeftRadius.split(' ').map(parseFloat);
    const x = Math.min(inner.left - outer.left, outer.right - inner.right);
    const y = Math.min(inner.top - outer.top, outer.bottom - inner.bottom);
    if (x < border || y < border) return false;
    // The least inset corner against the inner ellipse of the rim
    return (Math.max(0, rx - x) / (rx - border)) ** 2 + (Math.max(0, ry - y) / (ry - border)) ** 2 <= 1;
  });
  assert.equal(await contentsInsideRim(), true, 'the content corners clear the rim');
  if (process.platform === 'linux') {
    const { id, size } = await frame();
    const resize = async (width: number, height: number) => {
      await app.evaluate(({ BaseWindow }, { id, width, height }) => BaseWindow.fromId(id)!.setSize(width, height), { id, width, height });
      await page.waitForFunction(([width, height]) => innerWidth === width && innerHeight === height, [width, height]);
      assert.equal(await contentsInsideRim(), true, 'the content clears the rim after resizing');
      return appFrame.evaluate(el => getComputedStyle(el).borderTopLeftRadius.split(' ').map(parseFloat));
    };
    const compact = await resize(420, 520);
    const belowWidth = await resize(599, 760);
    const aboveWidth = await resize(601, 760);
    const belowHeight = await resize(650, 559);
    const aboveHeight = await resize(650, 561);
    assert.ok(compact.every((radius, axis) => radius < belowWidth[axis] && radius < belowHeight[axis]));
    for (const [below, above] of [[belowWidth, aboveWidth], [belowHeight, aboveHeight]]) {
      assert.ok(below.every((radius, axis) => above[axis] > radius && above[axis] - radius < 1),
        'both radii grow continuously across the compact layout breakpoint');
    }
    await app.evaluate(({ BaseWindow }, { id, size }) => BaseWindow.fromId(id)!.setSize(size[0], size[1]), { id, size });
    await page.waitForFunction(width => window.innerWidth >= width, size[0]);
  }
  console.log('ok: rim at the window edge, content inside the curve');

  const sweep = () => appFrame.evaluate(el => {
    const frame = el as HTMLElement;
    const savedState = frame.dataset.windowState!;
    const radius = () => parseFloat(getComputedStyle(frame).borderTopLeftRadius);
    const inset = () => frame.getBoundingClientRect().right - frame.querySelector('.window-close')!.getBoundingClientRect().right;
    const move = (state: string) => {
      const start = radius();
      const startInset = inset();
      frame.dataset.windowState = state;
      radius();
      const transition = frame.parentElement!.getAnimations().find(animation =>
        'transitionProperty' in animation && animation.transitionProperty === '--portal_roundness');
      let middle = null, middleInset = null;
      if (transition) {
        transition.pause();
        transition.currentTime = Number(transition.effect!.getTiming().duration) / 2;
        middle = radius();
        middleInset = inset();
        transition.finish();
      }
      return { start, middle, end: radius(), startInset, middleInset, endInset: inset() };
    };
    try {
      return [move('snapped'), move('normal')];
    } finally {
      frame.dataset.windowState = savedState;
    }
  });
  const [dock, undock] = await sweep();
  assert.ok(dock.middle !== null && dock.start > dock.middle && dock.middle > dock.end);
  assert.ok(undock.middle !== null && undock.start < undock.middle && undock.middle < undock.end);
  assert.equal(dock.end, 0);
  assert.equal(undock.end, dock.start);
  assert.ok(dock.middleInset !== null && dock.startInset > dock.middleInset && dock.middleInset > dock.endInset);
  assert.ok(undock.middleInset !== null && undock.startInset < undock.middleInset && undock.middleInset < undock.endInset);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const staticSnap = await appFrame.evaluate(async el => {
    const frame = el as HTMLElement;
    const savedState = frame.dataset.windowState!;
    const radius = () => parseFloat(getComputedStyle(frame).borderTopLeftRadius);
    const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      await paint();
      frame.dataset.windowState = 'snapped';
      await paint();
      const square = radius();
      const animated = frame.parentElement!.getAnimations().some(animation =>
        'transitionProperty' in animation && animation.transitionProperty === '--portal_roundness');
      frame.dataset.windowState = 'normal';
      await paint();
      return { square, animated, rounded: radius() };
    } finally {
      frame.dataset.windowState = savedState;
    }
  });
  assert.deepEqual(staticSnap, { square: 0, animated: false, rounded: dock.start });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('ok: eased corners in both directions, reduced motion respected');

  // Maximized and fullscreen, the rim runs straight into the screen corners
  const corner = () => appFrame.evaluate(el => [el.dataset.windowState, getComputedStyle(el).borderTopLeftRadius,
    el.getBoundingClientRect().left, innerWidth - el.getBoundingClientRect().right]);
  const state = (s: string) => page.waitForFunction(s => {
    const frame = document.querySelector<HTMLElement>('.app-frame');
    return frame?.dataset.windowState === s && !frame.parentElement!.getAnimations().some(animation =>
      'transitionProperty' in animation && animation.transitionProperty === '--portal_roundness');
  }, s);
  await caption.getByRole('button', { name: 'Maximize window' }).click();
  await state('maximized');
  assert.deepEqual(await corner(), ['maximized', '0px', 0, 0], 'maximized, the rim meets the screen corners');
  await caption.getByRole('button', { name: 'Restore window size' }).click();
  await state('normal');
  assert.notEqual((await corner())[1], '0px', 'rounded again in a normal window');
  await page.evaluate(() => document.querySelector('.app-frame')!.requestFullscreen());
  await waitFor(async () => (await frame()).fullscreen);
  await state('fullscreen');
  assert.equal((await corner())[1], '0px', 'fullscreen, the rim meets the screen corners');
  await page.evaluate(() => document.exitFullscreen());
  await waitFor(async () => !(await frame()).fullscreen);
  console.log('ok: square corners when maximized or fullscreen');

  if (process.env.MUMH5_WL_SANDBOX) {
    await state('normal');
    const setGeometry = async (title: string, x: number, y: number, width: number, height: number) => {
      const script = path.resolve(import.meta.dirname, '../tools/wayland/kgeom.sh');
      const run = promisify(execFile);
      const options = { env: { ...process.env, KCAPTION: title } };
      const bounds = [x, y, width, height].map(String);
      await run(script, bounds, options);
      const { stdout } = await run(script, [], options);
      assert.deepEqual(stdout.trim().split(' ').slice(0, 4), bounds);
    };
    const buttonOffsets = () => appFrame.evaluate(el => {
      const frame = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('.window-caption button'), button => {
        const bounds = button.getBoundingClientRect();
        return [frame.right - bounds.right, bounds.top - frame.top];
      });
    });
    const neighbour = 'Portal snap test';
    const neighbourId = await app.evaluate(async ({ BrowserWindow }, { title, frame }) => {
      const window = new BrowserWindow({ title, frame });
      await window.loadURL('about:blank');
      return window.id;
    }, { title: neighbour, frame: !wayland });
    try {
      await setGeometry('mumh5', 80, 80, 560, 600);
      await setGeometry(neighbour, 656, 120, 440, 520);
      await state('normal');
      assert.notEqual((await corner())[1], '0px', 'a gap leaves the corners rounded');
      const roundedOffsets = await buttonOffsets();
      assert.equal(roundedOffsets.length, 3);
      await setGeometry(neighbour, 640, 120, 440, 520);
      await state('snapped');
      assert.deepEqual(await appFrame.evaluate(el => {
        const { borderTopLeftRadius, borderTopRightRadius, borderBottomRightRadius, borderBottomLeftRadius } = getComputedStyle(el);
        return [borderTopLeftRadius, borderTopRightRadius, borderBottomRightRadius, borderBottomLeftRadius];
      }), ['0px', '0px', '0px', '0px'], 'all four corners are square when windows share an edge');
      const squareOffsets = await buttonOffsets();
      const shift = roundedOffsets[0][0] - squareOffsets[0][0];
      assert.ok(shift > 0, 'docking moves the caption buttons toward the outer edge');
      for (const [i, [x, y]] of squareOffsets.entries()) {
        assert.ok(Math.abs(roundedOffsets[i][0] - x - shift) < 0.1);
        assert.equal(y, roundedOffsets[i][1]);
      }
      await setGeometry(neighbour, 656, 120, 440, 520);
      await state('normal');
      assert.notEqual((await corner())[1], '0px', 'moving the neighbour away restores the curves');
      assert.deepEqual(await buttonOffsets(), roundedOffsets, 'undocking preserves the caption button positions');
    } finally {
      await app.evaluate(({ BaseWindow }, id) => BaseWindow.fromId(id)?.destroy(), neighbourId);
    }
    console.log(`ok: square corners while touching another window on ${wayland ? 'KWin Wayland' : 'X11'}`);
  }

  // Removing the plugin brings the system frame back
  settings = await openSettings();
  await settings.getByRole('button', { name: 'Delete Portal plugin', exact: true }).click();
  await settings.getByRole('dialog', { name: 'Delete Portal?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await caption.waitFor({ state: 'detached' });
  assert.equal(await appFrame.getAttribute('data-window-frame'), 'system');
  console.log('PORTAL E2E PASSED');
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true });
}
