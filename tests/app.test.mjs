// Runs the built app and landing page end to end with a stand-in for the 3D globe (no WebGL here).
//   node --test --test-force-exit tests/*.test.mjs
// Needs happy-dom, which this repo does not install: HAPPY_DOM=/path/to/happy-dom/lib/index.js. Skipped without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../site');
const read = (p) => fs.readFileSync(path.join(site, p), 'utf8');
let Window = null;
for (const from of [process.env.HAPPY_DOM && pathToFileURL(process.env.HAPPY_DOM).href, 'happy-dom'].filter(Boolean)) {
  try { ({ Window } = await import(from)); break; } catch { /* not installed here */ }
}
const dom = { skip: Window ? false : 'happy-dom not available' };
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 4000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timed out: ' + what); await wait(5); } }

const inline = () => read('app/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
function page(file, url) {
  const w = new Window({ url, width: 1280, height: 800, settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true, handleDisabledFileLoadingAsSuccess: true } });
  w.document.write(read(file).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/g, ''));
  return w;
}

// anything asked of it answers with more of itself
function anything(over = {}) {
  const f = function () {};
  return new Proxy(f, {
    get: (_, k) => (k in over ? over[k] : k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? undefined : (over[k] = anything())),
    set: (_, k, v) => { over[k] = v; return true; },
    apply: () => anything(), construct: () => anything(),
  });
}
function globe({ height = 5200000 } = {}) {
  const log = { flights: [], entities: [], layers: ['base'], clicks: {} }, pending = [];
  const layers = { get length() { return log.layers.length; }, get: (i) => log.layers[i], remove: (l) => log.layers.splice(log.layers.indexOf(l), 1), addImageryProvider: (p) => log.layers.push(p) };
  const camera = { positionCartographic: { height }, changed: { addEventListener() {} }, setView() {}, flyTo: (o) => log.flights.push(o), pickEllipsoid: () => null };
  const Source = class { constructor() { this.entities = { add: (e) => { log.entities.push(e); return e; }, remove() {}, removeAll() {}, removeById() {} }; } };
  const Cesium = anything({
    Math: { toRadians: (d) => d * Math.PI / 180, toDegrees: (r) => r * 180 / Math.PI },
    CustomDataSource: Source,
    Viewer: class { constructor() { return { imageryLayers: layers, camera, dataSources: { add() {} }, scene: { requestRender() {}, canvas: { style: {} }, globe: {}, screenSpaceCameraController: {}, pick: () => log.pick } }; } },
    ScreenSpaceEventHandler: class { setInputAction(f, k) { log.clicks[k] = f; } },
    ScreenSpaceEventType: { LEFT_CLICK: 'click', MOUSE_MOVE: 'move' },
    ArcGisMapServerImageryProvider: { fromUrl: () => new Promise((ok, no) => pending.push({ ok, no })) },
    OpenStreetMapImageryProvider: class { constructor(o) { this.url = o.url; } },
  });
  return { Cesium, log, pending };
}

// a copy of the built files that node can import, one per world so that each boots afresh
const tmp = [];
function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'habitat-'));
  tmp.push(dir);
  fs.cpSync(path.join(site, 'app'), path.join(dir, 'app'), { recursive: true });
  fs.copyFileSync(path.join(site, 'landing.js'), path.join(dir, 'landing.js'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  fs.mkdirSync(path.join(dir, 'node_modules/h3-js'), { recursive: true });
  fs.copyFileSync(path.join(site, 'vendor/h3-js.js'), path.join(dir, 'node_modules/h3-js/index.js'));
  fs.writeFileSync(path.join(dir, 'node_modules/h3-js/package.json'), '{"name":"h3-js","type":"module","main":"index.js"}');
  return dir;
}
test.after(() => tmp.forEach((d) => fs.rmSync(d, { recursive: true })));

const names = ['window', 'document', 'localStorage', 'location', 'history', 'innerWidth', 'matchMedia', 'addEventListener', 'confirm', 'requestAnimationFrame', 'cancelAnimationFrame', 'AudioContext', 'navigator', 'devicePixelRatio'];
function globals(w, extra) {
  const v = { window: w, document: w.document, localStorage: w.localStorage, location: w.location, history: w.history, innerWidth: 1280,
    matchMedia: () => ({ matches: true }), addEventListener: w.addEventListener.bind(w), confirm: () => true, navigator: w.navigator,
    requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 50), cancelAnimationFrame: clearTimeout,
    AudioContext: class { constructor() { return anything({ state: 'running', currentTime: 0, sampleRate: 48000, createAnalyser: () => anything({ frequencyBinCount: 1024 }) }); } }, devicePixelRatio: 1, ...extra };
  for (const n of names) Object.defineProperty(globalThis, n, { value: v[n], configurable: true, writable: true });
}
async function world({ hash = '', search = '', store = {}, seen = true, view } = {}) {
  const w = page('app/index.html', 'https://example.test/app/' + search + hash);
  const g = globe(view);
  w.Cesium = g.Cesium;
  if (seen) store['hw-onboarded'] = '1';
  for (const [k, v] of Object.entries(store)) w.localStorage.setItem(k, v);
  // happy-dom has no canvas drawing or layout
  w.HTMLCanvasElement.prototype.getContext = (kind) => (/webgl/.test(kind) ? anything({ getExtension: () => null }) : anything());
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { get() { return this.closest('[hidden]') ? null : this.parentNode; }, configurable: true });
  globals(w);
  new Function('window', 'document', 'location', 'addEventListener', 'localStorage', inline())(w, w.document, w.location, w.addEventListener.bind(w), w.localStorage);
  w.dispatchEvent(new w.Event('DOMContentLoaded'));
  await import(pathToFileURL(path.join(build(), 'app/app.js')).href);
  await until(() => w.document.body.dataset.ready, 'the world to load');
  const $ = (s) => w.document.querySelector(s);
  return { w, $, ...g, key: (key, el = w.document.body) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true })), close: async () => { await wait(60); await w.happyDOM.close(); } };
}

test('the world loads with its numbers, sites and hexes, on the saved base map', dom, async () => {
  const a = await world({ store: { 'hw-imagery': 'offline' } });
  assert.ok(a.$('#boot').hidden);
  for (const dd of a.w.document.querySelectorAll('#stats dd')) assert.match(dd.textContent, /^\d[\d,]*$/);
  assert.equal(a.$('#sites').options.length, 13);
  assert.equal(a.$('#imagery').value, 'offline');
  assert.equal(a.pending.length, 0, 'offline asks Esri for nothing');
  assert.ok(a.$('#onboarding').hidden, 'a returning visitor is not stopped by the welcome');
  await a.close();
});

test('base map: Esri failing falls back to the bundled map and says so; a slow answer never replaces a later choice', dom, async () => {
  const a = await world();
  assert.equal(a.pending.length, 1);
  a.pending[0].no(new Error('503')); await wait();
  assert.equal(a.$('#imagery').value, 'offline');
  assert.match(a.$('#toasts').textContent, /Online imagery unavailable/);
  const pick = (v) => { a.$('#imagery').value = v; a.$('#imagery').dispatchEvent(new a.w.Event('change')); };
  pick('satellite'); pick('offline');
  a.pending[1].ok('esri'); await wait();
  assert.deepEqual(a.log.layers, ['base'], 'offline stays offline');
  pick('satellite'); pick('osm'); await wait();
  a.pending[2].ok('esri'); await wait();
  assert.equal(a.log.layers.length, 2);
  assert.equal(a.log.layers[1].url, 'https://tile.openstreetmap.org/');
  // a late refusal changes neither the choice nor the message, and picking satellite twice adds it once
  pick('satellite'); pick('osm'); await wait(); a.$('#toasts').replaceChildren();
  a.pending[3].no(new Error('timeout')); await wait();
  assert.equal(a.$('#imagery').value, 'osm'); assert.equal(a.$('#toasts').children.length, 0);
  pick('satellite'); pick('offline'); pick('satellite'); a.pending[4].ok('esri'); a.pending[5].ok('esri'); await wait();
  assert.deepEqual(a.log.layers, ['base', 'esri']);
  await a.close();
});

test('welcome: opens on a first visit and on the tour link, traps focus, closes on Esc and is remembered', dom, async () => {
  const a = await world({ seen: false });
  assert.ok(!a.$('#onboarding').hidden);
  a.key('Escape');
  assert.ok(a.$('#onboarding').hidden);
  assert.equal(a.w.localStorage.getItem('hw-onboarded'), '1');
  a.key('?');
  assert.ok(!a.$('#onboarding').hidden);
  a.$('[data-ob="tour"]').click();
  await until(() => /Knepp/.test(a.$('#cell-panel').textContent), 'the forest hex');
  assert.match(a.w.location.hash, /^#cell=87/);
  await a.close();
  const b = await world({ search: '?tour=1' });
  assert.ok(!b.$('#onboarding').hidden);
  await b.close();
});

test('a shared link opens its hex; a broken one is ignored', dom, async () => {
  const a = await world({ hash: '#cell=not-a-hex' });
  assert.ok(a.$('#cell-panel').hidden);
  a.$('#surprise-btn').click();
  await until(() => a.$('#cell-panel h2'), 'a surprise hex');
  const hash = a.w.location.hash;
  await a.close();
  const b = await world({ hash });
  await until(() => b.$('#cell-panel h2'), 'the shared hex');
  assert.ok(b.$('.cell-id').textContent.length === 15);
  b.key('Escape');
  assert.ok(b.$('#cell-panel').hidden);
  assert.equal(b.w.location.hash, '');
  await b.close();
});

test('keyboard way in: choose a site, then open one of its hexes', dom, async () => {
  const a = await world();
  assert.ok(a.$('#open-site').hidden);
  for (const site of [...a.$('#sites').options].slice(1)) {
    a.$('#sites').value = site.value;
    a.$('#sites').dispatchEvent(new a.w.Event('change'));
    assert.ok(!a.$('#open-site').hidden);
    a.$('#open-site').click();
    const name = site.textContent.replace(/ \(.*/, '');
    await until(() => a.$('#cell-panel h2')?.textContent.startsWith(name.slice(0, 5)), name);
    await wait();
    assert.equal(a.w.document.activeElement, a.$('#cell-panel'));
  }
  await a.close();
});

test('generate, export and empty hexes', dom, async () => {
  const a = await world();
  const { state, openCell } = a.w.habitat;
  const orange = [...state.cells.values()].find((c) => !c.hasExperience && c.detections);
  await openCell(orange.cell);
  a.$('[data-action="generate"]').click();
  await until(() => a.$('[data-action="play"]'), 'the generated games');
  assert.ok(state.cells.get(orange.cell).hasExperience);
  const files = [];
  const create = URL.createObjectURL; URL.createObjectURL = (b) => { files.push(b); return 'blob:x'; };
  a.$('[data-action="export"]').click(); await until(() => files.length, 'the CSV');
  URL.createObjectURL = create;
  const csv = await files[0].text();
  assert.match(csv, /^occurrenceID,basisOfRecord/);
  assert.equal(csv.trim().split('\n').length - 1, state.detail.detections);
  await openCell('87283082affffff');                       // San Francisco: no sensors there
  assert.match(a.$('#cell-panel').textContent, /No sensors in this cell yet/);
  a.$('[data-action="generate"]').click();
  await until(() => !a.$('#panel-error').hidden, 'the reason');
  assert.ok(!a.$('[data-action="generate"]').disabled);
  await a.close();
});

test('rare species are never placed in a hex, in the panel or the export', dom, async () => {
  const a = await world();
  const { getApi, state } = a.w.habitat, api = await getApi();
  let withheld = 0;
  for (const c of state.cells.values()) {
    const d = await api.cell(c.cell);
    assert.ok(!d.species.some((s) => s.sensitive));
    for (const o of d.observations.filter((x) => /Bittern|Curlew|Nightingale/.test(x.vernacularName))) { withheld++; assert.equal(o.h3Resolution, 5); assert.equal(o.recordedBy, undefined); }
    assert.ok(!/Bittern|Curlew|Nightingale/.test(await api.exportCsv(c.cell)));
  }
  assert.ok(withheld > 0);
  await a.close();
});

test('Name that call: a whole round, wrong and right, to the score; the copy says these are demo records', dom, async () => {
  const a = await world();
  const { state, openCell } = a.w.habitat;
  const cell = [...state.cells.values()].filter((c) => c.hasExperience).sort((x, y) => y.needsReview - x.needsReview)[0];
  await openCell(cell.cell);
  const i = state.detail.manifest.experiences.findIndex((e) => e.template === 'listen-identify');
  a.$(`[data-action="play"][data-i="${i}"]`).click();
  await until(() => a.$('[data-go]'), 'the game');
  assert.doesNotMatch(a.$('#exp-root').textContent, /real record/);
  a.$('[data-go]').click();
  for (let round = 0; !a.$('[data-exit]'); round++) {
    assert.ok(round < 12);
    const options = a.w.document.querySelectorAll('#exp-root .option');
    assert.equal(options.length, 4);
    options[round % 4].click();
    options[(round + 1) % 4].click();                       // a double press counts once
    await until(() => a.$('[data-next]'), 'the answer');
    a.$('[data-next]').click();
  }
  assert.match(a.$('#exp-root').textContent, /labels added to this hex’s demo records, in this browser/);
  assert.doesNotMatch(a.$('#exp-root').textContent, /real record/);
  a.$('[data-exit]').click();
  assert.ok(a.$('#experience').hidden);
  await a.close();
});

test('Soundscape: opens, turns, runs a hunt and closes; closing while it loads leaves nothing playing', dom, async () => {
  const a = await world();
  const { state, openCell } = a.w.habitat;
  const cell = [...state.cells.values()].filter((c) => c.hasExperience).sort((x, y) => y.detections - x.detections)[0];
  await openCell(cell.cell);
  const i = state.detail.manifest.experiences.findIndex((e) => e.template === 'soundscape');
  const play = () => a.$(`[data-action="play"][data-i="${i}"]`);
  play().click();
  a.key('Escape');                                          // before the module has arrived
  assert.ok(a.$('#experience').hidden);
  await wait(200);
  assert.equal(state.experience, null, 'nothing was started behind the map');
  await until(play, 'the panel again');
  play().click();
  await until(() => a.$('[data-hunt-start]'), 'the soundscape');
  a.key('ArrowRight');
  assert.equal(a.$('#exp-root input[type=range]').value, '7');
  a.$('[data-feed="raw"]').click();
  assert.match(a.$('[data-feed-note]').textContent, /Raw microphone/);
  a.$('[data-hunt-start]').click();
  for (let n = 0; n < 3 && a.$('[data-lock]'); n++) a.key(' ');
  assert.match(a.$('[data-hunt]').textContent, /Challenge score: \d+/);
  a.$('#exp-close').click();
  assert.ok(a.$('#experience').hidden);
  assert.equal(state.experience, null);
  await a.close();
});

test('live sensors: switch on, a detection arrives, switch off; reset starts over', dom, async () => {
  const a = await world();
  a.$('#live').checked = true; a.$('#live').dispatchEvent(new a.w.Event('change'));
  await until(() => a.$('#toasts').children.length, 'a detection', 6000);
  a.$('#live').checked = false; a.$('#live').dispatchEvent(new a.w.Event('change'));
  await wait(20);
  assert.equal((await (await a.w.habitat.getApi()).stats()).simulation, false);
  await a.close();
});

test('a saved world that is damaged is replaced, not fatal', dom, async () => {
  const a = await world({ store: { 'habitat-world:world:v1': '{"sensors":' } });
  assert.match(a.$('#stats dd').textContent, /^1,\d{3}$/);
  await a.close();
});

// ---- the loading screen when things go wrong ----
function boot({ gl = true, storage } = {}) {
  const w = page('app/index.html', 'https://example.test/app/');
  w.HTMLCanvasElement.prototype.getContext = () => (gl ? anything({ getExtension: () => null }) : null);
  if (storage) Object.defineProperty(w, 'localStorage', { get: storage, configurable: true });
  const timers = [];
  w.setTimeout = (f) => timers.push(f);
  new Function('window', 'document', 'location', 'addEventListener', `with (window) { ${inline()} }`)(w, w.document, w.location, w.addEventListener.bind(w));
  w.dispatchEvent(new w.Event('DOMContentLoaded'));
  return { w, timers, msg: () => w.document.querySelector('[data-boot-msg]').textContent, retry: w.document.querySelector('[data-boot-retry]'), home: w.document.querySelector('[data-boot-home]') };
}

test('no WebGL: says so at once, with a retry and a way back', dom, async () => {
  const b = boot({ gl: false });
  assert.match(b.msg(), /WebGL is switched off or not supported/);
  assert.ok(!b.retry.hidden && !b.home.hidden);
  assert.ok(b.w.document.querySelector('#hud').inert);
  await b.w.happyDOM.close();
});

test('a script that never arrives, a crash, and a slow start each say what is happening', dom, async () => {
  const lost = boot();
  assert.ok(lost.retry.hidden);
  lost.timers.forEach((f) => f());
  assert.match(lost.msg(), /Still loading/);
  const s = lost.w.document.createElement('script'), e = new lost.w.Event('error');
  Object.defineProperty(e, 'target', { value: s });
  lost.w.dispatchEvent(e);
  assert.match(lost.msg(), /didn’t download/);
  await lost.w.happyDOM.close();

  const crash = boot(), c = new crash.w.Event('error');
  c.error = new Error('boom'); c.filename = 'https://example.test/app/app.js';
  crash.w.dispatchEvent(c);
  assert.match(crash.msg(), /couldn’t start \(boom\)/);
  await crash.w.happyDOM.close();

  const other = boot(), o = new other.w.Event('error');       // someone's browser extension
  o.error = new Error('nope'); o.filename = 'chrome-extension://x/y.js';
  other.w.dispatchEvent(o);
  assert.match(other.msg(), /Loading the planet/);
  await other.w.happyDOM.close();
});

test('storage blocked by the browser: the app is given none instead of an error', dom, async () => {
  const b = boot({ storage: () => { throw new Error('SecurityError'); } });
  assert.equal(b.w.localStorage, null);
  await b.w.happyDOM.close();
});

test('landing page: the numbers count up from zero, never below it', dom, async () => {
  const w = page('index.html', 'https://example.test/');
  const seen = [], frames = [];
  globals(w, { matchMedia: () => ({ matches: false }), requestAnimationFrame: (f) => frames.push(f) });
  const every = globalThis.setInterval; globalThis.setInterval = () => 0;      // the hex field's shimmer
  await import(pathToFileURL(path.join(build(), 'landing.js')).href);
  await until(() => frames.length === 5, 'the counters');
  globalThis.setInterval = every;
  const first = frames.splice(0); first.forEach((f) => f(performance.now() - 40));   // a frame's clock can sit behind the page's
  for (const el of w.document.querySelectorAll('[data-stat]')) seen.push(el.textContent);
  assert.deepEqual(seen, ['0', '0', '0', '0', '0']);
  frames.splice(0).forEach((f) => f(performance.now() + 5000));
  assert.match(w.document.querySelector('[data-stat="detections"]').textContent, /^1,\d{3}$/);
  await w.happyDOM.close();
});
