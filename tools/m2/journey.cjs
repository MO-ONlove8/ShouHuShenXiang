// Run node tools/m2/revised-run.cjs first, then node tools/m2/journey.cjs.
// Real offline Creator page. Only the battle clock, seed and first run's inputs
// are automated in the scene. All subsequent choices are browser touch events.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {run} = require('./play.cjs');
const {prepare, track} = require('./revised-run.cjs');

async function reload(p) {
    const ready = p.waitForEvent('console', {
        predicate: msg => msg.text().includes('M2_SCENE_READY'), timeout: 30000
    });
    await p.reload();
    await ready;
    const f = p.frames()[1];
    await f.evaluate(async () => {
        const cc = await System.import('cc');
        const component = cc.director.getScene().getChildByName('Canvas').getComponent('BattleEntry');
        window.inspectM2 = {cc, component, b:component.battle};
    });
    return f;
}

run(async (open, qa) => {
    const {p, f:initial, errors} = await open(390,844,2);
    let f = initial;
    const steps = {};
    const report = {
        scope:'Offline Chromium, 390x844 DPR 2. Controlled combat clock, first win replay, touch input and mock ads.',
        html_sha256:createHash('sha256').update(fs.readFileSync(new URL(p.url()))).digest('hex'),
        seed:track.seed, secondSeed:49, steps, images:[], errors, passed:false
    };
    const render = () => f.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    async function tap(x,y) {
        await p.touchscreen.tap(x,y);
        await render();
    }
    async function shot(name) {
        await render();
        const file = 'journey-' + name + '.png';
        await p.screenshot({path:path.join(qa,file)});
        report.images.push(file);
    }
    async function check(name,expected) {
        const state = await f.evaluate(() => {
            const {b} = window.inspectM2;
            const {phase,runId,result,kills,shop,reopened} = b.frame;
            const {energy,balance,chest,cleared,counts,preference,receipts} = b.local.profile.snapshot();
            return {
                phase,runId,outcome:result?.outcome,kills,reopened,warning:b.local.warning,
                energy,balance,chest,cleared,counts,preference,receipts,
                inventory:shop?.inventory,pending:shop?.pending,offer:shop?.offer,
                closed:shop?.closed,received:shop?.received
            };
        });
        steps[name]=state;
        console.log(name,state.phase,state.energy,state.balance);
        for (const [key,value] of Object.entries({warning:'',...expected}))
            assert.deepEqual(state[key],value,name + ' ' + key);
        assert.deepEqual(errors,[]);
        return state;
    }
    const fresh = {wind:0,thunder:0,water:0,fire:0,ice:0};
    const trained = {...fresh,wind:1};
    const empty = {active:[],passive:[]};
    const equipped = {active:['A02'],passive:[]};
    try {
        await check('new',{phase:'lobby',energy:30,balance:50,chest:false,cleared:false,
            counts:fresh,preference:'wind',receipts:[],pending:0,inventory:empty});
        await shot('home');
        await f.evaluate(prepare,track);
        report.first = await f.evaluate(() => window.advanceTrack(600));
        assert.equal(report.first.consumed,track.decisions.length);
        assert.equal(report.first.kills,252);
        const win = await check('first',{phase:'result',outcome:'victory',energy:25,balance:50,
            chest:true,cleared:true,pending:1,inventory:empty});
        const firstReceipt = [[win.runId,{kind:'first',amount:50}]];
        assert.deepEqual(win.receipts,firstReceipt);
        assert.equal(new Set(win.offer.counter).size,3);
        assert.equal(win.offer.unlocked,false);
        await shot('victory');

        // The locked shelf can be inspected, even when an item is also on the counter.
        await tap(153,424);
        await tap(299,721);
        await check('preview',{offer:win.offer,inventory:empty});
        await tap(193,346);
        await shot('passive');
        assert.equal(await f.evaluate(()=>window.inspectM2.b.shop.selected),'','Hidden shelf item remains selected');
        await tap(88,346);
        await tap(153,424);
        await tap(131,721);
        const ad = await check('ad',{inventory:empty});
        assert.equal(ad.offer.attempt.status,'pending');
        await shot('mock-ad');
        await tap(195,578);
        await check('cancel',{offer:win.offer,inventory:empty});
        await tap(131,721);
        await tap(195,416);
        const unlocked = await check('unlocked',{inventory:empty,pending:1});
        assert.equal(unlocked.offer.unlocked,true);
        await tap(153,424);
        await shot('shelf');
        await tap(299,721);
        await check('claimed',{closed:'claimed',received:'A02',inventory:equipped,pending:0,
            chest:true,balance:50,receipts:firstReceipt});
        await shot('receipt');
        await tap(195,593);
        await check('home',{phase:'lobby',inventory:equipped,chest:true,balance:50});
        await shot('chest-ready');
        await tap(342,690);
        await shot('chest');
        await tap(195,497);
        await check('collected',{balance:100,chest:false,receipts:firstReceipt});
        await tap(293,802);
        await shot('growth');
        await tap(320,175);
        await check('trained',{balance:0,counts:trained});
        await tap(235,299);
        const saved = {phase:'lobby',energy:25,balance:0,chest:false,cleared:true,preference:'thunder',
            counts:trained,inventory:equipped,pending:0,receipts:firstReceipt};
        await check('preference',saved);
        await shot('trained');
        await tap(95,802);
        f = await reload(p);
        await check('reload',saved);
        await shot('restored');

        await f.evaluate(seed => {
            const {component,b} = window.inspectM2;
            component.ready=false;
            b.engine.seed=()=>seed;
        },report.secondSeed);
        await tap(195,690);
        const next = await check('second',{phase:'battle',energy:20,balance:0,counts:trained});
        assert.notEqual(next.runId,win.runId);
        report.combat = await f.evaluate(() => {
            const {b} = window.inspectM2;
            const battle=b.engine.battle, snapshot=battle.save();
            const wind=battle.criticalProfile('wind');
            return {counts:snapshot.trainingCounts,preference:snapshot.roster.preference,
                attack:b.engine.data.config.rules.base_attack+wind.attackBonus,windBp:wind.criticalBp,
                thunderBp:battle.criticalProfile('thunder').criticalBp,active:b.frame.daily.active.map(item=>item.id)};
        });
        assert.deepEqual(report.combat,{counts:trained,preference:'thunder',attack:11,
            windBp:305,thunderBp:300,active:['A02']});

        // Six summons without merging. This seed fields a trained wind unit,
        // clears two waves and falls naturally, exercising the replay loss reward.
        const advance = t => f.evaluate(time => {
            const {b} = window.inspectM2;
            b.engine.battle.advanceTo(time);
            b.refresh();
        },t);
        for (const time of [0,.75,1.5,21,25,39]) {
            await advance(time);
            await tap(341,584);
        }
        assert.equal(await f.evaluate(()=>window.inspectM2.b.frame.roster.summonCount),6);
        report.units=await f.evaluate(()=>{
            const {b}=window.inspectM2;
            return b.frame.roster.units.map(unit=>({
                god:unit.god,tier:unit.tier,
                attack:b.engine.battle.abilities._attack(unit,b.frame.now)
            }));
        });
        assert.ok(report.units.some(u=>u.god==='wind' && u.tier===1 && u.attack===11));
        assert.ok(report.units.some(u=>u.god==='thunder' && u.tier===1 && u.attack===10));
        await shot('second');
        await advance(600);
        const loss=await check('loss',{phase:'result',outcome:'defeat',energy:20,chest:false,
            inventory:equipped,pending:1});
        assert.ok(await f.evaluate(()=>window.inspectM2.b.frame.defeatReward>0),'First two waves did not clear');
        const amount=Math.max(1,Math.floor(5*loss.kills/(252*4)));
        const receipts=[...firstReceipt,[next.runId,{kind:'defeat',amount}]];
        assert.equal(loss.balance,amount);
        assert.deepEqual(loss.receipts,receipts);
        await shot('defeat');
        await tap(283,773);
        await check('deferred',{phase:'lobby',balance:amount,pending:1,inventory:equipped,receipts});
        await shot('deferred');
        f=await reload(p);
        await tap(195,507);
        await check('reopened',{phase:'result',reopened:true,offer:loss.offer,receipts,balance:amount});
        const free=loss.offer.counter[0];
        await tap(85,262);
        await tap(299,721);
        const inventory={active:['A02'],passive:[]};
        inventory[free.startsWith('A')?'active':'passive'].push(free);
        await check('free',{closed:'claimed',received:free,inventory,pending:0,receipts,balance:amount});
        await tap(195,593);
        await check('returned',{phase:'lobby',energy:20,inventory,pending:0,receipts,balance:amount,chest:false});
        await shot('returned');
        await tap(342,690);
        await tap(195,497);
        await check('chestCannotRepeat',{chest:false,balance:amount,receipts});
        await tap(335,308);
        await tap(85,44);
        await tap(195,497);
        await check('topUp',{phase:'lobby',energy:30,balance:amount,inventory,pending:0,receipts});
        assert.deepEqual(errors,[]);
        report.passed=true;
    } catch (error) {
        report.failure=error.stack;
        await shot('failure').catch(()=>{});
        throw error;
    } finally {
        fs.writeFileSync(path.join(qa,'journey.json'),JSON.stringify(report,null,2)+'\n');
    }
}).catch(error=>{console.error(error);process.exitCode=1;});
