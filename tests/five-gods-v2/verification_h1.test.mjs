// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

test('an H1 replay module load failure invalidates the previous green summary before importing game modules', async () => {
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const temporary=await mkdtemp(join(tmpdir(),'five-gods-h1-verifier-'));
  try{
    const output=join(temporary,'prototypes/five-gods-v2/evidence');
    await mkdir(output,{recursive:true});
    await mkdir(join(temporary,'tests/five-gods-v2'),{recursive:true});
    await copyFile(join(root,'prototypes/five-gods-v2/verify_h1.mjs'),join(temporary,'prototypes/five-gods-v2/verify_h1.mjs'));
    await writeFile(join(output,'h1-summary.json'),'{"status":"passed","old":true}');
    await writeFile(join(output,'h1-controlled-replays.json'),'{"old":true}');
    await writeFile(join(temporary,'tests/five-gods-v2/pass.test.mjs'),
      '// PROTOTYPE - NOT FOR PRODUCTION\nimport test from "node:test";test("fixture pass",()=>{});\n');
    // A deliberately broken replay module reproduces a core/replay import failure in the real verifier.
    await writeFile(join(temporary,'tests/five-gods-v2/h1-replays.mjs'),
      '// PROTOTYPE - NOT FOR PRODUCTION\nexport function runH1Replays(){};throw new Error("QA_CONTROLLED_REPLAY_IMPORT_FAILURE");\n');
    const environment={...process.env};delete environment.NODE_TEST_CONTEXT;
    const run=spawnSync(process.execPath,['prototypes/five-gods-v2/verify_h1.mjs'],{cwd:temporary,encoding:'utf8',env:environment});
    assert.equal(run.status,1);
    const summary=JSON.parse(await readFile(join(output,'h1-summary.json'),'utf8'));
    assert.equal(summary.status,'failed',run.stdout+'\n'+run.stderr);
    assert.equal(summary.old,undefined);
    assert.equal(summary.artifacts.controlled_replays,null);
    await assert.rejects(access(join(output,'h1-controlled-replays.json')));
  }finally{
    assert.ok(resolve(temporary).startsWith(resolve(tmpdir())+sep+'five-gods-h1-verifier-'));
    assert.equal(dirname(resolve(temporary)),resolve(tmpdir()));
    await rm(temporary,{recursive:true,force:true});
  }
});
