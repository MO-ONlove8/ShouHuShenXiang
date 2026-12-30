// PROTOTYPE - NOT FOR PRODUCTION
// H1 reproducible headless checks. H0 evidence is retained as its historical run.
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = fileURLToPath(new URL('./evidence/', import.meta.url));
const sha = value => createHash('sha256').update(value).digest('hex');
const initial = {
  schema_version: 1, phase: 'H1-headless-run-state', status: 'failed', stage: 'initializing', generated_at: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  test_counts: { tests: null, pass: null, fail: null, skipped: null },
  artifacts: { test_output: null, controlled_replays: null },
};
// Only built-in modules load before this invalidation. Broken game imports must never leave old green evidence.
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'h1-summary.json'), JSON.stringify(initial, null, 2) + '\n', 'utf8');
await rm(resolve(output, 'h1-controlled-replays.json'), { force: true });
const tests = (await readdir(resolve(root, 'tests/five-gods-v2'))).filter(f => f.endsWith('.test.mjs')).sort()
  .map(f => `tests/five-gods-v2/${f}`);
const args = ['--test', '--test-reporter=tap', ...tests];
const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const log = `${run.stdout ?? ''}${run.stderr ?? ''}`;
const count = label => {
  const value = run.stdout?.match(new RegExp(`^# ${label}\\s+(\\d+)`, 'm'))?.[1];
  return value === undefined ? null : Number(value);
};
const summary = {
  ...initial, stage: 'tests-complete', generated_at: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  command: `node ${args.join(' ')}`, exit_code: run.status,
  test_counts: { tests: count('tests'), pass: count('pass'), fail: count('fail'), skipped: count('skipped') },
  artifacts: { test_output: { path: 'h1-test-output.tap', sha256: sha(log) }, controlled_replays: null },
  evidence_scope: { natural_playtest: false, complete_hv_passed: false, complete_bc_passed: false,
    h2_h4_completed: false, limitations: ['输入伤害由夹具提供，没有真实战斗AI/DPS', '本地暂停/权益不是SDK实测',
      '没有HUD/浏览器/截图/真触控/性能证据', '卡等权为工作室原型起测选择，不是平衡结论'] },
};
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'h1-test-output.tap'), log, 'utf8');
// Invalidate older green evidence before attempting replay generation too.
await writeFile(resolve(output, 'h1-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
await rm(resolve(output, 'h1-controlled-replays.json'), { force: true });
if (run.error || run.status !== 0) {
  process.stderr.write(run.error ? String(run.error) : log); process.exitCode = 1;
} else {
  let runH1Replays;
  try {
    ({ runH1Replays } = await import('../../tests/five-gods-v2/h1-replays.mjs'));
  } catch (error) {
    summary.stage = 'replay-import-failed'; summary.error = String(error);
    await writeFile(resolve(output, 'h1-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
    throw error;
  }
  const data = Object.fromEntries(await Promise.all([['config','battle_config'],['runConfig','run_config'],['cards','cards']]
    .map(async ([key, name]) => [key, JSON.parse(await readFile(new URL(`./data/${name}.json`, import.meta.url), 'utf8'))])));
  const replays = runH1Replays(data);
  const text = JSON.stringify(replays, null, 2) + '\n';
  await writeFile(resolve(output, 'h1-controlled-replays.json'), text, 'utf8');
  const paths = [
    'design/quick-specs/v2-h1-run-state-2026-12-07.md', 'design/second-playtest-handoff.md',
    'design/stage-wave-composition.md', 'design/combat-execution-rules.md',
    'prototypes/five-gods-v2/verify_h1.mjs',
    ...(await readdir(new URL('./core/', import.meta.url))).filter(f => f.endsWith('.mjs')).map(f => `prototypes/five-gods-v2/core/${f}`),
    ...(await readdir(new URL('./data/', import.meta.url))).filter(f => f.endsWith('.json')).map(f => `prototypes/five-gods-v2/data/${f}`),
    ...(await readdir(resolve(root, 'tests/five-gods-v2'))).filter(f => f.endsWith('.mjs')).map(f => `tests/five-gods-v2/${f}`),
  ].sort();
  summary.sources = await Promise.all(paths.map(async path => ({ path, sha256: sha(await readFile(resolve(root, path))) })));
  summary.build_sha256 = sha(JSON.stringify(summary.sources));
  summary.status = 'passed';
  summary.stage = 'complete';
  summary.artifacts.controlled_replays = { path: 'h1-controlled-replays.json', sha256: sha(text) };
  summary.checks = replays.checks;
  summary.dynamic_clear = { wave_starts: replays.dynamic_clear.waves.starts, result: replays.dynamic_clear.ledger.result,
    coins: replays.dynamic_clear.ledger.coins, xp: replays.dynamic_clear.ledger.xp, kills: replays.dynamic_clear.ledger.rewards.length };
  await writeFile(resolve(output, 'h1-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify({ status: summary.status, tests: summary.test_counts,
    build_sha256: summary.build_sha256, dynamic_clear: summary.dynamic_clear }, null, 2) + '\n');
}
