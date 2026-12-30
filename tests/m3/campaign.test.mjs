// B2/B4. The same generated TypeScript battle controller is used by Creator and server.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,stageInfo} from '../../src/creator/assets/CombatCore.ts';
import {supplyReport} from '../../prototypes/five-gods-v2/core/rules.mjs';
import table from '../../data/m3_campaign.json' with {type:'json'};

function campaign(stage,firstEnemy) {
  let sequence=0;
  const engine=createEngine(37,'live',{stage,identity:()=>String(++sequence),training:()=>({}),clock:()=>1700000000000});
  if(firstEnemy)engine.data.config.waves[0].batches[0].enemies[0]=firstEnemy;
  return engine;
}
function start(engine) {
  assert.equal(engine.handle('start',{preference:'wind'}).accepted,true);
  return engine.battle;
}
const strike=(battle,target,attackId,rawDamage)=>
  battle.hit({target,attackId,element:'fire',rawDamage,dailyDamage:true});

test('M3 staggers the original first stage exactly and never mutates a shared formation',()=>{
  const old=createEngine(37).data.config;
  const live=campaign(1).data.config;
  assert.deepEqual(live.waves,old.waves);
  live.waves[0].batches[0].enemies[0]='reviver';
  assert.deepEqual(campaign(1).data.config.waves,old.waves);
  for(const invalid of [-1,0,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'4'])
    assert.throws(()=>stageInfo(invalid),RangeError);
});

test('M3 first fifty and mature rotations each start at full wall, retain five waves, 252 originals and 31 summons',()=>{
  const found=new Set();
  for (const g of [...Array.from({length:60},(_,i)=>i+1),61,75,88,91,100,101,150,199,200,201,500,1001]) {
    const engine=campaign(g);
    const {config}=engine.data;
    const info=stageInfo(g);
    const report=supplyReport(config);
    assert.deepEqual(report.map(w=>w.originals),[15,28,46,67,96]);
    assert.equal(report[4].choices,10);
    assert.equal(report[4].budget,31);
    const ids=config.waves.flatMap(w=>[...w.batches.flatMap(b=>b.enemies),...(w.boss?[w.boss]:[])]);
    ids.forEach(id=>found.add(id));
    const j=(g-1)%10+1;
    const elites=g===1?0:g<=7?1:g<=10||j===1?3:j<=4?4:5;
    const shifted=g>=15 && j>=5?6:0;
    assert.equal(ids.filter(id=>id===table.elites[(g-2)%6]).length,elites);
    assert.equal(ids.filter(id=>id===table.specials[(g-2)%3]).length,g===1?0:g<=4?1:18);
    assert.equal(ids.filter(id=>id==='shifter').length,shifted);
    assert.equal(info.theme,table.themes[Math.floor((g-1)/10)%5]);
    assert.ok(ids.includes(info.theme));
    const battle=start(engine);
    engine.advance(.1);
    assert.equal(battle.targets.length,252);
    assert.equal(battle.activeTargets[0].type,ids[0]);
    assert.equal(battle.session.totals.wallHp,info.wallHp);
  }
  assert.deepEqual([...found].sort(),Object.keys(table.enemies).sort());
});

test('D289 growth scales from the base once, keeps weak elements, caps pet/wall damage but not enemy HP',()=>{
  const {config,actorConfig}=campaign(100).data;
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
  near(config.rules.wall_hp,4000);
  near(config.enemies.marcher.health,96*6.4);
  near(actorConfig.enemies.marcher.wall_damage,12*1.18);
  near(actorConfig.enemies.marcher.pet_damage,8.7);
  near(actorConfig.enemies.marcher.speed,3.2);
  near(config.enemies.frost_shell.resistances.fire,0);
  near(config.enemies.frost_shell.resistances.ice,.69);
  near(config.enemies.magma_frost.resistances.ice,.05);
  const late=campaign(500).data;
  near(late.actorConfig.enemies.striker.pet_damage,14.5);
  near(late.actorConfig.enemies.tempest.remote_damage,25*1.3);
  near(late.config.enemies.marcher.health,96*30.4);
  near(late.config.rules.wall_hp,5000);
  assert.equal(stageInfo(51).wallHp,3510);
  assert.equal(stageInfo(51).special,'striker');
  assert.equal(stageInfo(51).elite,'stubborn');
});

test('M3 shield consumes three positive pre-curtain hits only, then passes damage in full',()=>{
  const battle=start(campaign(2,'shield'));
  const initial=battle.activeTargets[0];
  assert.equal(initial.curtainLayers,3);
  assert.equal(strike(battle,initial,'zero',0).naturalCurtain,false);
  const damage=[1,2,3,4].map(i=>strike(battle,initial,'hit'+i,20).hpLoss);
  assert.deepEqual(damage,[9,9,9,18]);
  assert.equal(battle.activeTargets[0].curtainLayers,0);
});

test('M3 revival survives a suspend, never rewards the first death and rejects old locks',()=>{
  const engine=campaign(7,'reviver');
  const battle=start(engine);
  const before=battle.activeTargets[0];
  const hit=strike(battle,before,'first',1000);
  assert.equal(hit.downed,true);
  assert.equal(hit.rewardGold,0);
  engine.advance(1.4);
  assert.equal(battle.activeTargets[0].downed,true);
  assert.equal(battle.session.totals.kills,0);
  engine.handle('visibility',{visible:false});
  engine.handle('visibility',{visible:true});
  engine.handle('resume');
  engine.advance(.1);
  const after=engine.battle.activeTargets[0];
  assert.equal(after.originalId,before.originalId);
  assert.notEqual(after.lifeSegmentId,before.lifeSegmentId);
  assert.equal(after.hp,87.5);
  assert.deepEqual(after.position,before.position);
  assert.equal(strike(engine.battle,before,'stale',1000).accepted,false);
  assert.equal(strike(engine.battle,after,'final',1000).finalDeath,true);
  assert.deepEqual(engine.battle.save().ledger.rewards.map(r=>r.originalId),[after.originalId]);
});
