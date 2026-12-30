// M4-07. Derive input only, using the same campaign policy as the progression smoke test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {play} from '../../tests/m3/campaign-smoke.mjs';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';
const dir=path.resolve(import.meta.dirname,'../../production/qa/evidence/m407-2026-12-19');
fs.mkdirSync(dir,{recursive:true});
const seed=37,preference='thunder',step=.75,frames=[];
let serial=0;
const game=createEngine(seed,'live',{stage:1,identity:()=>String(++serial),
    clock:()=>Date.parse('2026-12-19T13:00:00+08:00'),training:()=>({water:0,ice:0,wind:0,fire:0,thunder:0})});
assert.ok(game.handle('start',{preference}).accepted);
for(let i=0;i<318;i++){
    const ops=[];
    play({frame:()=>game.frame(),handle(op,args){ops.push([op,args??{}]);return game.handle(op,args);}});
    frames.push(ops);
    game.advance(step);
}
const f=game.frame(),check={wave:f.wave.index,units:f.roster.units.length,targets:f.enemies.length,seconds:f.now};
assert.equal(check.wave,5);
assert.ok(check.targets>=20 && check.units>=8);
fs.writeFileSync(path.join(dir,'fixture.json'),JSON.stringify({seed,preference,step,frames,check},null,2)+'\n');
console.log('Fifth wave',check);
