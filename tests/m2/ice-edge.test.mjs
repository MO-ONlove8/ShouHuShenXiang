import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

// A direct hit on a target whose centre has crossed the edge must not start
// a second trajectory from outside the playable field.
for(const [x,y,expected] of [[50,-1e-12,false],[101,80,false],[0,30,true],[50,50,true]]){
  test('ice piercing after first contact at '+[x,y],()=>{
    const e=createEngine(1);
    e.handle('start',{preference:'ice'});
    const f=e.battle.field;
    const shot={id:'shot',kind:'ice',sourceId:'unit:1',spawnOrder:1,bornAt:0,
      origin:{x:50,y:50},targetId:'enemy',lifeSegmentId:1,speed:10,facing:{x:0,y:-1}};
    f.addTracking(shot);
    const hit={projectileId:'shot',time:0,targetId:'enemy',lifeSegmentId:1,point:{x,y}};
    assert.ok(f.consumeContact({...hit,contact:hit}).accepted);
    const before=f.get('shot');
    const result=f.continueIce({projectileId:'shot',time:0,speed:10,halfWidth:0.6});
    assert.equal(result.accepted,expected);
    if(!expected)assert.deepEqual(f.get('shot'),before);
    else assert.equal(f.get('shot').mode,'cross_section');
    assert.deepEqual(f.get('shot').hitIds,['enemy']);
  });
}
