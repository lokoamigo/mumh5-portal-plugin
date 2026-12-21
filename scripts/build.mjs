// Checks portal.mumh5-theme.css by the rules mumh5's importer applies (src/lib/theme-plugin.ts,
// format version 1) and writes the file to import to dist/. Nothing in the CSS is changed.
// The importer also needs the browser to parse every rule; test:e2e covers that.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const name = 'portal.mumh5-theme.css';
const source = readFileSync(path.join(root, name), 'utf8');
const problems = [];
const check = (ok, problem) => { if (!ok) problems.push(problem); };

const MAX = 128 * 1024;
const slug = /^[a-z][a-z0-9-]{0,39}$/;
const functions = new Set([
  'is', 'where', 'not', 'has', 'nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type',
  'var', 'calc', 'min', 'max', 'clamp', 'rgb', 'rgba', 'hsl', 'hsla', 'oklch', 'oklab', 'color', 'color-mix', 'light-dark',
  'linear-gradient', 'radial-gradient', 'conic-gradient', 'repeating-linear-gradient', 'repeating-radial-gradient', 'repeating-conic-gradient',
  'translate', 'translatex', 'translatey', 'rotate', 'scale', 'scalex', 'scaley', 'skew',
  'blur', 'brightness', 'contrast', 'grayscale', 'hue-rotate', 'invert', 'opacity', 'saturate', 'sepia', 'drop-shadow',
  'inset', 'circle', 'ellipse', 'polygon', 'cubic-bezier', 'steps', 'repeat', 'minmax', 'fit-content'
]);
const atRules = new Set(['media', 'supports', 'keyframes', 'property']);

const size = Buffer.byteLength(source);
check(size <= MAX, `${size} bytes, at most ${MAX}`);
const header = /^\s*\/\* mumh5-theme-plugin\s+([\s\S]*?)\*\//.exec(source);
let meta = null;
if (!header) problems.push('no manifest comment at the start');
else {
  try { meta = JSON.parse(header[1]); } catch (e) { problems.push(`manifest is not JSON: ${e.message}`); }
}
if (meta) {
  check(meta.version === 1, 'version must be 1');
  check(typeof meta.id === 'string' && slug.test(meta.id), 'id: a lowercase letter, then up to 39 letters, digits or hyphens');
  check(typeof meta.name === 'string' && meta.name.trim() && meta.name.length <= 80, 'name: 1 to 80 characters');
  check(meta.desktopFrame === undefined || meta.desktopFrame === 'custom', 'desktopFrame is "custom" or left out');
  check(meta.transparentBackground === undefined || typeof meta.transparentBackground === 'boolean', 'transparentBackground is true or false');
  check(!meta.transparentBackground || meta.desktopFrame === 'custom', 'transparentBackground needs desktopFrame "custom"');
  const variants = Array.isArray(meta.variants) ? meta.variants : [];
  check(variants.length >= 1 && variants.length <= 12, '1 to 12 variants');
  const ids = new Set();
  const text = (v, where) => {
    check(typeof v?.name === 'string' && v.name.trim() && v.name.length <= 80, `${where}: name 1 to 80 characters`);
    check(typeof v?.note === 'string' && v.note.length <= 240, `${where}: note up to 240 characters`);
  };
  for (const v of variants) {
    const where = `variant ${v?.id}`;
    check(typeof v?.id === 'string' && slug.test(v.id) && !ids.has(v.id), `${where}: id missing, invalid or repeated`);
    ids.add(v?.id);
    check(typeof v?.light === 'boolean', `${where}: light is true or false`);
    text(v, where);
    if (v?.labels !== undefined) for (const [language, label] of Object.entries(v.labels)) {
      check(/^[a-z]{2}$/.test(language), `${where}: label language "${language}" is not a two-letter code`);
      text(label, `${where} (${language})`);
    }
  }
}
if (header && meta) {
  const css = source.slice(header[0].length).replace(/\/\*[\s\S]*?\*\//g, '');
  check(!css.includes('\\'), 'no backslashes (escapes) in the CSS');
  check(!css.includes('/*'), 'an unclosed comment');
  for (const m of css.matchAll(/([a-z_-][\w-]*)\(/gi)) check(functions.has(m[1].toLowerCase()), `function ${m[1]}() is not allowed`);
  for (const m of css.matchAll(/@([\w-]+)/g)) check(atRules.has(m[1].toLowerCase()), `@${m[1]} is not allowed`);
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)/g)) check(m[1].startsWith(`${meta.id}_`), `@keyframes ${m[1]} must start with ${meta.id}_`);
  for (const m of css.matchAll(/@property\s+(--[\w-]+)/g)) check(m[1].startsWith(`--${meta.id}_`), `@property ${m[1]} must start with --${meta.id}_`);
}

if (problems.length) {
  console.error(`${name} would be refused:\n- ${[...new Set(problems)].join('\n- ')}`);
  process.exit(1);
}
mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', name);
writeFileSync(out, source);
console.log(`${meta.name} ${meta.variants.map(v => v.name).join(', ')}: ${(size / 1024).toFixed(1)} KiB of ${MAX / 1024} KiB`);
console.log(`Import this file: ${out}`);
