// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

test('a failed verification replaces stale success evidence and removes its old replay artifact', async () => {
  // Run the real verifier in an isolated minimal project with an intentionally failing test.
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const temporary = await mkdtemp(join(tmpdir(), 'five-gods-h0-verifier-'));
  try {
    const files = ['prototypes/five-gods-v2/verify.mjs',
      ...['rules', 'geometry', 'timeline', 'readiness', 'ledger'].map(f => `prototypes/five-gods-v2/core/${f}.mjs`),
      'tests/five-gods-v2/fixtures.mjs', 'tests/five-gods-v2/controlled-replays.mjs'];
    for (const path of files) {
      await mkdir(dirname(join(temporary, path)), { recursive: true });
      await copyFile(join(root, path), join(temporary, path));
    }
    const output = join(temporary, 'prototypes/five-gods-v2/evidence');
    await mkdir(output, { recursive: true });
    await writeFile(join(output, 'h0-summary.json'), JSON.stringify({ status: 'success', test_counts: { pass: 90 } }));
    await writeFile(join(output, 'controlled-replays.json'), '{"obsolete":true}');
    await writeFile(join(temporary, 'tests/five-gods-v2/failure.test.mjs'),
      '// PROTOTYPE - NOT FOR PRODUCTION\nimport test from "node:test"; test("injected fixture failure", () => { throw new Error("fixture"); });\n');
    const environment = { ...process.env };
    delete environment.NODE_TEST_CONTEXT; // The child verifier is an external process, not this test runner's worker.
    const run = spawnSync(process.execPath, ['prototypes/five-gods-v2/verify.mjs'], { cwd: temporary, encoding: 'utf8', env: environment });
    assert.equal(run.status, 1);
    const summary = JSON.parse(await readFile(join(output, 'h0-summary.json'), 'utf8'));
    assert.equal(summary.status, 'failed', run.stdout + '\n' + run.stderr);
    assert.equal(summary.test_counts.fail, 1);
    assert.equal(summary.artifacts.controlled_replays, null);
    await assert.rejects(access(join(output, 'controlled-replays.json')));
    assert.match(await readFile(join(output, 'test-output.tap'), 'utf8'), /injected fixture failure/);
  } finally {
    assert.ok(resolve(temporary).startsWith(resolve(tmpdir()) + sep + 'five-gods-h0-verifier-'));
    assert.equal(dirname(resolve(temporary)), resolve(tmpdir()));
    await rm(temporary, { recursive: true, force: true });
  }
});
