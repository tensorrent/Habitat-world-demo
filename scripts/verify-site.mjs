// Verifies a built static site before it is published. No dependencies, so the
// public demo repo runs the same checks in its deploy workflow.
//
//   node scripts/verify-site.mjs <siteDir> [--allow-debug]
//
// Checks: required files exist; every local src/href and import-map target in
// the HTML resolves; no source maps; first-party JavaScript is obfuscated.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED = [
  'index.html',
  'landing.js',
  'landing.css',
  'app/index.html',
  'app/app.js',
  'app/style.css',
  'app/experiences/listen-identify.js',
  'app/experiences/soundscape.js',
  'vendor/h3-js.js',
  'vendor/cesium/Cesium.js',
  'vendor/cesium/Widgets/widgets.css',
  'assets/icon.svg',
  'assets/og.jpg',
  'build.json',
  '.nojekyll',
  'THIRD_PARTY_NOTICES.md',
];

export function verifySite(dir, { allowDebug = false } = {}) {
  const root = path.resolve(dir);
  const problems = [];
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(path.relative(root, p).split(path.sep).join('/'));
    }
  };
  if (!fs.existsSync(root)) return { ok: false, problems: [`${dir} does not exist`], files };
  walk(root);
  const has = new Set(files);

  for (const f of REQUIRED) if (!has.has(f)) problems.push(`missing ${f}`);

  // Every local reference in the pages must resolve.
  for (const page of files.filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const refs = [...html.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    const importMap = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    if (importMap) refs.push(...Object.values(JSON.parse(importMap[1]).imports || {}));
    for (const ref of refs) {
      if (/^(https?:|mailto:|data:|#)/.test(ref)) continue;
      const clean = ref.split(/[?#]/)[0];
      if (clean.startsWith('/')) {
        problems.push(`${page}: root-absolute reference ${ref} breaks under a sub-path`);
        continue;
      }
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(page), clean));
      if (clean.endsWith('/') || clean === '' || clean === '.' || clean === './') target = path.posix.join(target, 'index.html');
      if (!has.has(target)) problems.push(`${page}: ${ref} → ${target} not found`);
    }
  }

  if (files.some((f) => f.endsWith('.map'))) problems.push('source maps present');

  let build = {};
  try {
    build = JSON.parse(fs.readFileSync(path.join(root, 'build.json'), 'utf8'));
  } catch {
    problems.push('build.json unreadable');
  }
  if (build.mode !== 'local') problems.push(`build.json mode is ${build.mode}, expected local`);

  const firstParty = files.filter((f) => f.endsWith('.js') && !f.startsWith('vendor/'));
  if (!allowDebug) {
    if (build.obfuscated !== true) problems.push('build.json says the build is not obfuscated');
    if (firstParty.some((f) => f.startsWith('shared/') || f.startsWith('app/lib/'))) problems.push('unbundled source modules present');
    for (const f of firstParty) {
      const code = fs.readFileSync(path.join(root, f), 'utf8');
      if (/sourceMappingURL/.test(code)) problems.push(`${f}: references a source map`);
      if (!/_0x[0-9a-f]{4,}/.test(code)) problems.push(`${f}: does not look obfuscated`);
      if (code.split('\n').length > 5) problems.push(`${f}: not compacted`);
    }
  }

  return { ok: problems.length === 0, problems, files, firstParty, build };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'dist';
  const result = verifySite(dir, { allowDebug: process.argv.includes('--allow-debug') });
  if (!result.ok) {
    console.error(`✘ ${dir} failed verification:\n${result.problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  const kind = process.argv.includes('--allow-debug') ? 'first-party scripts' : 'first-party scripts obfuscated';
  console.log(`✔ ${dir}: ${result.files.length} files, ${result.firstParty.length} ${kind}, all references resolve (build ${result.build.version}${result.build.commit ? ` @ ${String(result.build.commit).slice(0, 7)}` : ''})`);
}
