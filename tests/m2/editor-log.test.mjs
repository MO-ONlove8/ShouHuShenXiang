import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorFailures} from '../../tools/m2/editor-log.mjs';

const diagnostic='[RB] Build statistics diagnostic. stage=init reason=transport type=Error sdk=514:33';
const warnings=['Warn: [Assets] '+diagnostic,
    '2026-12-16 12:01:31 - warn: '+diagnostic.replace('init','init-retry-2-of-3')];
test('Creator runtime-bridge statistics transport warnings do not reject a full export',()=>{
    assert.deepEqual(editorFailures(warnings),[]);
});
test('Creator still rejects import, script and asset failures alongside statistics warnings',()=>{
    const errors=['Importer exec failed','Missing class BattleEntry','Error: index compile',
      'Error: '+diagnostic,warnings[0]+' Missing class',warnings[0].replace('transport','compile')];
    assert.deepEqual(editorFailures([...warnings,...errors]),errors);
});
test('Creator accepts a terminated engine worker only in a clean successful shutdown',()=>{
    const exit='2026-12-30 14:10:59 - debug: Error: Exit process with code:null, signal:SIGTERM in task build-engine';
    const errors=[exit+' Missing class',exit.replace('debug','error'),exit.replace('SIGTERM','SIGKILL'),'Error: asset'];
    assert.deepEqual(editorFailures([exit,exit+'\r    at ChildProcess.emit (node:events:519:28)',...errors],36),errors);
    assert.deepEqual(editorFailures([exit],1),[exit]);
});
