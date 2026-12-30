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
    return {render,fire,sounds,frames,view,field};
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
// The moving leading edge is the contact point of a 152 x 124 wind fan.
function fan(slot=3,quiet=false){
    const {view,frames,field,sounds}=fixture();
    const a={id:'fan',kind:'gust',bornAt:0,position:{x:50,y:0}};
    const target={lifeSegmentId:'alive',position:{x:50,y:80}};
    const actors=new Map([['enemy',target]]);
    field.set(a.id,{speed:160,lock:{originalId:'enemy',lifeSegmentId:'alive'}});
    view.launch(a.id,slot,'wind',0,'caster',true);
    const at=(t,live=true)=>{
        frames.length=0;
        a.position.y=160*t;
        view.sync({now:t,projectiles:live?[a]:[],zones:[],roster:{units:[]}},field,actors);
        view.draw(t,844,quiet);
        return frames.slice();
    };
    return {view,at,target,sounds,frames};
}
test('wind innate unfolds one sweeping crest with no basic projectile or straight ribbon',()=>{
    const {at}=fan();
    const samples=Array.from({length:15},(_,i)=>{
        const frames=at(.5*i/14);
        assert.deepEqual(frames.map(f=>f[0]),['reel_gust']);
        return frames[0];
    });
    const start=samples[0],middle=samples[7],end=samples.at(-1);
    assert.equal(start[1],0);assert.equal(end[1],13);
    assert.ok(start[4]<middle[4]&&middle[4]<end[4]&&end[4]>=.95);
    assert.ok(Math.abs(middle[2]-(start[2]+end[2])/2)>6);
    assert.ok(Math.abs(end[2]-185)<1e-6&&Math.abs(end[3]-(544-4.24*80-20))<1e-6);
    for(let i=1;i<samples.length;i++){
        assert.ok(samples[i][3]<samples[i-1][3]);
        assert.ok(samples[i][1]>=samples[i-1][1]);
    }
});
test('wind from either row clears all portraits, including diagonal and quiet casts',()=>{
    for(const slot of [0,6,7,13])for(const quiet of [false,true]){
        const {at,target}=fan(slot,quiet);
        target.position={x:slot%7?0:100,y:1};
        for(const t of [0,.02,.05,.1,.15,.2]){
            const [[key,frame,x,y,sx,sy,degrees,opacity]]=at(t);
            const angle=degrees*Math.PI/180;
            assert.equal(key,'reel_gust');
            assert.ok(Number.isFinite(x)&&Number.isFinite(frame));
            const bottom=y+76*sx*Math.abs(Math.sin(angle))+96*sy*Math.cos(angle);
            assert.ok(bottom<=844-155-21,'crest overlapped the roster');
            assert.ok(slot%7?degrees>0:degrees<0);
            if(quiet)assert.ok(opacity<.8);
        }
    }
});
test('wind cancels on lost lock and repeated samples never rewind or issue a second cue',()=>{
    const {at,frames,sounds,view,target}=fan();
    at(.35);frames.length=0;view.draw(.375,844,false);
    const held=frames.slice();
    assert.deepEqual(at(.35),held);
    target.lifeSegmentId='revived';
    assert.deepEqual(at(.4),[]);
    assert.deepEqual(at(.41,false),[]);
    assert.deepEqual(sounds,[['gust',.35]]);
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
for(const [kind,key,speed,extent] of [['fire_dragon','reel_dragon',40,407],['phoenix','reel_phoenix',25,174]]){
    for(const [edge,x,y] of [['left',-1,0],['right',1,0],['top',0,1],['corner',.6,.8]]){
        test(kind+' continues past '+edge+' at the same speed until its tail clears the viewport',()=>{
            const {render,sounds,frames,view,field}=fixture();
            const endAt=Math.min(x?50/Math.abs(x):Infinity,y?50/y:Infinity)/speed;
            const ray={id:'spell',kind,origin:{x:50,y:50},direction:{x,y},speed,bornAt:0,endAt,halfWidth:8};
            field.set(ray.id,ray);
            const sample=t=>{
                render(t,t<endAt?[ray]:[]);
                return frames.find(a=>a[0]===key);
            };
            const before=sample(endAt-.02);
            ray.endReason='boundary';
            const after=sample(endAt+.02);
            assert.ok(before&&after);
            assert.ok(Math.abs(after[2]-before[2]-.04*x*speed*3.14)<1e-6);
            assert.ok(Math.abs(after[3]-before[3]+.04*y*speed*4.24)<1e-6);
            const t=endAt+extent/(speed*Math.hypot(x*3.14,y*4.24));
            const tail=sample(t);
            assert.ok(tail,'tail should still be visible past the arena edge');
            assert.deepEqual(sample(t),tail,'frozen combat clock must not advance a fly-out');
            assert.equal(sample(t+5),undefined);
            assert.deepEqual(sounds,[]);
            view.reset();
        });
    }
}
test('reset and non-boundary cancellation both remove airborne skills and their charge overlay',()=>{
    const {render,frames,view,field}=fixture();
    const ray={id:'bird',kind:'phoenix',origin:{x:50,y:0},direction:{x:0,y:1},speed:25,
        bornAt:0,endAt:4,halfWidth:6,synergy:'thunder_phoenix'};
    field.set(ray.id,ray);
    render(1,[ray]);assert.ok(frames.some(a=>a[0]==='chargedWing'));
    render(1.05);assert.deepEqual(frames,[]);
    render(3.9,[ray]);ray.endReason='boundary';render(4.1);assert.equal(frames.length,2);
    view.reset();render(.1);assert.deepEqual(frames,[]);
});
test('a short outward shot that already crossed between samples still flies off the screen',()=>{
    const {render,frames,view,field}=fixture();
    const ray={id:'fast',kind:'fire_dragon',origin:{x:7,y:0},direction:{x:-1,y:0},
        bornAt:0,speed:40,endAt:.175,halfWidth:5,endReason:'boundary'};
    field.set(ray.id,ray);
    view.carrier(ray);render(.25);
    assert.equal(frames[0][0],'reel_dragon');
    assert.ok(Math.abs(frames[0][2]-(28-3*3.14))<1e-5);
    render(4);assert.deepEqual(frames,[]);
});
test('water boost uses only a small seat-corner mark even during the first frame and refresh',()=>{
    const {view,frames}=fixture();
    const show=(now,units,quiet=true)=>{
        frames.length=0;
        view.sync({now,roster:{units},projectiles:[],zones:[]},new Map(),new Map());
        view.draw(now,844,quiet);
        assert.ok(frames.every(a=>a[0]==='reel_bless'&&a[4]===1&&a[5]===1));
        return frames.map(a=>[a[2],a[3]]);
    };
    const team=[{id:'A',slot:0,buff:{expiresAt:12.4}},{id:'B',slot:9,buff:{expiresAt:12.4}},{id:'C',slot:4}];
    assert.deepEqual(show(10.1,team,false),[[21.5,676],[126.5,722]]);
    team[0].buff.expiresAt=12.7;
    assert.deepEqual(show(10.5,team),[[21.5,676],[126.5,722]]);
    assert.deepEqual(show(12.2,team.slice(1)),[[126.5,722]]);
    const merged=[{id:'joined',slot:9,buff:{expiresAt:12.7}},team[2]];
    assert.deepEqual(show(12.4,merged),[[126.5,722]]);
    view.reset();
    assert.deepEqual(show(12.5,merged),[[126.5,722]]);
    assert.deepEqual(show(12.7,merged),[]);
});
test('ice keeps its incoming tangent, height and full trail when the field changes to piercing',()=>{
    const {render,view,frames,field}=fixture();
    const len=Math.hypot(10,40),direction={x:10/len,y:40/len},contact={x:60,y:40};
    const lock={originalId:'enemy',lifeSegmentId:'first'};
    const shot={id:'cone',bornAt:0,kind:'ice',position:contact,facing:direction};
    view.launch(shot.id,3,'ice',0,'A',false,{x:50,y:0});
    field.set(shot.id,{speed:100,lock});
    // Align the target and source ray. The height is the victim's center, not its feet.
    const actors=new Map([['enemy',{position:contact,lifeSegmentId:'first'}]]);
    view.sync({now:.4,projectiles:[shot],zones:[],roster:{units:[]}},field,actors);
    view.draw(.4,844,false);
    const a=frames.find(([key])=>key==='reel_head_ice');
    field.set(shot.id,{speed:100,origin:contact});
    const continuation={...shot,kind:'ice_continuation',bornAt:.4,direction};
    const [b]=render(.4,[continuation]);
    assert.ok(Math.abs(b[6]-a[6])<1e-6);
    assert.deepEqual(b.slice(2,4),a.slice(2,4));
    assert.equal(frames.filter(([k])=>k!=='reel_head_ice').length,3);
    const [c]=render(.45,[continuation]);
    assert.ok(c[2]>b[2]&&c[3]<b[3]);
});
