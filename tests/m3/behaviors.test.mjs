// Deterministic probes use the generated production module, not a second simulation.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

function fixture(type,passive=[],seed=11){
    let n=0;
    const engine=createEngine(seed,'live',{stage:1,identity:()=>String(++n),training:()=>({}),clock:()=>1700000000000});
    // Put a boss in the first ordinary spawn slot for short isolated probes.
    // The actor table (including Boss AI, resistances and immunity) remains unchanged.
    engine.data.config.enemies[type].boss=false;
    const wave=engine.data.config.waves[0].batches[0];
    wave.enemies[0]=type;
    if(type==='healer'){
        wave.enemies[1]='marcher';
        wave.entries[1]={...wave.entries[0],x:wave.entries[0].x+1};
    }
    engine.market.shop.inventory=()=>({active:[],passive});
    assert.ok(engine.handle('start',{preference:'wind'}).accepted);
    const b=engine.battle,a=b.actors,t=b.activeTargets[0],id=t.originalId;
    return {engine,b,a,id,e:a.enemies.get(id),t,s:a.config.enemies[type]};
}
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);

test('charger: enters warning, pauses under freeze, resumes then stops short on displacement',()=>{
    const {a,id,e,s}=fixture('charger');
    e.position.y=s.dash_max;
    a.collectEvents(0,{phase:'enemy-start'});
    assert.ok(e.dash?.warning);
    const controlState=()=>({freezeUntil:1});
    a.advanceTo(1,{controlState});
    a.collectEvents(1,{phase:'boundary'});
    assert.ok(e.dash.warning);
    a.advanceTo(1+s.dash_windup);
    a.collectEvents(a.now,{phase:'boundary'});
    assert.ok(!e.dash.warning);
    a.advanceTo(a.now+.5);
    close(e.position.y,s.dash_max-s.dash_speed*.5);
    assert.ok(a.applyDisplacement({id,vector:{x:0,y:1},duration:0}));
    a.collectEvents(a.now,{phase:'enemy-start'});
    assert.equal(e.dash,null);
    assert.equal(e.dashReady,null);
});
test('raider: first and second warning are separated by the configured action cooldown',()=>{
    const {a,e,s,id}=fixture('raider');
    a.advanceTo(s.dash_cooldown);
    a.collectEvents(a.now,{phase:'enemy-start'});
    assert.ok(e.dash.warning);
    assert.ok(a.applyDisplacement({id,vector:{x:0,y:1},duration:0,pull:true}));
    a.collectEvents(a.now,{phase:'enemy-start'});
    assert.equal(e.dash,null);
    a.advanceTo(2*s.dash_cooldown);
    a.collectEvents(a.now,{phase:'enemy-start'});
    assert.ok(e.dash.warning);
});
test('weaver rests, then bounds six sideways and four forward on alternating sides every 1.24226 seconds',()=>{
    const {b,e}=fixture('weaver');
    const interval=1.242259987499883;
    const first=e.hop.side;
    let start={...e.position};
    for(let i=1;i<=4;i++){
        close(e.hop.rest,interval*.46);
        b.advanceTo((i-1)*interval+.53);
        assert.ok(e.hop.grounded);
        assert.deepEqual(e.position,start);
        b.advanceTo(i*interval+.001);
        assert.equal(e.waypoint,i);
        assert.ok(e.hop.grounded);
        close(e.position.x-start.x,6*first*(i%2?1:-1));
        close(start.y-e.position.y,4);
        close(e.hop.until-e.hop.rest,i*interval);
        start={...e.position};
    }
});
test('weaver preserves a full hop at a fractional spawn and scales a short wall hop proportionally',()=>{
    const {a}=fixture('weaver');
    const originalId='probe-fraction';
    // 8.05 - 2.05 is just over six in binary floating point.
    a.spawnEnemy({originalId,birthOrder:100,alive:true,position:{x:2.05,y:100}},'weaver');
    a.spawnEnemy({originalId:'probe-short',birthOrder:101,alive:true,position:{x:50,y:1}},'weaver');
    a.collectEvents(a.now,{phase:'enemy-start'});
    const actor=a.enemies.get(originalId);
    close(actor.hop.goal.x,8.05);
    close(actor.hop.goal.y,96);
    assert.deepEqual(actor.hop.goal,actor.path[0]);
    const short=a.enemies.get('probe-short').hop;
    close(Math.abs(short.goal.x-50),1.5);
    close(short.goal.y,0);
    close(short.rest,actor.hop.rest/4);
    close(short.length/short.airSpeed,actor.hop.length/actor.hop.airSpeed/4);
});
test('weaver pauses at takeoff, travels one full diagonal and saves midair',()=>{
    const {b,e,s}=fixture('weaver');
    const x=e.position.x,y=e.position.y;
    b.advanceTo(.1);
    close(e.position.y,y);
    assert.ok(e.hop.grounded);
    const interval=Math.hypot(s.zigzag_side,s.zigzag_forward)/s.hop_speed;
    b.advanceTo(interval*(1+s.hop_ground_ratio)/2);
    // The scheduler may still be at the last simulation boundary before the request.
    const phase=(b.now/interval-s.hop_ground_ratio)/(1-s.hop_ground_ratio);
    close(e.hop.phase,phase);
    assert.equal(e.hop.grounded,false);
    close(e.position.y,y-s.zigzag_forward*phase);
    close(e.position.x,x+e.hop.side*s.zigzag_side*phase);
    const copy=b.constructor.restore(b.save());
    for(const runtime of [b,copy]){
        runtime.advanceTo(interval+.001);
        const actor=runtime.actors.enemies.get(e.id);
        assert.equal(actor.waypoint,1);
        assert.ok(actor.hop.grounded);
        close(actor.position.y,y-s.zigzag_forward);
        close(Math.abs(actor.position.x-x),s.zigzag_side);
        runtime.advanceTo(3.7*interval);
    }
    assert.deepEqual(copy.actors.snapshot(),b.actors.snapshot());
});
test('weaver selects the first side by seed and birth order, then alternates even near the boundary',()=>{
    const {e,a,s}=fixture('weaver');
    assert.deepEqual(e.path,fixture('weaver').e.path);
    // Two first-side options only. Different seeds may legitimately agree.
    const seeded=[11,12,13,14].map(seed=>fixture('weaver',[],seed).e.hop.side);
    assert.deepEqual(new Set(seeded),new Set([-1,1]));
    const {min_x,max_x,wall_y}=a.config.world;
    const center=(min_x+max_x)/2,sides=new Set();
    for(const [i,x] of [center,center,center,center,min_x,max_x].entries()){
        const other=a.spawnEnemy({originalId:'probe-'+i,position:{x,y:wall_y+13},birthOrder:i+100},'weaver');
        if(x===center)sides.add(Math.sign(other.path[0].x-x));
        let prev=other.position,last=0;
        for(const p of other.path){
            assert.ok(p.x>=min_x&&p.x<=max_x&&p.y<prev.y&&p.y>=wall_y);
            close(Math.abs(p.x-prev.x),(prev.y-p.y)*s.zigzag_side/s.zigzag_forward);
            const sign=Math.sign(p.x-prev.x);
            if(last)assert.equal(sign,-last);
            last=sign;prev=p;
        }
        close(prev.y,wall_y);
        close(Math.abs(prev.x-other.path.at(-2).x),1.5);
    }
    assert.deepEqual(sides,new Set([-1,1]));
});
test('weaver can take damage near the apex without losing the selected landing',()=>{
    const {b,e,s}=fixture('weaver');
    const period=Math.hypot(s.zigzag_forward,s.zigzag_side)/s.hop_speed;
    b.advanceTo(period*(1+s.hop_ground_ratio)/2);
    assert.equal(e.hop.grounded,false);
    // The collision ledger samples movement at tick boundaries.
    assert.ok(4*e.hop.phase*(1-e.hop.phase)>.99);
    const target=b.activeTargets.find(t=>t.originalId===e.id);
    const hp=target.hp,goal={...e.hop.goal};
    b.hit({target,attackId:'apex',element:'fire',rawDamage:10,dailyDamage:true});
    assert.ok(b.activeTargets.find(t=>t.originalId===e.id).hp<hp);
    assert.deepEqual(e.hop.goal,goal);
    b.advanceTo(period+.001);
    close(e.position.y,goal.y);close(e.position.x,goal.x);
});
test('weaver freezing pauses a grounded or airborne hop without rerolling its landing',()=>{
    for(const [time,grounded] of [[.25,true],[.8,false]]){
        const {b,t,e}=fixture('weaver');
        b.advanceTo(time);
        assert.equal(e.hop.grounded,grounded);
        const before=structuredClone(e.hop),p={...e.position};
        b.elements.applyStatus({...t,kind:'freeze',duration:1.2,at:b.now});
        b.advanceTo(time+1);
        close(e.position.x,p.x);close(e.position.y,p.y);
        close(e.hop.phase,before.phase);
        assert.equal(e.hop.grounded,before.grounded);
        b.advanceTo(time+1.28);
        assert.deepEqual(e.hop.goal,before.goal);
        assert.ok(e.hop.phase>before.phase);
    }
});
test('weaver uses actual travel under slow and resumes the same hop after a prediction',()=>{
    const {b,a,e,s}=fixture('weaver');
    b.advanceTo(.8);
    assert.equal(e.hop.grounded,false);
    const from={...e.position},phase=e.hop.phase,at=b.now+.2;
    const controlState=()=>({slow:.6});
    const guess=a.predictPositions(at,{controlState}).find(m=>m.id===e.id);
    assert.equal(e.hop.phase,phase);
    a.advanceTo(at,{controlState});
    assert.deepEqual(e.position,guess.position);
    const delta=Math.hypot(e.position.x-from.x,e.position.y-from.y);
    close(delta,.2*s.hop_speed*.4/(1-s.hop_ground_ratio));
    close(e.hop.phase-phase,delta/e.hop.length);
});
test('weaver reconnects via short hops after a push, skipping passed points after a pull',()=>{
    const {b,t,e,s}=fixture('weaver');
    b.advanceTo(2);
    assert.equal(e.hop.grounded,false);
    const dest={...e.hop.goal},from={...e.position};
    assert.ok(b.displace(t,{x:0,y:4},.25));
    b.advanceTo(2.15);
    assert.equal(e.hop,null);
    b.advanceTo(2.26);
    assert.ok(e.hop.grounded);
    close(e.position.y,from.y+4);
    assert.ok(e.hop.goal.y>dest.y&&e.hop.goal.y<e.position.y);
    const maxLength=Math.hypot(s.zigzag_forward,s.zigzag_side);
    assert.ok(e.hop.length<=maxLength);
    assert.ok(e.position.y-e.hop.goal.y<=s.zigzag_forward);
    const verticalSpeed=s.hop_speed*s.zigzag_forward/maxLength;
    const arrival=b.now+(e.position.y-dest.y)/verticalSpeed;
    b.advanceTo(arrival+.001);
    assert.deepEqual(e.position,dest);
    assert.ok(b.displace(t,{x:0,y:-7},0,true));
    const y=e.position.y;
    b.advanceTo(arrival+.1);
    assert.equal(e.position.y,y);
    assert.ok(e.hop.goal.y<y&&e.path[e.waypoint-1].y>=y);
});
test('weaver pursues a pet at 3.6u/s then hops back to its original route without snapping',()=>{
    const {a,b,e,s}=fixture('weaver');
    b.advanceTo(.8);
    assert.equal(e.hop.grounded,false);
    const dest={...e.hop.goal},p={...e.position};
    const pet=a.summonPet({sourceId:'god',sourceX:p.x,level:1,attack:0});
    a.pets.get(pet.id).position={x:p.x,y:p.y-3.5};
    a.collectEvents(a.now,{phase:'claim'});
    assert.equal(e.ownerPetId,pet.id);
    assert.equal(e.hop,null);
    const start=b.now;
    b.advanceTo(.95);
    assert.equal(e.position.x,p.x);
    assert.equal(s.speed,3.6);
    close(p.y-e.position.y,(b.now-start)*s.speed);
    const stop={...e.position};
    a.damagePet({id:pet.id,damage:pet.hp});
    b.advanceTo(1.05);
    assert.equal(e.ownerPetId,null);
    assert.deepEqual(e.position,stop);
    assert.deepEqual(e.hop.goal,dest);
    assert.ok(e.hop.grounded);
    // Chasing forward left less Y than the original diagonal. The sideward
    // return must still consume the whole remaining path at the hop rate.
    const arrival=e.hop.until-e.hop.rest+Math.hypot(stop.x-dest.x,stop.y-dest.y)/s.hop_speed;
    b.advanceTo(arrival-.04);
    assert.equal(e.hop.grounded,false);
    assert.ok(e.position.y>dest.y);
    b.advanceTo(arrival+.001);
    assert.deepEqual(e.position,dest);
    assert.equal(e.waypoint,1);
    assert.ok(e.hop.grounded);
});
test('weaver covers 100 units in 25 bounds at the original wall arrival time before winding up',()=>{
    const {b,e,a,s}=fixture('weaver');
    const time=a._wallDistance(e)*Math.hypot(s.zigzag_forward,s.zigzag_side)/(s.zigzag_forward*s.hop_speed);
    close(time,31.056499687497055);
    assert.equal(e.path.length,25);
    b.advanceTo(time-.03);
    assert.ok(a._wallDistance(e)>0&&e.hop&&!e.windup);
    b.advanceTo(time+.001);
    assert.equal(a._wallDistance(e),0);
    assert.equal(e.waypoint,e.path.length);
    assert.equal(e.hop,null);
    close(e.windup.due,time+s.windup);
});
test('weaver pushed six units off the wall takes two three-unit bounds to return at the same forward speed',()=>{
    const {b,e,a,s,t}=fixture('weaver');
    const period=Math.hypot(s.zigzag_forward,s.zigzag_side)/s.hop_speed;
    b.advanceTo(a._wallDistance(e)*period/s.zigzag_forward+.001);
    assert.equal(a._wallDistance(e),0);
    // The current attack resolves before the return can start.
    const start=b.now+(e.windup.due-e.clock);
    assert.ok(b.displace(t,{x:0,y:6},.25));
    b.advanceTo(start+.1);
    close(a._wallDistance(e),6);
    assert.ok(e.hop.grounded);
    const shortPeriod=period*3/s.zigzag_forward;
    b.advanceTo(start+shortPeriod+.001);
    close(a._wallDistance(e),3);
    assert.ok(e.hop.grounded);
    b.advanceTo(start+2*shortPeriod-.03);
    assert.ok(a._wallDistance(e)>0);
    b.advanceTo(start+2*shortPeriod+.001);
    assert.equal(a._wallDistance(e),0);
    assert.equal(e.hop,null);
});
test('striker: a legal push consumes the original windup without refreshing readyAt',()=>{
    const {a,e,id,s}=fixture('striker');
    e.position.y=0;
    a.collectEvents(0,{phase:'enemy-start'});
    assert.equal(e.windup.due,s.windup);
    assert.equal(a.applyDisplacement({id,vector:{x:0,y:-1},duration:0}),false);
    assert.ok(e.windup);
    assert.ok(a.applyDisplacement({id,vector:{x:0,y:1},duration:0}));
    assert.equal(e.windup,null);
    assert.equal(e.readyAt,s.interval);
});
test('steady only shortens pushes and recoil only accelerates once per cooldown',()=>{
    const {a,e,id}=fixture('steady');
    e.position.y=50;
    a.applyDisplacement({id,vector:{x:0,y:4},duration:0});
    close(e.position.y,52);
    a.applyDisplacement({id,vector:{x:0,y:4},duration:0,pull:true});
    close(e.position.y,56);
    const r=fixture('recoil');r.e.position.y=50;
    const push=pull=>r.a.applyDisplacement({id:r.id,vector:{x:0,y:1},duration:0,pull});
    push(true);assert.equal(r.e.recoilUntil,undefined);
    push(false);
    r.a.advanceTo(.2);
    close(r.e.position.y,52-.2*1.25*r.s.speed);
    push(false);
    assert.equal(r.e.recoilUntil,r.s.recoil_duration);
});
test('stubborn halves the new freeze only; shifting to flame proceeds despite freeze',()=>{
    const {b,t}=fixture('stubborn');
    b.elements.applyStatus({...t,kind:'freeze',duration:1.2,at:0});
    close(b.elements.stateFor(t.originalId,0).freeze.expiresAt,.6);
    const z=fixture('shifter');
    z.b.elements.applyStatus({...z.t,kind:'freeze',duration:8,at:0});
    z.b.advanceTo(5.5);
    assert.ok(z.engine.frame().enemies[0].shiftWarning);
    assert.equal(z.b.activeTargets[0].resistances.water,.6);
    z.b.advanceTo(6);
    assert.ok(z.engine.frame().enemies[0].shifted);
    assert.ok(!z.engine.frame().enemies[0].shiftWarning);
    assert.equal(z.b.activeTargets[0].resistances.fire,.6);
    assert.equal(z.b.activeTargets[0].resistances.water,0);
    close(z.e.clock,0);
});
test('siege rejects a new freeze or push only in the final armored interval',()=>{
    const {a,b,e,s,id}=fixture('siege');
    e.position.y=0;
    a.collectEvents(0,{phase:'enemy-start'});
    assert.ok(!b.activeTargets[0].superArmor);
    b.advanceTo(s.windup-s.armor_final);
    assert.ok(b.activeTargets[0].superArmor);
    const freeze=b.elements.applyStatus({...b.activeTargets[0],kind:'freeze',duration:1.2,at:b.now});
    assert.equal(freeze.accepted,false);
    assert.equal(a.applyDisplacement({id,vector:{x:0,y:1},duration:0}),false);
    b.advanceTo(s.windup+.05);
    assert.ok(!b.activeTargets[0].superArmor);
});
test('magma-frost enters neutral armor then flips its fire/ice resistances',()=>{
    const {b,e,s}=fixture('magma_frost');
    b.advanceTo(s.armor_duration);
    const y=e.position.y;
    assert.ok(b.activeTargets[0].superArmor);
    close(b.activeTargets[0].resistances.fire,s.armor_normal);
    b.advanceTo(s.armor_duration+s.armor_turn);
    close(e.position.y,y);
    close(b.activeTargets[0].resistances.ice,s.armor_high);
    close(b.activeTargets[0].resistances.fire,s.armor_low);
});
test('tide thunder requires the stop line and exposure starts at launch only',()=>{
    const {b,a,id,e,s}=fixture('tide_thunder');
    e.position.y=s.wall_stop;
    a.collectEvents(0,{phase:'boundary'});
    a.collectEvents(0,{phase:'enemy-start'});
    assert.ok(e.windup);
    b.advanceTo(s.windup+.001);
    close(b.activeTargets[0].resistances.fire,s.expose_resist);
    a.applyDisplacement({id,vector:{x:0,y:12},duration:0});
    a.collectEvents(a.now,{phase:'boundary'});
    assert.ok(e.returning);
    b.advanceTo(s.windup+s.expose_duration+.05);
    close(b.activeTargets[0].resistances.fire,.2);
});
test('healer uses ledger health and P12 reduces actual recovery instead of the deficit',()=>{
    for(const [items,expected] of [[[],12],[['P12'],8.4]]){
        const {b,e}=fixture('healer',items);
        const target=b.activeTargets[1];
        assert.ok(target);
        b.hit({target,attackId:'wound',element:'fire',rawDamage:60,dailyDamage:true});
        const hp=b.activeTargets[1].hp;
        b.advanceTo(6.2);
        assert.ok(e.healCast);
        b.advanceTo(6.81);
        assert.equal(e.healsLeft,2);
        close(b.activeTargets[1].hp,hp+expected);
        close(b.activeTargets[1].healed,expected);
    }
});
test('healer: real displacement cancels the pending cast while preserving the original charge and cooldown',()=>{
    const {b,e,id,s,a}=fixture('healer');
    b.hit({target:b.activeTargets[1],attackId:'wound',element:'fire',rawDamage:60,dailyDamage:true});
    const hp=b.activeTargets[1].hp;
    b.advanceTo(6.2);
    assert.ok(e.healCast);
    assert.ok(a.applyDisplacement({id,vector:{x:0,y:1},duration:.2}));
    assert.equal(e.healCast,null);
    assert.equal(e.healsLeft,s.heal_uses-1);
    assert.equal(e.healAt,s.heal_start+s.heal_cooldown);
    b.advanceTo(6.81);
    close(b.activeTargets[1].hp,hp);
});
test('healer: cap applies after previous healing, including across a snapshot and a reduced last grant',()=>{
    const {b,s}=fixture('healer');
    const t=b.activeTargets[1];
    b.hit({target:t,attackId:'wound',element:'fire',rawDamage:60,dailyDamage:true});
    const heal=(runtime,n,factor)=>runtime.session.healCombatTarget(t.originalId,t.lifeSegmentId,n,s.heal_limit,factor);
    close(heal(b,12,1),12);
    close(heal(b,8,1),8);
    const copy=b.constructor.restore(b.save());
    close(heal(copy,12,.7),2.8);
    close(heal(copy,12,1),1.2);
    close(heal(copy,12,1),0);
    close(copy.activeTargets[1].healed,24);
});
