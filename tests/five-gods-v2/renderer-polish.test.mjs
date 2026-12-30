// PROTOTYPE - NOT FOR PRODUCTION
// Round 3 presentation mapping only; no gameplay state or hit resolution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleRenderer} from '../../prototypes/five-gods-v2/ui/renderer.mjs';

function drawAt(width,height){
  const calls=[],gradient={addColorStop(){}};
  const ctx=new Proxy({rect(...args){calls.push({kind:'clip',args});},createLinearGradient(){return gradient;}},
    {get:(target,key)=>key in target?target[key]:()=>{},set:(target,key,value)=>(target[key]=value,true)});
  const center={x:50,y:100};
  const frame={phase:'battle',world:{width:100,height:100},now:1,zones:[{center}],pets:[{position:center}],
    enemies:[{position:center}],projectiles:[{position:center}],fx:[{position:center}]};
  const renderer=Object.create(BattleRenderer.prototype);
  Object.assign(renderer,{canvas:{width:0,height:0,getBoundingClientRect:()=>({width,height})},ctx,
    getState:()=>({frame,settings:{reduceMotion:false,alternatePalette:false}})});
  for(const kind of ['zone','pet','enemy','projectile','effect','enemyIndicators'])renderer[kind]=(_,value)=>
    calls.push({kind,point:renderer.point(value.position??value.center)});
  globalThis.devicePixelRatio=1;
  const original=structuredClone(frame);renderer.draw();
  assert.deepEqual(frame,original,'presentation may not mutate its authoritative frame');
  return{renderer,calls};
}

test('a full-height world projects its top to eight pixels at supported portrait sizes',()=>{
  for(const [width,height]of [[360,404],[390,596],[430,684]]){
    const {renderer}=drawAt(width,height);
    const top=renderer.point({x:50,y:100}),bottom=renderer.point({x:50,y:0});
    assert.ok(Math.abs(top.x-width/2)<1e-10);
    assert.ok(Math.abs(bottom.x-width/2)<1e-10);
    assert.equal(top.y,8);assert.equal(bottom.y,height-8);
  }
});

test('all world layers share the reclaimed top region without a header clipping band',()=>{
  const {calls}=drawAt(390,596);
  assert.deepEqual(calls.find(call=>call.kind==='clip').args,[0,0,390,596]);
  for(const call of calls.filter(call=>call.point))assert.deepEqual(call.point,{x:195,y:8},call.kind);
});
