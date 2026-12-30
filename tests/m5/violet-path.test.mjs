// Visual / logic. Intercept only the Creator sprite sink. The final case runs
// the actual combat clock and verifies that every hit has a single discharge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {createEngine} from '../../src/creator/assets/CombatCore.ts';

const assets=new URL('../../src/creator/assets/',import.meta.url);
const lightning=new URL('Lightning.ts',assets).href;
const header=new URL('BattleHeader.ts',assets).href;
const hooks=registerHooks({resolve(name,ctx,next){
    if(ctx.parentURL===lightning){
        if(name==='./BattleHeader')return {url:header,shortCircuit:true};
        if(name==='cc')return {url:'data:text/javascript,export class Node{}',shortCircuit:true};
        if(name==='./StageArt')return {url:'data:text/javascript,'+encodeURIComponent(`
            export class StageArt {}
            export class Piece {
                constructor(sink){this.sink=sink;sink.push(this);}
                put(...args){this.frame=args;}
                hide(){this.frame=null;}
            }`),shortCircuit:true};
    }
    return next(name,ctx);
},load(url,ctx,next){
    if(url!==lightning)return next(url,ctx);
    const source=stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'});
    return {source,format:'module',shortCircuit:true};
}});
const {Lightning}=await import(lightning).finally(()=>hooks.deregister());
const {handX,handY}=await import(header);
const h=844;
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
const worldX=x=>28+3.14*x;
const worldY=(y,boss=false)=>h-300-y*4.24-(boss?23:7);
function model(){
    const sprites=[],view=new Lightning(sprites,{});
    const targets=new Map(),field=new Map();
    const rods=key=>sprites.map(s=>s.frame).filter(f=>f?.[0]==='reel_'+key);
    const shot=(id,target,x,y)=>{
        field.set(id,{speed:240,pulseS:.25,lock:{originalId:target,lifeSegmentId:target+':1'}});
        return {id,kind:'thunder',position:{x,y}};
    };
    const target=(id,x,y,boss=false)=>targets.set(id,{position:{x,y},boss,lifeSegmentId:id+':1'});
    const sync=(now,projectiles=[],clock=now)=>{
        field.now=clock;
        view.sync({now,projectiles,roster:{units:[]}},field,targets,h);
    };
    return {view,sprites,rods,shot,target,sync};
}
test('a distant leader stretches, holds a moving lock, and cannot discharge on its own',()=>{
    const {view,rods,sync,target,shot}=model();
    const startX=handX(3,'thunder'),startY=handY(3,h,'thunder');
    target('a',50,96);
    view.start('first',3,h,0);
    sync(.05,[shot('first','a',50,96)],.04);
    const span=Math.min(.25*.65,Math.hypot(worldX(50)-startX,worldY(96)-startY)/3100);
    for(const time of [.05,.08,.12,.18,.20]){
        view.draw(time,false);
        const [head]=rods('leader'),[arc]=rods('arc');
        const u=Math.min(1,time/span);
        close(head[2],startX+(worldX(50)-startX)*u);
        close(head[3],startY+(worldY(96)-startY)*u);
        close(arc[2],startX);close(arc[3],startY);
        assert.equal(rods('contact').length,0);
    }
    const frozen=rods('leader');
    view.draw(.16,false);assert.deepEqual(rods('leader'),frozen);
    target('a',49,93);
    sync(.24,[shot('first','a',49,93)]);
    view.draw(.24,false);
    close(rods('leader')[0][2],worldX(49));
    close(rods('leader')[0][3],worldY(93));
    assert.equal(rods('contact').length,0);
    sync(.30);view.draw(.30,false);
    for(const key of ['arc','contact','leader'])assert.equal(rods(key).length,0);
});
test('retargeting starts at the confirmed hit and retains a four-frame overlapping arc',()=>{
    const {view,rods,sync,target,shot}=model();
    view.start('first',0,h,0);
    view.contact('first',worldX(25),worldY(70),.3);
    target('b',49,70);
    sync(.39,[shot('first','b',49,70)]);
    view.draw(.39,false);
    const arcs=rods('arc');
    assert.equal(arcs.length,2);
    assert.equal(arcs[0][1],8);
    assert.ok(arcs[0][7]>.85&&arcs[0][7]<arcs[1][7]);
    close(arcs[1][2],worldX(25));close(arcs[1][3],worldY(70));
    close(rods('leader')[0][2],worldX(49));
    assert.equal(rods('contact').length,1);
    // Two subsequent contacts can both arrive before the next display frame.
    view.contact('first',worldX(49),worldY(70),.4);
    view.contact('first',worldX(50),worldY(70),.405);
    sync(.41);view.draw(.41,false);
    assert.equal(rods('arc').length,1);
    assert.equal(rods('contact').length,3);
    assert.equal(rods('leader').length,0);
    sync(.58);view.draw(.58,false);assert.equal(rods('arc').length,0);
    sync(.79);view.draw(.79,false);assert.equal(rods('contact').length,0);
});
test('dual chains keep separate locks, discard a replaced target and clear on reset',()=>{
    const {view,rods,sprites,sync,target,shot}=model();
    target('left',10,82);target('right',90,82,true);
    const shots=[shot('one','left',30,41),shot('two','right',70,41)];
    view.start('one',3,h,0);view.start('two',3,h,0);
    sync(.19,shots);view.draw(.19,false);
    const heads=rods('leader');
    assert.equal(heads.length,2);assert.ok(heads[0][2]<heads[1][2]);
    assert.ok(heads[0][3]>heads[1][3]);
    target('left',10,82).get('left').lifeSegmentId='left:2';
    sync(.20,shots);view.draw(.20,true);
    assert.equal(rods('leader').length,1);
    assert.ok(rods('leader')[0][7]<heads[1][7]);
    assert.equal(rods('contact').length,0);
    view.reset();assert.ok(sprites.every(s=>!s.frame));
});
test('resuming mid-flight or mid-hop recovers the current segment without inventing a past hit',()=>{
    const {view,rods,target,shot}=model();
    const actors=target('enemy',50,96),q={...shot('bolt','enemy',50,48),bornAt:2};
    const f={now:2.2,projectiles:[q],roster:{units:[{id:'source',slot:3}]}};
    const live={sourceId:'source',pulseS:.25,speed:240,lock:{originalId:'enemy',lifeSegmentId:'enemy:1'}};
    const field={now:f.now,get:()=>live};
    view.sync(f,field,actors,h);view.draw(f.now,false);
    close(rods('leader')[0][3],worldY(96));
    view.reset();
    live.lastContact={time:2.1,targetId:'past',point:{x:50,y:48}};
    q.position.y=72;f.roster.units=[];
    view.sync(f,field,actors,h);view.draw(f.now,false);
    close(rods('arc')[0][3],worldY(48));
    close(rods('leader')[0][3],worldY(48)-(.1-1/24)*3100);
    assert.equal(rods('contact').length,0);
});
test('three real chain contacts preserve the launch clock and never spawn extra hits on redraw',()=>{
    const {view,rods}=model();
    const engine=createEngine(37,'live',{stage:1});
    assert.ok(engine.handle('start',{preference:'thunder'}).accepted);
    for(let i=0;i<3;i++)assert.ok(engine.handle('summon').accepted);
    const battle=engine.battle;
    let cursor=0,id='',hits=0;
    for(let i=0;i<61;i++){
        engine.advance(.05);
        const f=engine.frame(),actors=new Map(f.enemies.map(u=>[u.originalId,u]));
        const trace=battle.session.traceSince(cursor);cursor=trace.nextCursor;
        const fresh=[];
        for(const e of trace.entries){
            if(e.kind==='ability-start'&&e.role==='body'&&e.god==='thunder'){
                id=e.id;
                view.start(id,f.roster.units.find(u=>u.id===e.sourceId).slot,h,e.at);
            }
            if(e.kind==='resolved-hit'&&e.attackId===id&&e.segmentId?.startsWith('chain:')){
                const u=actors.get(e.targetId);
                const x=worldX(u.position.x),y=worldY(u.position.y,u.boss);
                view.contact(e.attackId,x,y,e.at);fresh.push([x,y]);hits++;
            }
        }
        view.sync(f,battle.field,actors,h);view.draw(f.now,false);
        const flashes=rods('contact');
        if(!hits)assert.equal(flashes.length,0);
        for(const [x,y] of fresh)assert.ok(flashes.some(s=>s[2]===x&&s[3]===y));
        view.draw(f.now,false);
        assert.deepEqual(rods('contact'),flashes);
    }
    assert.equal(hits,3);
    assert.equal(rods('arc').length+rods('leader').length+rods('contact').length,0);
});
test('a viewport change reprojects a jumping chain instead of using the old screen-space anchor',()=>{
    const {view,rods,shot,target}=model();
    const actors=target('enemy',50,44);
    const projectile=shot('hop','enemy',50,32);
    const f={now:2.12,projectiles:[projectile],roster:{units:[]}};
    const live={sourceId:'source',speed:240,lock:{originalId:'enemy',lifeSegmentId:'enemy:1'},
        lastContact:{time:2.07,targetId:'past',point:{x:50,y:20}}};
    const field={now:f.now,get:()=>live};
    view.sync(f,field,actors,h);view.draw(f.now,false);
    close(rods('arc')[0][3],worldY(20));
    view.sync(f,field,actors,694);view.draw(f.now,false);
    close(rods('arc')[0][3],694-300-20*2.74-7);
    assert.equal(rods('contact').length,0);
});
