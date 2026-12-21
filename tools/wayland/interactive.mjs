// Real pointer input against the Portal frame as a native Wayland client: caption drag, every edge
// and corner, double-click, the window buttons and a popup. Run inside wl.sh (build eiptr first, see
// the README). Needs a built mumh5 checkout: MUMH5_DIR, ../mumh5 by default. Exits 1 on a failure.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const root = path.resolve(process.env.MUMH5_DIR ?? path.join(here, '../../../mumh5'));
const pluginFile = path.resolve(here, '../../portal.mumh5-theme.css');
process.env.LANGUAGE = 'en_US';
const { _electron: electron } = await import(path.join(root, 'node_modules/playwright-core/index.mjs'));
const { IdentityStore } = await import(path.join(root, 'electron/identity-store.ts'));
const geom = (...set) => geomOf('mumh5', ...set);
const geomOf = (caption, ...set) => {
  const out = execFileSync(path.join(here, 'kgeom.sh'), set.map(String), { env: { ...process.env, KCAPTION: caption } }).toString().trim();
  const [x, y, w, h, max, active] = out.split(' ').map(Number);
  if (Number.isNaN(x)) throw new Error('no window: ' + out);
  return { x, y, w, h, max, active };
};
const input = lines => execFileSync(path.join(here, 'eiptr'), { input: lines.join('\n') + '\n' });
const drag = (x, y, dx, dy) => {
  const steps = [`move ${x} ${y}`, 'sleep 150', 'down', 'sleep 150'];
  for (let i = 1; i <= 10; i++) steps.push(`move ${x + dx * i / 10} ${y + dy * i / 10}`);
  steps.push('sleep 200', 'up', 'sleep 300');
  input(steps);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const profile = await mkdtemp(path.join(tmpdir(), 'mumh5-e2e-wl-'));
await new IdentityStore(profile).finishSetup();
const { ELECTRON_RUN_AS_NODE, VITE_DEV_SERVER_URL, ...env } = process.env;
const extra = process.env.EXTRA_ARGS ? process.env.EXTRA_ARGS.split(' ') : [];
const app = await electron.launch({
  executablePath: path.join(root, 'node_modules/electron/dist/electron'),
  args: [root, `--user-data-dir=${profile}`, '--ozone-platform=wayland', ...extra, '--disable-audio-output'],
  env
});
let failed = 0;
const report = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ': ' + JSON.stringify(detail) : ''}`);
};
// KWin starts a move or resize only after a small threshold, and a screen edge stops it
const about = (got, want) => Math.sign(got) === Math.sign(want) && Math.abs(got) >= Math.abs(want) / 2 && Math.abs(got) <= Math.abs(want) + 15;
try {
  const page = await app.firstWindow();
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
  await page.getByRole('button', { name: 'Configure', exact: true }).waitFor();
  geom(60, 40, 640, 480);
  await sleep(500);
  const systemFrame = geom();
  const [settings] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: 'Configure', exact: true }).click()]);
  await settings.getByRole('tab', { name: 'Appearance' }).click();
  await settings.getByLabel('Import theme plugin file').setInputFiles(pluginFile);
  await settings.getByRole('radio', { name: 'Portal dark', exact: true }).click();
  await page.locator('.window-caption').waitFor();
  await settings.getByRole('button', { name: 'Done', exact: true }).click();
  await sleep(800);
  const portalFrame = geom();
  // Wayland lets the compositor place the new frameless window
  console.log(`INFO frame switch: ${JSON.stringify({ systemFrame, portalFrame })}`);

  let g = geom(30, 20, 640, 480);
  await sleep(500);
  g = geom();
  const inner = await page.evaluate(() => [innerWidth, innerHeight]);
  report('surface matches frame (no hidden insets)', inner[0] === g.w && inner[1] === g.h, { inner, g });

  // Caption drag: an empty spot of the caption left of the buttons
  const cap = await page.locator('.window-caption').boundingBox();
  drag(g.x + cap.x + 200, g.y + cap.y + cap.height / 2, 100, 40);
  let n = geom();
  report('caption drag moves the window', about(n.x - g.x, 100) && about(n.y - g.y, 40), { before: g, after: n });
  g = n;

  const edges = [
    ['right edge', g => [g.x + g.w - 2, g.y + g.h / 2, 80, 0], (a, b) => about(b.w - a.w, 80) && b.x === a.x],
    ['bottom edge', g => [g.x + g.w / 2, g.y + g.h - 2, 0, 40], (a, b) => about(b.h - a.h, 40) && b.y === a.y],
    ['left edge', g => [g.x + 2, g.y + g.h / 2, -60, 0], (a, b) => about(b.w - a.w, 60) && about(a.x - b.x, 60)],
    ['top edge', g => [g.x + g.w / 2, g.y + 2, 0, -30], (a, b) => about(b.h - a.h, 30) && about(a.y - b.y, 30)],
    ['bottom-right corner', g => [g.x + g.w - 3, g.y + g.h - 3, -90, -40], (a, b) => about(a.w - b.w, 90) && about(a.h - b.h, 40)],
    ['top-left corner', g => [g.x + 3, g.y + 3, 40, 30], (a, b) => about(a.w - b.w, 40) && about(a.h - b.h, 30) && about(b.x - a.x, 40)],
    ['top-right corner', g => [g.x + g.w - 3, g.y + 3, 30, -20], (a, b) => about(b.w - a.w, 30) && about(b.h - a.h, 20)],
    ['bottom-left corner', g => [g.x + 3, g.y + g.h - 3, -30, 20], (a, b) => about(b.w - a.w, 30) && about(b.h - a.h, 20)]
  ];
  for (const [name, at, ok] of edges) {
    const a = geom();
    drag(...at(a));
    await sleep(300);
    const b = geom();
    report(`resize by ${name}`, ok(a, b), { before: a, after: b });
  }

  g = geom(30, 20, 640, 480);
  await sleep(400);
  g = geom();
  const capNow = await page.locator('.window-caption').boundingBox();
  input([`move ${g.x + capNow.x + 200} ${g.y + capNow.y + capNow.height / 2}`, 'sleep 150', 'dclick', 'sleep 600']);
  n = geom();
  report('double-click on caption maximizes', n.max === 1, n);
  if (n.max) {
    const c = await page.locator('.window-caption').boundingBox();
    input([`move ${n.x + c.x + 200} ${n.y + c.y + c.height / 2}`, 'sleep 150', 'dclick', 'sleep 600']);
    n = geom(); report('double-click again restores', n.max === 0, n);
  }
  if (n.max) geom(30, 20, 640, 480);
  await sleep(400);
  g = geom();

  const maxBtn = await page.locator('.window-caption .window-maximize').boundingBox();
  input([`move ${g.x + maxBtn.x + maxBtn.width / 2} ${g.y + maxBtn.y + maxBtn.height / 2}`, 'sleep 150', 'click', 'sleep 700']);
  n = geom();
  report('maximize button (real click)', n.max === 1, n);
  const maxState = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, frame: document.querySelector('.app-frame')?.getAttribute('data-window-frame') }));
  report('page follows maximized size', maxState.w === n.w && maxState.h === n.h, maxState);
  const rb = await page.locator('.window-caption .window-maximize').boundingBox();
  input([`move ${n.x + rb.x + rb.width / 2} ${n.y + rb.y + rb.height / 2}`, 'sleep 150', 'click', 'sleep 700']);
  n = geom();
  report('restore button (real click)', n.max === 0, n);

  const minBtn = await page.locator('.window-caption .window-minimize').boundingBox();
  input([`move ${n.x + minBtn.x + minBtn.width / 2} ${n.y + minBtn.y + minBtn.height / 2}`, 'sleep 150', 'click', 'sleep 700']);
  const minimized = await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().map(w => ({ min: w.isMinimized(), vis: w.isVisible() })));
  report('minimize button: Electron sees minimized', minimized.some(w => w.min), minimized);
  await page.evaluate(() => window.mumh5Native.showWindow());
  await sleep(700);
  const back = await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().map(w => ({ min: w.isMinimized(), vis: w.isVisible() })));
  report('showWindow brings it back', back.every(w => !w.min), back);
  // A popup in the Portal frame: its own caption drag and edge resize
  const [pop] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: 'Configure', exact: true }).click()]);
  const popCap = pop.locator('.popup-frame[data-window-frame="transparent"] .window-caption');
  await popCap.waitFor();
  await sleep(500);
  let p = geomOf("Settings", 80, 30, 640, 440);
  await sleep(500);
  p = geomOf('Settings');
  const pc = await popCap.boundingBox();
  drag(p.x + pc.x + 150, p.y + pc.y + pc.height / 2, 120, 50);
  let q = geomOf('Settings');
  report('popup caption drag moves it', q.x > p.x + 60 && q.y > p.y + 20, { p, q });
  drag(q.x + q.w - 2, q.y + q.h / 2, -100, 0);
  let r = geomOf('Settings');
  report('popup right edge resizes it', q.w - r.w > 60, { q, r });
  drag(r.x + 2, r.y + r.h - 2, -40, -40);
  const r2 = geomOf('Settings');
  report('popup bottom-left corner resizes it', r2.w > r.w && r2.h < r.h, { r, r2 });
  if (process.env.SHOT) {
    try { execFileSync('spectacle', ['-b', '-n', '-f', '-o', process.env.SHOT], { timeout: 15000 }); console.log('shot', process.env.SHOT); } catch (e) { console.log('no shot', e.message); }
  }
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true });
}
console.log(failed ? `${failed} FAILED` : 'WAYLAND INTERACTIVE PASSED');
process.exitCode = failed ? 1 : 0;
