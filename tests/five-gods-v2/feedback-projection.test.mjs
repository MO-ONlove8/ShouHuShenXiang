// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';

const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`../../prototypes/five-gods-v2/data/${file}.json`,import.meta.url),'utf8'))])));

test('a real overload remains visible when seven damaged enemies also enqueue hit flashes',()=>{
  // Arrange — crowded enemies and a baseline frame before actual elemental hits.
  const input=structuredClone(data);input.config.rules.original_enemy_count=7;input.config.enemies.marcher.health=1000000;
  input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:Array(7).fill('marcher')}]}];
  let id=0;const engine=new BattleEngine(input,{identity:()=>`projection-${++id}`,seed:()=>15});engine.handle('start',{preference:'fire'});
  const b=engine.battle;for(const t of b.targets)b.displace(t,{x:50-t.position.x,y:30-t.position.y},0);engine.frame();
  // Act — no fabricated trace or FX; runtime produces all damage and reaction entries.
  const target=b.targets[0];b.hit({attackId:'seed',element:'thunder',target,rawDamage:0,sourceId:'t',sourceAttack:20});
  b.hit({attackId:'trigger',element:'fire',target,rawDamage:0,sourceId:'f',sourceAttack:10});const frame=engine.frame();
  // Assert — presentation budget cannot evict the very reaction requested by this feedback.
  assert.equal(b.session.trace.filter(e=>e.kind==='overload-explosion').length,1);
  assert.ok(frame.fx.some(f=>f.kind==='overload'&&f.radius===2));assert.ok(frame.fx.length<=6);
  assert.equal(engine.frame().fx.filter(f=>f.kind==='overload').length,1,'reading a frame does not replay the trace');
});
