// M3-B1. Both compilations must execute identical rules before a replay may settle.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../src/creator/assets/CombatCore.ts';
import * as server from '../../src/server/ReplayCore.mjs';
import table from '../../data/m3_campaign.json' with {type:'json'};

function engine(module,stage){
    let serial=0;
    return module.createEngine(37,'live',{stage,clock:()=>1700000000000,
        identity:()=>String(++serial),training:()=>({}),externalAds:true});
}

test('B1 Node and Creator compile the same rules and stage inputs through the first loop',()=>{
    assert.equal(server.rulesVersion,client.rulesVersion);
    for(let i=1;i<=51;i++)assert.deepEqual(engine(server,i).data,engine(client,i).data);
});

test('B1 Node and Creator agree on all 24 first actors, commands, clocks and combat snapshots',()=>{
    function sample(module,id){
        const e=engine(module,1);
        const wave=e.data.config.waves[0];
        if(table.enemies[id].kind==='boss'){
            e.data.config.waves.find(w=>w.boss).boss=null;
            wave.boss=id;
        }
        else wave.batches[0].enemies[0]=id;
        assert.ok(e.handle('start',{preference:'thunder'}).accepted);
        assert.ok(e.battle.activeTargets.some(actor=>actor.type===id));
        assert.ok(e.handle('summon').accepted);
        e.advance(1.25);
        assert.ok(e.handle('pause').accepted);
        assert.equal(e.advance(2),false);
        assert.ok(e.handle('resume').accepted);
        e.advance(6);
        return {frame:e.frame(),snapshot:e.battle.save()};
    }
    for(const id of Object.keys(table.enemies))assert.deepEqual(sample(server,id),sample(client,id),id);
});
