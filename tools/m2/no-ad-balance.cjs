// node tools/m2/no-ad-balance.cjs [seed count per preference]
// M2.10 headless sanity run. Same 0.75s single-card policy as revised-run.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Worker,isMainThread,parentPort,workerData} = require('node:worker_threads');
const {createHash} = require('node:crypto');
const source = path.resolve(__dirname,'../../src/creator/assets/CombatCore.ts');
const profile = path.resolve(__dirname,'../../src/creator/assets/Progress.ts');
const report = path.resolve(__dirname,'../../production/technical/m210-2026-12-16/qa/no-ad-balance.json');
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const hash = () => ({core:sha256(source), progress:sha256(profile), policy:sha256(__filename)});
function choose(frame) {
    const order = ['thunder_core_1','thunder_core_2','wind_core_1','fire_core_1','thunder_5','thunder_dual',
        'thunder_7','ice_core_1','wind_multi','water_core_1','fire_core_2','wind_core_2','ice_core_2',
        'fire_dual','wind_enlarge','ice_dual','water_core_2','team_critical','ice_pierce',
        'fire_speed','wind_attack','fire_attack','ice_attack'];
    const score = id => order.indexOf(id) + (id==='team_critical' ||
        frame.roster.units.some(unit=>id.startsWith(unit.god+'_')) ? 0 : 25);
    return frame.choice.candidates.map(card=>card.id).sort((a,b)=>score(a)-score(b))[0];
}

function play(seed, preference) {
    const engine = require(source).createEngine(seed);
    const decisions = [], waves = [], automatic_slots = [], samples = [];
    let frame, merges = 0;
    function send(op, payload, tuple) {
        const result = engine.handle(op,payload);
        assert.ok(result.accepted, [frame?.now, op, result.reason].join(' '));
        frame = result.frame;
        if (tuple) decisions.push([frame.now,...tuple]);
        if (result.autoOpened) automatic_slots.push([frame.now,result.capacityBefore,result.capacityAfter]);
    }
    send('start',{preference});
    for (let t=0; t<=600; t+=.75) {
        engine.battle.advanceTo(t);
        frame = engine.frame();
        const r = frame.roster;
        assert.ok(!r.expansionUsed && r.capacity <= 14 && r.units.length <= r.capacity);
        if (waves.length < frame.wave.index) {
            waves.push(frame.now);
            assert.ok(!r.expansionUsed);
        }
        if (frame.phase==='result') break;
        if (frame.wave.index===5 && t%3===0) samples.push([t,frame.enemies.length,frame.enemies.find(e=>e.boss)?.position.y??null]);
        if (frame.pendingChoices) {
            send('openChoices',{},['open-choice']);
            const choiceId = frame.choice.id, cardId = choose(frame);
            assert.ok(cardId);
            send('choice',{choiceId,action:{op:'select',cardId}},['select-card',cardId]);
            send('choice',{choiceId,action:{op:'confirm'}},['confirm-card',cardId]);
        } else if (frame.coins >= r.nextCost && r.units.length<r.capacity) {
            send('summon',{},['summon']);
        } else if (r.units.length>=r.capacity-1) {
            const units = [...r.units].sort((a,b)=>a.tier-b.tier);
            const a = units.find(u=>u.tier<5&&units.some(v=>u.god===v.god&&u.tier===v.tier&&u.id!==v.id));
            if (!a) continue;
            const b = units.find(v=>a.god===v.god&&a.tier===v.tier&&a.id!==v.id);
            send('merge',{sourceId:a.id,targetId:b.id,sourceSlot:a.slot,targetSlot:b.slot},['merge',a.id,b.id]);
            merges++;
        }
    }
    assert.equal(frame.phase,'result');
    const summary = {seed, preference, outcome:frame.result.outcome, time:frame.now,
        wall_hp:frame.wall.hp, kills:frame.kills, summons:frame.roster.summonCount, merges,
        cards:frame.progression.acquired, waves, automatic_slots, samples};
    assert.equal(summary.cards.length,decisions.filter(d=>d[1]==='confirm-card').length);
    return {seed, preference, outcome:summary.outcome, seconds:summary.time, wave:frame.wave.index, wall_hp:summary.wall_hp, kills:summary.kills, summons:summary.summons, cards:summary.cards.length, capacity:frame.roster.capacity, automatic:automatic_slots.length};
}

function energyCheck() {
    const {Progress} = require(profile);
    const rules = require('../../data/m26_profile.json');
    assert.deepEqual(require(source).createEngine(1).data.profileRules, rules);
    const p = new Progress(rules,null,0), initial = p.energy;
    const {entry_cost, recovery_ms, energy_limit, natural_limit, ad_energy} = rules;
    assert.deepEqual([initial,entry_cost,recovery_ms,energy_limit,natural_limit,ad_energy],[30,5,360000,50,30,10]);
    const available = [initial];
    for(let i=0;i<initial/entry_cost;i++) {
        assert.ok(p.spend(0));
        available.push(p.energy);
    }
    const wait = entry_cost*recovery_ms;
    assert.equal(p.spend(wait-1),false);
    assert.equal(p.energy,entry_cost-1);
    assert.ok(p.spend(wait));
    assert.equal(p.energy,0);
    p.tick(wait + recovery_ms*energy_limit);
    assert.equal(p.energy,natural_limit);
    assert.ok(p.spend(wait + recovery_ms*energy_limit));
    assert.equal(p.energy,natural_limit-entry_cost);
    return {initial, entry_cost, recovery_ms, natural_limit, energy_limit, available, wait_from_empty_ms:wait, ad_grants:0};
}
function stats(rows) {
    const mean = key => Number((rows.reduce((s,row)=>s+row[key],0)/rows.length).toFixed(2));
    const range = key => [Math.min(...rows.map(r=>r[key])),mean(key),Math.max(...rows.map(r=>r[key]))];
    const wins=rows.filter(r=>r.outcome==='victory').length;
    return {n:rows.length,wins,win_pct:Math.round(wins*10000/rows.length)/100,cards:range('cards'),summons:range('summons'),capacity:range('capacity'),wall_hp:range('wall_hp'),automatic_count:rows.filter(r=>r.automatic>0).length};
}
async function run() {
    const inputs = hash(), energy=energyCheck();
    const size=Number(process.argv[2]||20);
    assert.ok(Number.isSafeInteger(size)&&size>0&&size<=500);
    const preferences=['wind','thunder','water','fire','ice'];
    const rows=(await Promise.all(preferences.map(preference=>new Promise((resolve,reject)=>{
        const worker=new Worker(__filename,{workerData:{preference,size}});
        worker.on('error',reject);
        worker.on('message',x=>{console.log(preference,stats(x)); resolve(x);});
    })))).flat();
    assert.equal(rows.length,size*preferences.length);
    assert.deepEqual(hash(),inputs);
    const total=stats(rows);
    const breakdown=Object.fromEntries(preferences.map(k=>[k,stats(rows.filter(row=>row.preference===k))]));
    const summary={inputs,energy,seeds:[1,size],step_seconds:0.75,fields:'cards, summons, capacity, wall_hp: [min,mean,max]; automatic_count: runs with automatic emergency expansion',total,breakdown,rows};
    fs.mkdirSync(path.dirname(report),{recursive:true});
    fs.writeFileSync(report,JSON.stringify(summary,null,2)+'\n');
    console.log('total',total);
}
if(isMainThread) run().catch(error=>{console.error(error);process.exitCode=1});
else parentPort.postMessage(Array.from({length:workerData.size},(_,i)=>play(i+1,workerData.preference)));
