// PROTOTYPE - NOT FOR PRODUCTION
// Numeric card copy is a presentation contract, not proof of combat balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cardValues} from '../../prototypes/five-gods-v2/adapter/card-values.mjs';
import {cardDescription} from '../../prototypes/five-gods-v2/ui/card-details.mjs';
import {BattleEngine} from '../../prototypes/five-gods-v2/adapter/engine.mjs';

const base=new URL('../../prototypes/five-gods-v2/data/',import.meta.url);
const data=Object.fromEntries(await Promise.all(Object.entries({config:'battle_config',runConfig:'run_config',cards:'cards',
  playerConfig:'player_combat',actorConfig:'actor_combat',runtimeConfig:'runtime_config'}).map(async([key,file])=>
  [key,JSON.parse(await readFile(new URL(`${file}.json`,base),'utf8'))])));
const card=id=>data.cards.cards.find(row=>row.id===id);
const describe=(id,player=data.playerConfig,actor=data.actorConfig)=>cardDescription({...card(id),stats:cardValues(card(id),player,actor)});

test('all twenty-three cards show only concise numeric benefits and necessary short conditions',()=>{
  const examples={wind_enlarge:/大小\+30%.*扩散范围扩大/s,wind_multi:/数量\+1.*伤害-25%/s,wind_attack:/攻击力\+30%/,
    thunder_5:/雷链目标\+2/,thunder_7:/雷链目标\+2/,thunder_dual:/多敌时.*数量\+1.*伤害-25%/s,
    fire_speed:/频率\+15%/,fire_dual:/数量\+1.*伤害-25%/s,fire_attack:/攻击力\+30%/,
    ice_pierce:/穿透1名.*首击75%/s,ice_attack:/攻击力\+30%/,ice_dual:/数量\+1.*伤害-25%/s,
    team_critical:/^全队暴击率 \+7 个百分点$/,
    wind_core_1:/每0\.5秒.*25%攻击力.*持续3秒/s,wind_core_2:/3→4秒.*范围扩大/s,
    thunder_core_1:/连续3击.*每击60%攻击力/s,thunder_core_2:/60%→80%攻击力.*范围扩大/s,
    water_core_1:/生命60.*每击60%召唤时攻击力/s,
    water_core_2:/60→75.*60%→75%召唤时攻击力.*最多继续3\.6秒.*不超原寿命/s,
    fire_core_1:/沿途每敌300%攻击力/,fire_core_2:/300%→400%攻击力.*范围扩大/s,
    ice_core_1:/沿途每敌250%攻击力/,ice_core_2:/250%→350%攻击力.*冰球与凤凰范围扩大/s};
  assert.equal(data.cards.cards.length,23);assert.equal(Object.keys(examples).length,23);
  for(const item of data.cards.cards){
    const values=cardValues(item,data.playerConfig,data.actorConfig),text=cardDescription({...item,stats:values});
    assert.ok(values,item.id);assert.ok(Object.values(values).every(n=>typeof n==='number'),item.id);
    assert.match(text,examples[item.id],item.id);assert.doesNotMatch(text,/NaN|undefined|暂未载入|固定扣血/,item.id);
    assert.ok(text.split('\n').length<=2,item.id);assert.doesNotMatch(text,/CD|半径|全宽|\d(?:\.\d+)?u|只伤1次|若已|未双|最高阶|邻敌|无其他加速/,item.id);
  }
  assert.equal(describe('fire_core_1'),'沿途每敌300%攻击力');
});

test('team critical copy converts runtime basis points into percentage points without inventing defaults',()=>{
  const player=structuredClone(data.playerConfig);
  player.critical={...player.critical,team_bonus_bp:625};
  assert.equal(describe('team_critical',player),'全队暴击率 +6.25 个百分点');
  delete player.critical;
  assert.equal(describe('team_critical',player),'数值暂未载入');
});

test('quantity damage reduction and attack frequency changes remain derived from runtime config',()=>{
  const player=structuredClone(data.playerConfig);
  player.normal_cards.fire_dual.coefficient=.4;player.normal_cards.fire_dual.projectiles=3;
  assert.match(describe('fire_dual',player),/数量\+2.*伤害-50%/s);
  assert.doesNotMatch(describe('fire_dual',player),/25%|60%攻击力|75%攻击力/);
  player.normal_cards.fire_speed.frequency_multiplier=1.25;
  assert.match(describe('fire_speed',player),/频率\+25%/);
});

test('pet descriptions follow ActorSystem values even when the duplicate player fields disagree',()=>{
  const player=structuredClone(data.playerConfig),actor=structuredClone(data.actorConfig);
  player.gods.water.core.levels.find(level=>level.level===2).hp=999;
  player.gods.water.core.levels.find(level=>level.level===2).coefficient=9;
  actor.pet.levels[2]={hp:90,attack_factor:.85};actor.pet.interval=2.5;actor.pet.tail_duration=2;
  player.gods.water.core.cooldown_s=23;
  const text=describe('water_core_2',player,actor);
  assert.match(text,/生命60→90.*60%→85%召唤时攻击力.*最多继续2秒.*不超原寿命/s);
  assert.doesNotMatch(text,/999|900%|2\.5秒|23秒/);
});

test('core upgrade numbers locate level identity instead of depending on array order',()=>{
  const player=structuredClone(data.playerConfig);
  player.gods.fire.core.levels.reverse();player.gods.fire.core.cooldown_s=13;
  player.gods.fire.core.levels.find(row=>row.level===2).coefficient=4.5;
  player.gods.fire.core.levels.find(row=>row.level===2).width_u=18;
  assert.match(describe('fire_core_2',player),/300%→450%攻击力.*范围扩大/s);
  assert.doesNotMatch(describe('fire_core_2',player),/10→18u|全宽/);
  assert.doesNotMatch(describe('fire_core_2',player),/13秒/);
  assert.match(describe('fire_core_1',player),/300%攻击力/);
});

test('missing, incomplete or invalid numeric data gives an explicit unavailable state without invented defaults',()=>{
  assert.equal(cardValues(card('fire_dual'),null,data.actorConfig),null);
  assert.equal(cardDescription(card('fire_dual')),'数值暂未载入');
  assert.equal(cardDescription({...card('fire_dual'),stats:{count:2,primary:NaN}}),'数值暂未载入');
  const player=structuredClone(data.playerConfig);delete player.gods.fire.core.levels[1].coefficient;
  assert.equal(cardValues(card('fire_core_2'),player,data.actorConfig),null);
  assert.equal(cardValues(card('water_core_1'),data.playerConfig,{}),null);
});

function choiceFixture(seed,coins=data.config.rules.initial_coins){
  const input=structuredClone(data);input.config.rules.original_enemy_count=2;input.config.rules.xp_per_original_enemy=21;
  input.config.rules.initial_coins=coins;
  input.config.enemies.marcher.health=1;
  input.config.waves=[{wave:1,boss:null,batches:[{at_s:0,enemies:['marcher']},{at_s:20,enemies:['marcher']}]}];
  let serial=0;const engine=new BattleEngine(input,{identity:()=>`card-values-${++serial}`,seed:()=>seed});
  engine.handle('start',{preference:'wind'});for(let n=0;n<3;n++)engine.handle('summon');engine.advance(3);
  assert.equal(engine.handle('openChoices').accepted,true);
  return engine;
}

test('real choice projection attaches compact numeric values from the executing runtime without mutating gameplay',()=>{
  const engine=choiceFixture(11);
  const saved=engine.battle.save(),frame=engine.frame();
  assert.ok(frame.choice.candidates.length>0);
  for(const candidate of frame.choice.candidates){
    assert.deepEqual(candidate.stats,cardValues(candidate,engine.battle.abilities.config,engine.battle.actors.config));
    assert.match(cardDescription(candidate),/\d/);assert.ok(JSON.stringify(candidate.stats).length<500);
  }
  assert.deepEqual(engine.battle.save(),saved);
});

test('confirming the displayed team bonus changes current, merged and newly summoned gods by exactly that amount',()=>{
  // Fixed seed offers the team card with water and two fire gods on the field.
  const engine=choiceFixture(5,200), choice=engine.frame().choice;
  const card=choice.candidates.find(c=>c.id==='team_critical');
  const choose=action=>engine.handle('choice',{choiceId:choice.id,action});
  const rate=god=>engine.battle.criticalProfile(god).criticalBp;
  assert.equal(cardDescription(card),'全队暴击率 +7 个百分点');
  assert.ok(choose({op:'select',cardId:card.id}).accepted);
  assert.equal(rate('fire'),300);
  assert.ok(choose({op:'confirm'}).accepted);
  assert.equal(choose({op:'confirm'}).accepted,false);
  const expected=300+card.stats.criticalBonusBp;
  assert.equal(rate('water'),expected);
  const [a,b]=engine.frame().roster.units.filter(u=>u.god==='fire');
  assert.ok(engine.handle('merge',{sourceId:a.id,sourceSlot:a.slot,targetId:b.id,targetSlot:b.slot}).accepted);
  const summon=engine.handle('summon');
  assert.ok(summon.accepted);
  assert.equal(summon.unit.god,'wind');
  engine.handle('visibility',{visible:false});
  engine.handle('visibility',{visible:true});
  assert.deepEqual(engine.frame().progression.acquired,['team_critical']);
  for(const unit of engine.frame().roster.units)assert.equal(rate(unit.god),expected);
});
