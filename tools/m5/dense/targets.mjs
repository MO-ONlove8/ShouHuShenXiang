// Hand-built targeting cases using actual local client and independently built replay rules.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as base from '../../../production/technical/m506wx-2026-12-20/before/CombatCore.ts';
import * as oracle from '../../../src/server/ReplayCore.mjs';
const integrated=process.argv.includes('--integrated');
const trial=await import(integrated?'../../../production/technical/m506-integrated/overlay/CombatCore.ts':'../../../production/technical/m506-dense/overlay/CombatCore.ts');
import cpu from './cpu.cjs';
import {exported} from './scene.mjs';
import path from 'node:path';

function actors(module){
 const e=module.createEngine(40,'live',{stage:4,identity:()=> '1',clock:()=>1700000000000,training:()=>({})});
 assert.ok(e.handle('start',{preference:'water'}).accepted);
 return e.battle.actors;
}
function check(a){
 const enemy=(id,x,birthOrder,type='marcher')=>({id,lifeSegmentId:id+'-1',type,birthOrder,alive:true,position:{x,y:3}});
 const results={},cases=[
  ['retained','a',{},{}],['old life','b',{lifeSegmentId:'a-2'},{}],['dead','b',{alive:false},{}],
  ['missing','b',{},null],['downed','b',{},{downed:true}],['untargetable','b',{},{attackable:false}],
  ['gone','b',{},{inBattlefield:false}],['ledger dead','b',{},{status:'dead'}],
  ['new regular before boss','b',{type:'bulwark'},{}],
  ['boss winding up','a',{type:'bulwark'},{},{windup:{}}],
  ['boss cooling','a',{type:'bulwark'},{},{readyAt:11}],
  ['boss only','a',{type:'bulwark'},{},{},{type:'bulwark'}],
  ['distance tie','b',{position:{x:6,y:3}},{},{targetId:null}],
  ['empty',null,{alive:false},{},{},{alive:false}]
 ];
 for(const [label,expected,update,ledger,p={},other={}] of cases){
   const first=Object.assign(enemy('a',12,2),update),second=Object.assign(enemy('b',4,1),other);
   a.enemies=new Map([['a',first],['b',second]]);
   a.lastTargets=[{originalId:'b',alive:true,lifeSegmentId:'b-1'}];
   if(ledger)a.lastTargets.push({originalId:'a',alive:true,lifeSegmentId:first.lifeSegmentId,...ledger});
   const pet={position:{x:5,y:3},targetId:'a',targetLifeSegmentId:'a-1',readyAt:10,...p};
   const before=JSON.stringify([first,second,pet,a.lastTargets]);
   const chosen=a._petTarget(pet,10);
   assert.equal(chosen,expected?a.enemies.get(expected):null,label);
   assert.equal(JSON.stringify([first,second,pet,a.lastTargets]),before,label);
   results[label]=chosen?.id??null;
 }
 const old=enemy('same',7,1),pet={position:{x:5,y:3},targetId:'same',targetLifeSegmentId:'same-1',readyAt:10};
 a.enemies=new Map([['same',old]]);
 a.lastTargets=[{originalId:'same',alive:true,lifeSegmentId:'same-1'}];
 let scans=0;
 const scan=a._orderedEnemies;
 a._orderedEnemies=function(){scans++;return scan.call(this);};
 for(let i=0;i<100;i++)assert.equal(a._petTarget(pet,10),old);
 const validScans=scans;
 a.lastTargets[0].attackable=false;assert.equal(a._petTarget(pet,10),null);
 a.lastTargets[0].attackable=true;
 const fresh={...old};a.enemies.set('same',fresh);assert.equal(a._petTarget(pet,10),fresh);
 return {results,validScans};
}
const refs={base,oracle,trial,oldScene:await exported('m507wx-local'),newScene:await exported(integrated?'m506-integrated':'m506-dense')};
const report={};
for(const [name,module] of Object.entries(refs)){
 assert.equal(module.rulesVersion,base.rulesVersion);
 report[name]=check(actors(module));
 assert.deepEqual(report[name].results,report.base.results);
}
for(const key of ['base','oldScene'])assert.equal(report[key].validScans,100);
for(const key of ['trial','newScene'])assert.equal(report[key].validScans,0);
fs.writeFileSync(path.join(cpu.ev,integrated?'../m506-integrated':'','targeting.json'),JSON.stringify(report,null,2)+'\n');
console.log('PASS',Object.keys(report.base.results).length,'cases and same-tick replacement, 5 implementations. Full scans 100 -> 0.');
