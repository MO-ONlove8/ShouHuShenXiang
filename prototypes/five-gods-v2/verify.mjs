// PROTOTYPE - NOT FOR PRODUCTION
// Reproducible H0 component checks; no browser, platform SDK or natural player run.
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { validateConfig, supplyReport } from './core/rules.mjs';
import { controlledEvidence } from '../../tests/five-gods-v2/controlled-replays.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = fileURLToPath(new URL('./evidence/', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const normalize = path => path.replaceAll('\\', '/');
const tests = (await readdir(resolve(root, 'tests/five-gods-v2'))).filter(f => f.endsWith('.test.mjs')).sort()
  .map(f => `tests/five-gods-v2/${f}`);
const command = ['--test', '--test-reporter=tap', ...tests];
const testRun = spawnSync(process.execPath, command, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const testOutput = `${testRun.stdout ?? ''}${testRun.stderr ?? ''}`;
const testCount = label => {
  const value = testRun.stdout?.match(new RegExp(`^# ${label}\\s+(\\d+)`, 'm'))?.[1];
  return value === undefined ? null : Number(value);
};
const testCounts = { tests: testCount('tests'), pass: testCount('pass'), fail: testCount('fail'), skipped: testCount('skipped') };
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'test-output.tap'), testOutput, 'utf8');
if (testRun.error || testRun.status !== 0) {
  await writeFile(resolve(output, 'h0-summary.json'), JSON.stringify({
    schema_version: 1, status: 'failed', generated_at: new Date().toISOString(), phase: 'H0-components',
    command: `node ${command.join(' ')}`, runtime: { node: process.version, platform: process.platform, arch: process.arch },
    test_counts: testCounts, exit_code: testRun.status, error: testRun.error ? String(testRun.error) : null,
    artifacts: { test_output: { path: 'test-output.tap', sha256: sha(testOutput) }, controlled_replays: null },
    evidence_scope: { natural_playtest: false, all_36_bc_passed: false, h1_h4_completed: false },
  }, null, 2) + '\n', 'utf8');
  // Exact generated file only; it must not keep looking like the current run's valid replay.
  await rm(resolve(output, 'controlled-replays.json'), { force: true });
  process.stderr.write(testRun.error ? String(testRun.error) : testRun.stdout + testRun.stderr);
  process.exitCode = 1;
} else {
  const config = validateConfig(JSON.parse(await readFile(new URL('./data/battle_config.json', import.meta.url), 'utf8')));
  const replay = controlledEvidence(config);
  const replayText = JSON.stringify(replay, null, 2) + '\n';
  await writeFile(resolve(output, 'controlled-replays.json'), replayText, 'utf8');
  const files = [
    'prototypes/five-gods-v2/verify.mjs', 'prototypes/five-gods-v2/data/battle_config.json',
    'design/quick-specs/v2-h0-components-2026-12-07.md', 'design/combat-execution-rules.md',
    'design/stage-wave-composition.md', 'design/combat-parameters.md', 'design/second-playtest-handoff.md',
    ...(await readdir(new URL('./core/', import.meta.url))).filter(f => f.endsWith('.mjs')).map(f => `prototypes/five-gods-v2/core/${f}`),
    ...(await readdir(resolve(root, 'tests/five-gods-v2'))).filter(f => f.endsWith('.mjs')).map(f => `tests/five-gods-v2/${f}`),
  ].sort();
  const fingerprints = await Promise.all(files.map(async path => ({ path: normalize(relative(root, resolve(root, path))),
    sha256: sha(await readFile(resolve(root, path))) })));
  const summary = {
    schema_version: 1, status: 'passed', generated_at: new Date().toISOString(), phase: 'H0-components',
    source_contract: 'D320 / execution-v1.0', build_sha256: sha(JSON.stringify(fingerprints)),
    runtime: { node: process.version, platform: process.platform, arch: process.arch },
    command: `node ${command.join(' ')}`, test_counts: testCounts,
    sources: fingerprints, supply: supplyReport(config),
    artifacts: { test_output: { path: 'test-output.tap', sha256: sha(testOutput) },
      controlled_replays: { path: 'controlled-replays.json', sha256: sha(replayText) } },
    evidence_scope: {
      fixture_id: replay.fixture_id, natural_playtest: false, rng: 'none',
      all_36_bc_passed: false, h1_h4_completed: false,
      limitations: ['计划奖励夹具注入致死事件，固定波起点不是接波实现', 'ready和横截几何串联不等于追踪普攻实现',
        '未实现完整元素/技能/联动/AI/宠/选卡/玩家界面', '护幕/P11/复起仅独立夹具，不是g1自然覆盖',
        '没有浏览器/截图/真触控/SDK/自然胜败/性能证据'],
    },
  };
  if (Object.values(summary.test_counts).some(n => !Number.isFinite(n))) throw new Error('Unrecognized test runner summary');
  await writeFile(resolve(output, 'h0-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify({ build_sha256: summary.build_sha256, test_counts: summary.test_counts,
    supply: summary.supply.at(-1), evidence: normalize(relative(root, output)) }, null, 2) + '\n');
}
