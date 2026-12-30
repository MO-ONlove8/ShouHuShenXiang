// Independent, deterministic samples, each using only the equal-training
// budget affordable with earlier first-win chests. No ads, replays or items.
import {play} from '../../tests/m3/campaign-smoke.mjs';
import {createEngine,growthRules} from '../../src/server/ReplayCore.mjs';
import assert from 'node:assert/strict';
const rules=growthRules.versions.v1;
const gods=['thunder','wind','water','fire','ice'];
const args=process.argv.slice(2).map(Number);
for(const stage of args.length?args:[11,20,30,40,50,51]){
    assert.ok(Number.isSafeInteger(stage)&&stage>=1);
    const early=Math.min(rules.early_through,stage-1);
    const earned=early*rules.first_reward+(stage-1-early)*rules.later_reward;
    const level=Math.floor(earned/growthRules.training.cost/gods.length);
    const counts=Object.fromEntries(gods.map(id=>[id,level]));
    let serial=0;
    const seed=37;
    const e=createEngine(seed,'live',{stage,clock:()=>1700000000000,identity:()=>String(++serial),
        externalAds:true,training:()=>counts});
    assert.ok(e.handle('start',{preference:'thunder'}).accepted);
    for(let t=0;!e.battle.session.result&&t<600;t+=.75){play(e);e.advance(.75);}
    const f=e.frame();
    assert.ok(f.result?.outcome,'no result '+stage);
    console.log(JSON.stringify({stage,seed,earned,level,kills:f.kills,wall:f.wall.hp,...f.result}));
}
