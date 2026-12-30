// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,writeFile,readFile,access,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

test('H2 import failure removes stale natural evidence and leaves a failed current summary',async()=>{
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const temporary=await mkdtemp(join(tmpdir(),'five-gods-h2-verifier-'));
  try {
    const output=join(temporary,'prototypes/five-gods-v2/evidence');
    await mkdir(output,{recursive:true});await mkdir(join(temporary,'tests/five-gods-v2'),{recursive:true});
    await copyFile(join(root,'prototypes/five-gods-v2/verify_h2.mjs'),join(temporary,'prototypes/five-gods-v2/verify_h2.mjs'));
    await writeFile(join(output,'h2-summary.json'),'{"status":"passed","old":true}');
    await writeFile(join(output,'h2-natural-runs.json'),'{"old":true}');
    await writeFile(join(temporary,'tests/five-gods-v2/pass.test.mjs'),'// PROTOTYPE - NOT FOR PRODUCTION\nimport test from "node:test";test("pass",()=>{});');
    await writeFile(join(temporary,'tests/five-gods-v2/h2-replays.mjs'),'// PROTOTYPE - NOT FOR PRODUCTION\nthrow new Error("CONTROLLED_H2_IMPORT_FAILURE");');
    const env={...process.env};delete env.NODE_TEST_CONTEXT;
    const run=spawnSync(process.execPath,['prototypes/five-gods-v2/verify_h2.mjs'],{cwd:temporary,encoding:'utf8',env});
    assert.equal(run.status,1);const summary=JSON.parse(await readFile(join(output,'h2-summary.json'),'utf8'));
    assert.equal(summary.status,'failed');assert.equal(summary.old,undefined);
    assert.match(summary.error,/CONTROLLED_H2_IMPORT_FAILURE/);assert.equal(summary.artifacts.natural_runs,null);
    await assert.rejects(access(join(output,'h2-natural-runs.json')));
  } finally {
    assert.ok(resolve(temporary).startsWith(resolve(tmpdir())+sep+'five-gods-h2-verifier-'));
    assert.equal(dirname(resolve(temporary)),resolve(tmpdir()));
    await rm(temporary,{recursive:true,force:true});
  }
});
