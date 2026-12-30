// Read-only T2 evidence checks. No editor, browser, credentials or network required.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { merchantArt } from '../../prototypes/five-gods-v2/ui/merchant.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = 'production/technical/t2-2026-12-15';
const bytes = file => readFileSync(resolve(root, file));
const read = file => bytes(file).toString('utf8').replace(/^\uFEFF/, '');
const json = name => JSON.parse(read(`${base}/${name}.json`));
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
const exists = file => assert.ok(existsSync(resolve(root, file)), file);
const run = (...args) => execFileSync(process.execPath, args, { cwd:root, stdio:'inherit' });

const config = read('project.yaml');
assert.match(config, /^engine:\s+name: Cocos\s+version: "3\.8\.8"\s+language: TypeScript\s*$/m);
assert.match(read('docs/engine-reference/cocos/VERSION.md'), /3\.8\.8/);
assert.match(read('docs/architecture/adr-0001-cocos-creator.md'), /## Status\s+Accepted\s/);
assert.match(read('docs/registry/architecture.yaml'), /purpose: client_toolchain\s+status: active\s+api: "Cocos Creator 3\.8\.8 \+ TypeScript"/);

const { mappings, assets } = json('art/manifest');
assert.equal(new Set(mappings.map(m => m.logic_id)).size, mappings.length);
assert.equal(mappings.length, 20);
const ids = new Set(assets.map(a => a.asset_id));
assert.equal(ids.size, assets.length);
assert.equal(ids.size, 71);
for (const mapping of mappings) {
  mapping.evidence.forEach(exists);
  for (const id of mapping.asset_ids) assert.ok(ids.has(id), id);
}
let images = 0, atlases = 0, frames = 0;
for (const a of assets) {
  const data = bytes(a.path);
  assert.equal(data.length, a.bytes, a.path);
  assert.equal(hash(data), a.sha256, a.path);
  if (a.identical_copy) assert.equal(hash(bytes(a.identical_copy)), a.sha256, a.identical_copy);
  if (!a.reference_only && a.path.endsWith('.png')) {
    assert.equal(data.readUInt32BE(16), a.width_px, a.path);
    assert.equal(data.readUInt32BE(20), a.height_px, a.path);
    images++;
  }
  if (a.kind === 'atlas_probe') { atlases++; frames += a.frame_count; }
}
assert.deepEqual([images, atlases, frames], [44, 15, 177]);
assert.equal(read(`${base}/art/merchant.svg`), merchantArt());
run(`${base}/audio/render.cjs`, '--check');

run('tools/t2/build.mjs', '--archive-check');
const build = json('build/summary');
assert.equal(build.creator, '3.8.8');
assert.ok(build.pass && build.browser.pass);
assert.deepEqual(build.results.map(r => r.target).sort(), ['bytedance-mini-game','web-mobile','wechatgame']);
for (const result of build.results) {
  const checks = Object.values(result.checks);
  assert.equal(result.diagnostic.missingClasses, 0);
  assert.equal(result.diagnostic.importerFailures, 0);
  assert.equal(checks.length, 21);
  assert.ok(checks.every(c => c === true), result.target);
}

const lab = json('ux/lab/checks');
assert.equal(lab.checks.length, 19);
assert.deepEqual(lab.errors, []);
const qa = json('qa/evidence');
assert.deepEqual(qa.errors, []);
assert.equal(qa.sourceUnchanged, true);
assert.equal(qa.passed, 21);
assert.equal(qa.saveTests.status, 0);
assert.equal(qa.firstTouchPauses, 6);
for (const [evidence, opened] of [[json('qa/before/evidence'), false], [qa, true]]) {
  const presses = evidence.cases.filter(c => c.checks.immediatePause);
  assert.equal(presses.length, 6);
  for (const c of presses) assert.equal(c.checks.immediatePause.opened, opened, c.name);
}
for (const [file, digest] of Object.entries(qa.source)) {
  const src = /^(tools|tests|docs)\//.test(file) ? file : `${base}/ux/lab/${file}`;
  assert.equal(hash(bytes(src)), digest, file);
}
for (const [file, digest] of Object.entries({ ...qa.screenshots, 'audit.cjs':qa.script })) {
  assert.equal(hash(bytes(`${base}/qa/${file}`)), digest, file);
}
for (const [log, total] of [['m1-regression',550], ['save-run',8]]) {
  const report = read(`${base}/${log}.log`);
  assert.ok(report.includes(`pass ${total}\n`) || report.includes(`pass ${total}\r\n`), log);
  assert.match(report, /\bfail 0\s/);
}

const docs = ['production/roadmap.md','production/roadmap.html',
  'production/workflow-runs/2026-12-15-t2.md','docs/technical-preferences.md',
  'docs/architecture/architecture.md','docs/architecture/adr-0001-cocos-creator.md'];
for (const folder of [base, 'docs/engine-reference/cocos']) {
  for (const file of readdirSync(resolve(root, folder), {recursive:true})) {
    if (file.split(/[\\/]/).includes('work')) continue; // disposable Creator output
    if (/\.(md|html)$/.test(file)) docs.push(`${folder}/${file}`);
  }
}
let checked = 0;
for (const doc of docs) {
  const pattern = extname(doc) === '.md' ? /\]\(([^)]+)\)/g :
    /(?:href=|src=|data-file=|url\()["']([^"']+)["']/g;
  for (const [, url] of read(doc).replace(/<!--[\s\S]*?-->/g, '').matchAll(pattern)) {
    if (/^(?:#|[a-z]+:|\/\/)/i.test(url)) continue;
    const path = decodeURIComponent(url.split(/[?#]/)[0]);
    assert.ok(existsSync(resolve(root, dirname(doc), path)), `${doc} → ${path}`);
    checked++;
  }
}
console.log(`PASS T2 evidence, 71 assets, 3 exports, pause fix, test records and ${checked} local links`);
