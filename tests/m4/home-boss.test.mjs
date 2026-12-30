import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stageInfo} from '../../src/creator/assets/CombatCore.ts';
import campaign from '../../data/m3_campaign.json' with {type:'json'};
import atlas from '../../src/creator/assets/resources/play_ui.json' with {type:'json'};

test('each final wave has its own preloaded home portrait, including repeat stages',()=>{
    const cells=new Map();
    const layouts=[...campaign.stages,...campaign.repeat_stages];
    for(const [index,layout] of layouts.entries()){
        const boss=layout.waves.at(-1).boss;
        assert.equal(stageInfo(index+1).bosses.at(-1),boss);
        const key='boss_'+boss;
        const cell=atlas.icons[key];
        assert.ok(cell,'Missing home portrait '+key);
        const address=cell.slice(0,4).join(',');
        if(cells.has(address))assert.equal(cells.get(address),boss,'Two bosses share a portrait');
        cells.set(address,boss);
    }
    assert.equal(cells.size,3);
});
