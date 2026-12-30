// Logic / visuals. Exercise the real display model with in-memory sprite and audio sinks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
const assets=new URL('../../src/creator/assets/',import.meta.url);
const hooks=registerHooks({resolve(name,ctx,next){
    if(ctx.parentURL?.startsWith(assets.href)&&name==='./BattleHeader')name+='.ts';
    return next(name,ctx);
},load(url,ctx,next){
    if(url!==assets.href+'ReelFlight.ts')return next(url,ctx);
    // Creator scripts use constructor parameter properties, which require transform mode.
    const source=stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'});
    return {source,format:'module',shortCircuit:true};
}});
const {ReelFlight}=await import(new URL('ReelFlight.ts',assets)).finally(()=>hooks.deregister());
function fixture(){
    const frames=[],sounds=[];
    const pool={draw(...args){frames.push(args);},end(){}};
    const view=new ReelFlight(pool,pool,{strike(i,t){sounds.push([i,t]);},approach(god,t){sounds.push([god,t]);}});
    const target={position:{x:50,y:40},lifeSegmentId:'first'};
    const field=new Map(),actors=new Map([['enemy',target]]);
    const fire=(id,enemy='enemy')=>{
        view.launch(id,3,'ice',0,'unit');
        if(enemy==='other')actors.set(enemy,{position:{x:70,y:40},lifeSegmentId:'other-life'});
        field.set(id,{lock:{originalId:enemy,lifeSegmentId:actors.get(enemy).lifeSegmentId},speed:100});
        return {id,kind:'ice',bornAt:0,facing:{x:0,y:1},position:{x:50,y:20}};
    };
    const render=(now,projectiles=[],zones=[])=>{
        frames.length=0;
        view.sync({now,projectiles,zones,roster:{units:[]}},field,actors);
        view.draw(now,844,false);
        return frames.filter(([key])=>key==='reel_head_ice');
    };
    return {render,fire,sounds,frames,view};
}
test('a projectile approaching contact plays one lead and its curved trail uses three spans',()=>{
    const {fire,render,sounds,frames}=fixture(),ice=fire('a');
    ice.position.y=2;render(.02,[ice]);
    assert.deepEqual(sounds,[]);
    ice.position.y=20;render(.2,[ice]);render(.2,[ice]);
    assert.deepEqual(sounds,[['ice',.2]]);
    const ribbon=frames.filter(([name])=>!name.includes('head'));
    assert.deepEqual(ribbon.map(([k])=>k),['reel_tail_ice','reel_ribbon_ice','reel_trail_ice']);
    assert.notEqual(ribbon[0][6],ribbon[2][6]);
});
test('piercing ice starts the second segment at first contact, never at the hand',()=>{
    const {fire,render}=fixture(),ice=fire('a');
    render(.2,[ice]);
    const [head]=render(.4,[{...ice,kind:'ice_continuation',position:{x:50,y:40},bornAt:.4,direction:{x:1,y:0}}]);
    assert.equal(head[2],185);
    assert.equal(head[3],844-300-4.24*40-20);
    assert.ok(Math.abs(head[6])<1e-6);
});
test('dual attacks split into distinct arcs and finish at their own enemies',()=>{
    const {fire,render}=fixture(),shots=[fire('a'),fire('b','other')];
    shots[1].position.x=60;
    const [a,b]=render(.2,shots);
    assert.ok(Math.abs(a[2]-b[2])>50);
    shots.forEach(s=>s.position.y=40);
    shots[1].position.x=70;
    const [c,d]=render(.4,shots);
    assert.ok(Math.abs(c[2]-(28+3.14*50))<.01);
    assert.ok(Math.abs(d[2]-(28+3.14*70))<.01);
    assert.ok(Math.abs(c[3]-d[3])<.01);
});
test('removing a zone at its final strike keeps the third transient once and clears on reset',()=>{
    const {render,sounds,view,frames}=fixture();
    const z={kind:'thunder',id:'storm',center:{x:50,y:35},strikeTimes:[.4,.9,1.4]};
    for(const t of [0,.401,.401,.95,1.39])render(t,[],[z]);
    render(1.401);render(1.42);
    assert.deepEqual(sounds,[[0,.4],[1,.9],[2,1.4]]);
    assert.ok(frames.some(([key,i])=>key==='reel_bolt'&&i>=24));
    view.reset();render(0);
    assert.deepEqual(frames,[]);
});
