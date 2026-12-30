import { frontFrames } from './FrontFrames';
import { Lightning, arcLift } from './Lightning';
import { enemyFrames } from './EnemyFrames';
import { EnemyMotion } from './EnemyMotion';
import { Graphics, Node, Label, Color } from 'cc';
import { Piece, StageArt, layer } from './StageArt';
import { Damage } from './Damage';
import { BattleSound } from './BattleSound';
import { box, panel, label } from './StageHud';
import { PlayHud, gods } from './PlayHud';
import { handX, handY } from './BattleHeader';
import { ReelFlight } from './ReelFlight';

type Point={x:number;y:number};
type Burst={key:string;at:number;pos:Point;duration:number;size:number;lift:number;first:number};
// A cast outlives its hit window only in this view. No new hit, sound or targeting event.
const emberTail = .35;
type FireCast={id:string;bornAt:number;endAt:number;origin:Point;direction:Point;
    fireView?:{slot:number;aim:Point;boss?:boolean;type?:string}};
const sprites:Record<string,string>={runner:'run',marcher:'march',thrower:'thrower',tempest:'peng',tide_film:'tide'};
const clamp=(x:number)=>Math.max(0,Math.min(x,1));
const element=(key:string)=>Math.max(0,gods.indexOf(key));
const byDepth=(a:any,b:any)=>b.position.y-a.position.y;

class Pool {
    private list:Piece[]=[];
    private index=0;
    constructor(private parent:Node,private art:StageArt){}
    draw(...args:Parameters<Piece['put']>):void {
        const i=this.index++;
        (this.list[i]??(this.list[i]=new Piece(this.parent,this.art,'Sprite'))).put(...args);
    }
    warm(key:string):void{
        if(this.list.length)return;
        const piece=new Piece(this.parent,this.art,'Sprite');
        piece.put(key,0,0,0);
        piece.hide();
        this.list.push(piece);
    }
    end():void {for(let i=this.index;i<this.list.length;i++)this.list[i].hide();this.index=0;}
}

/** Read-only view of the M1 world. Only freshly resolved combat events make sounds or numbers. */
export class CombatStage {
    private h=844;
    private ground:Pool;
    private army:Pool;
    private fx:Pool;
    private flight:ReelFlight;
    private firePool:Pool;
    private halfWidth=195;
    private halfHeight=422;
    private flames:FireCast[]=[];
    private fireTime=0;
    private bars:Graphics;
    private valley:Piece;
    private cursor=0;
    private arcs:Lightning;
    private motions=new Map<string,EnemyMotion>();
    private units=new Map<string,any>();
    // M5-06. Keep the previous frame until the final actor has consumed it.
    private scratch=new Map<string,any>();
    private drawOrder:any[]=[];
    private struck=new Map<string,number>();
    private shocked=new Map<string,number>();
    private poses=new Map<string,number>();
    private changed=new Map<string,number>();
    private swings=new Map<string,number>();
    private steps=new Map<string,number>();
    private effects:Burst[]=[];
    private frostEnds=new Map<string,number>();
    private serial=0;
    private castle=0;
    private x(p:Point){return 28+3.14*p.x;}
    private y(p:Point){return this.h-300-p.y*(this.h-420)/100;}
    constructor(parent:Node,private art:StageArt,private sound:BattleSound,private damage:Damage,private hud:PlayHud,overlay:Node){
        this.arcs=new Lightning(overlay,art);
        this.valley=new Piece(parent,art,'Valley');
        this.ground=new Pool(layer(parent,'Ground'),art);
        this.army=new Pool(layer(parent,'Army'),art);
        this.firePool=new Pool(layer(overlay,'Fire'),art);
        this.flight=new ReelFlight(new Pool(layer(overlay,'Launch'),art),new Pool(layer(parent,'Storm'),art),sound,
            new Pool(hud.blessings,art));
        this.fx=new Pool(layer(parent,'Effects'),art);
        this.bars=panel(overlay,'Health');
    }
    reset():void{
        this.drawOrder.length=0;this.scratch.clear();
        this.flames.length=0;
        this.flight.reset();
        this.sound.resetAttacks();
        this.fireTime=0;
        this.firePool.end();
        this.arcs.reset();this.cursor=0;this.units.clear();this.motions.clear();this.struck.clear();this.shocked.clear();this.poses.clear();this.changed.clear();
        this.swings.clear();this.steps.clear();this.effects.length=0;this.frostEnds.clear();this.castle=0;
        this.damage.clear();this.hud.reset();
    }
    layout(h:number,viewWidth=390,viewHeight=h):void {
        this.halfWidth=viewWidth/2;
        this.halfHeight=viewHeight/2;
        this.h=h;this.valley.put('valley',0,0,0,1,h/844);
        this.firePool.warm('beam');
    }
    private emit(name:string,t:number,now:number,kind=name):void {
        this.sound.trigger({id:++this.serial,t,kind,sound:name},now-t);
    }
    private burst(key:string,pos:Point,at:number,duration=.28,size=.8,lift=0,first=0):void{
        this.effects.push({key,pos,at,duration,size,lift,first});
    }
    private events(frame:any,battle:any,current:Map<string,any>,quiet:boolean):void{
        const trace=battle.session.traceSince(this.cursor),now=frame.now;
        this.cursor=trace.nextCursor;
        const lookup=(id:string)=>current.get(id)??this.units.get(id);
        for(const e of trace.entries){
            const t=e.at;
            if(now-t>.62)continue;
            if(e.action==='hit'&&(e.finalDeath||e.downed)){
                const u=lookup(e.originalId);
                if(u&&!quiet)this.burst('down',u.position,t,.36);
                this.emit('down',t,now);
            }
            if(e.action!=='combat')continue;
            if(e.kind==='ability-start'){
                let carrier:string|undefined;
                this.hud.cast(e.sourceId,t,e.role==='core',e.god==='thunder'&&e.role==='body');
                if(e.role==='body'||(e.role==='innate'&&e.god==='wind')){
                    const source=frame.roster.units.find((u:any)=>u.id===e.sourceId);
                    if(source&&e.god==='thunder'&&e.role==='body')this.arcs.start(e.id,source.slot,this.h,t);
                    else if(source)this.flight.launch(e.id,source.slot,e.god,t,e.sourceId,e.role==='innate',
                        e.god==='ice'?battle.abilities.instances.get(e.id)?.iceLaunch:undefined);
                }else if(e.role==='core'&&(e.god==='fire'||e.god==='ice')){
                    carrier=this.flight.carrier(battle.field.get(e.id))?.kind;
                }
                this.sound.launch(e.god,e.role,t,now,e.id,carrier);
            }else if(e.kind==='pet-tide'){
                // Only the first actual swing creates a tide. Capture the origin,
                // never follow the pet as it changes target after the strike.
                this.burst('reel_surge_back',e.center,t,1.05,e.radius);
                // Brief droplets identify the targets that accepted the element.
                // These are not extra damage events, including on a reaction.
                for(const id of e.targetIds){
                    const enemy=lookup(id);
                    if(enemy)this.burst('splash',enemy.position,t+.13,.47,.51,enemy.boss?40:10);
                }
                this.emit('reel_tide',t,now);
            }else if(e.kind==='resolved-hit'){
                const u=lookup(e.targetId);
                if(!u)continue;
                const chained=e.segmentId?.startsWith('chain:');
                if(chained){
                    this.arcs.contact(e.attackId,this.x(u.position),this.y(u.position)-arcLift(u.boss),t);
                    if(e.hpLoss>0)this.shocked.set(e.targetId,t+.125);
                }
                const cast=battle.abilities.instances.get(e.attackId);
                const accent=cast?.role==='innate'&&(cast.god==='wind'||cast.god==='thunder');
                if(accent){
                    const bolt=cast.god==='thunder';
                    this.burst(bolt?'reel_focus':'reel_burst',u.position,t,bolt?.55:.65,1,u.boss?57:20,bolt?5:0);
                    this.emit(bolt?'reel_focus':'reel_gust',t,now);
                }
                if(!(e.hpLoss>0))continue;
                this.struck.set(e.targetId,t);
                const p=u.position,lift=u.boss?57:20;
                this.damage.show(this.x(p),this.y(p)-lift-21,Math.max(1,Math.round(e.hpLoss)),!!e.critical);
                const key='reel_hit_'+e.element;
                // The gale itself opens over the impact point. Adding a generic
                // round hit here would make it look like the basic projectile.
                if(!chained&&(!accent||cast.god!=='wind'))
                    this.burst(this.art.sheets[key]?key:'hit'+element(e.element),p,t,.41,quiet?.72:e.critical?1.35:1,lift);
                if(!accent)this.sound.hit(e.element,!!e.critical,t,now,e.attackId,e.segmentId);
            }else if(e.kind==='overload-explosion')this.burst('ignite',e.center,t,.34);
            else if(e.kind==='actor-event'){
                const a=e.event,u=lookup(a.enemyId);
                if(a.kind==='enemy-phase'){
                    this.changed.set(a.enemyId,t);
                    if(u?.type==='bulwark'||u?.type==='tempest')
                        this.emit(a.phase==='guard'?'close':'open',t,now);
                }else if(a.kind==='heal'){
                    const ally=lookup(a.targetId);
                    if(ally&&!quiet)this.burst('spark2',ally.position,t,.35,1,20);
                    this.emit('foe_healer',t,now);
                }else if(a.kind==='pet-expired'){
                    const pet=lookup(a.petId);
                    if(pet)this.burst('splash',pet.position,t,.35);
                    this.emit('exit',t,now);
                }else if(a.kind==='pet-attack'){
                    this.poses.set(a.petId,t);
                    const prey=lookup(a.targetId);
                    if(prey)this.burst('reel_claw',prey.position,t,.42,quiet?.57:1,prey.boss?55:20);
                    this.emit('reel_claw',t,now);
                }else if(a.kind==='wall-projectile'||a.kind==='pet-projectile'){
                    this.poses.set(a.enemyId,t);this.emit(u?.type==='tide_thunder'?'foe_tide_thunder':'toss',t,now);
                }else if(a.kind==='wall-damage'||a.kind==='pet-hit'){
                    if(!a.projectile)this.poses.set(a.enemyId,t);
                    const custom=u&&enemyFrames[u.type]&&u.type!=='healer'&&u.type!=='tide_thunder';
                    this.emit(a.kind==='pet-hit'?'counter':custom?'foe_'+u.type:a.projectile?'rock':u?.boss?'trunk':'counter',t,now);
                    if(a.kind==='wall-damage'&&u&&this.castle>frame.wall.hp){
                        this.burst('hit3',{x:u.position.x,y:0},t,.25,.86,-31);
                    }
                }
            }
        }
        if(this.castle>frame.wall.hp)this.hud.wallLoss(this.castle-frame.wall.hp,now);
        this.castle=frame.wall.hp;
    }
    private actor(u:any,now:number,quiet:boolean,rules:any,live:any,current:Map<string,any>):void {
        const pet=!!u.sourceId,id=pet?u.id:u.originalId,p=u.position;
        const old=this.units.get(id),x=this.x(p),y=this.y(p);
        const skin:string=u.type,frames=pet?undefined:enemyFrames[skin],front=frontFrames[skin];
        const bird=skin==='tempest',tank=skin==='bulwark',lob=skin==='thrower';
        const dx=old?p.x-old.position.x:0,dy=old?p.y-old.position.y:0;
        const distance=Math.hypot(dx*3.14,dy*(this.h-420)/100);
        // The original elephant animation advances 18 logical pixels per
        // cycle at native scale. Battle draws both armor states at 88%.
        const walk=frames?0:(this.steps.get(id)??0)+(u.frozen?0:distance/(pet?40:tank?18*.88:front?.stride??19));
        if(!frames)this.steps.set(id,walk);
        if(u.windup&&!old?.windup)this.swings.set(id,now);
        const age=now-(this.poses.get(id)??-10);
        const duration=pet?rules.pet.windup:rules.enemies[skin].windup;
        const prep=u.windup?clamp(live?1-(u.windup.due-live.clock)/duration:(now-(this.swings.get(id)??now))/duration):-1;
        let key=sprites[skin]??'march',pose=(walk%1)*12,offset=0,lean=0,shadow=1;
        let size=frames?1:pet?.83:u.boss?.88:.89;
        let side=pet&&this.units.get(u.targetId)?.position.x<p.x?-1:1;
        if(pet){
            key='waterpet';
            const emerged=now-u.bornAt;
            if(!quiet&&emerged>=0&&emerged<.38)offset=6*Math.sin(Math.PI*emerged/.38);
            pose=now-u.bornAt<.38?(now-u.bornAt)*28:prep>=0?31+prep*8:age<.23?39+age*21:
                distance>.01?11+walk%1*10:21+now*10%10;
        }else if(frames){
            let motion=this.motions.get(id);
            if(!motion){motion=new EnemyMotion();this.motions.set(id,motion);}
            motion.update(u,frames,front,now,distance,dx,dy,prep,age,now-(this.struck.get(id)??-10),quiet,live?.returning,live?.hop);
            key=motion.sheet;pose=motion.frame;offset=motion.lift;lean=motion.lean;shadow=motion.shadow;
            side=motion.facing;
            if(u.healing&&live?.healCast)for(const [target,life] of live.healCast.targets){
                const ally=current.get(target);
                if(!ally||ally.downed||ally.lifeSegmentId!==life)continue;
                const g=this.bars;
                g.strokeColor=new Color(97,238,165,198);g.lineWidth=2;
                g.moveTo(x,-y+25);g.lineTo(this.x(ally.position),-this.y(ally.position)+17);g.stroke();
            }
        }else if(bird){
            key='peng';pose=now*13%12;offset=43+(quiet?0:Math.sin(now*6)*3);
        }else if(tank){
            key=u.guarding?'armored':'unsealed';
            // Retain the contact pose on identical frames (UI commands,
            // resize and sub-tick samples). Bulwark only rests at the wall.
            const marching=p.y>.001||distance>.001||u.frozen;
            pose=prep>=0?23+prep*12:age<.3?35+age*21:marching?walk%1*16:16+now*12%7;
            const change=now-(this.changed.get(id)??-10);
            if(change<.35){key='fold';pose=(marching?0:16)+(u.guarding?8:0)+change*22;}
        }else if(prep<0&&age>=(lob?.36:.22)){
            key=front.sheet;pose=front.start+Math.round((walk%1)*front.count)%front.count;size=1;
        }else if(lob)pose=prep>=0?24+prep*14:38+age*22;
        else pose=prep>=0?12+prep*1.9:14+age*9;
        const kick=quiet?0:clamp(1-(now-(this.struck.get(id)??-2))/.15);
        const zoom=u.boss?1.25:.52;
        this.ground.draw('shadow',0,x,y,zoom*shadow,zoom*shadow,0,shadow);
        const tone=!quiet&&this.shocked.has(id)?0xff555e:0xffffff;
        this.army.draw(key,pose,x,y-offset-kick*3,side*size,size,u.downed&&!frames?73:lean+kick*5,u.downed?.72:1,u.frozen,tone);
        if(frames&&!u.downed)this.badge(u,x,y-offset-(u.boss?87:53));
        if(u.boss||pet){
            const w=u.boss?74:pet?35:23,top=Math.max(77+this.hud.headerOffset,y-(u.boss?106:pet?52:45));
            const center=Math.min(387-w/2,Math.max(3+w/2,x));
            box(this.bars,center-w/2,top,w,u.boss?8:4,2,'#56332e');
            box(this.bars,center-w/2+1,top+1,Math.max(.1,(w-2)*u.hp/u.maxHp),u.boss?6:2,1,pet?'#78f2fa':'#ff6254');
            
        }
    }
    private badge(u:any,x:number,y:number){
        const symbol=u.dashWarning?'»':u.healing?'+':u.shiftWarning?'◇':u.exposed?'破':
            u.superArmor?'霸':u.curtainLayers?String(u.curtainLayers):u.accelerating?'↑':'';
        if(!symbol)return;
        const i=this.markCount++;
        const mark=this.marks[i]??(this.marks[i]=label(this.bars.node,'Trait',0,0,13,''));
        mark.node.active=true;
        const top=Math.max(82+this.hud.headerOffset,y),g=this.bars;
        if(u.boss)x=Math.min(374,x+39);
        g.fillColor=new Color(22,52,65,246);g.strokeColor=new Color(255,242,156);
        g.lineWidth=1.5;
        g.circle(x,-top,10);g.fill();g.circle(x,-top,10);g.stroke();
        mark.node.setPosition(x,-top);
        if(mark.string!==symbol){mark.string=symbol;mark.color=new Color(255,220,100);}
    }
    private marks:Label[]=[];
    private markCount=0;
    // Capture the launch ray, never follow a new target while the embers clear.
    private startFire(z:FireCast):void{
        for(const old of this.flames)if(old.id===z.id&&old.bornAt===z.bornAt)return;
        this.flames.push(z);
    }
    /** Called on display frames between simulation steps, e.g. animateFire(now + residual, quiet). */
    animateFire(time:number,quiet:boolean):void{
        if(!this.flames.length)return;
        // Repainting the same snapshot (pause, settings) must not rewind a partial frame.
        const now=this.fireTime=Math.max(this.fireTime,time);
        let keep=0;
        for(const z of this.flames){
            const age=now-z.bornAt,tail=clamp((now-z.endAt)/emberTail);
            if(tail>=1-1e-7||age<0)continue;
            this.flames[keep++]=z;
            // One sprite, anchored at the caster and aligned through the locked enemy.
            // The combat ray is in field coordinates and has no space for the fort.
            const v=z.fireView;
            const x=v?handX(v.slot,'fire'):this.x(z.origin);
            const y=v?handY(v.slot,this.h,'fire'):this.y(z.origin);
            const lift=v?.boss?57:v?.type==='tempest'?63:20;
            const dx=v?this.x(v.aim)-x:z.direction.x*314;
            const dy=v?y-this.y(v.aim)+lift:z.direction.y*(this.h-420);
            // View bounds include any extra canvas beyond the centered battlefield.
            const tx=dx===0?Infinity:(this.halfWidth+Math.sign(dx)*(195-x))/Math.abs(dx);
            const ty=dy===0?Infinity:(this.halfHeight+Math.sign(dy)*(y-this.h/2))/Math.abs(dy);
            if(!dx&&!dy)continue;
            // Leave the tapered tip offscreen, including during ignition and fade.
            const length=Math.hypot(dx,dy)*Math.min(tx,ty)*1.1+24;
            const fade=1-tail*tail*(3-2*tail);
            const flash=quiet?0:Math.max(0,1-Math.abs(now-z.endAt)/.075);
            const width=(quiet?.84:.80+.2*clamp(age/.065)+.13*flash)*(.32+.68*fade);
            const opacity=fade*(quiet?.66:1);
            const frame=quiet?0:age*34;
            this.firePool.draw('beam',frame,x,y,width,length/615,-Math.atan2(dx,dy)*180/Math.PI,opacity);
        }
        this.flames.length=keep;
        this.firePool.end();
    }
    /** Render the last authoritative flight snapshot between simulation updates. */
    animateShots(time:number,quiet:boolean):void{
        this.arcs.draw(time,quiet);
        const dim=this.flight.draw(time,this.h,quiet,this.halfWidth,this.halfHeight);
        const value=Math.round(255*(1-dim));
        this.valley.put(this.realm,0,0,0,1,this.h/844,0,1,false,value*0x010101);
    }
    private realm='valley';
    show(f:any,engine:any,quiet:boolean,residual=0):void{
        const now=f.now;
        this.realm='valley'+(f.realmIndex||'');
        this.markCount=0;
        this.bars.clear();this.damage.reserveLeader(-100);
        const actors=this.drawOrder;
        let count=0;
        for(let i=0;i<f.enemies.length;i++)actors[count++]=f.enemies[i];
        for(let i=0;i<f.pets.length;i++)actors[count++]=f.pets[i];
        actors.length=count;
        actors.sort(byDepth);
        const current=this.scratch;
        for(const u of actors)current.set(u.originalId??u.id,u);
        const leader=actors.find(u=>u.boss);
        if(leader)this.damage.reserveLeader(Math.max(77+this.hud.headerOffset,this.y(leader.position)-106),this.x(leader.position));
        this.events(f,engine.battle,current,quiet);
        this.flight.sync(f,engine.battle.field,current);
        this.arcs.sync(f,engine.battle.field,current,this.h);
        this.sound.flush(f.now);
        for(const [id,until] of this.shocked)if(now>=until)this.shocked.delete(id);
        for(const id of this.motions.keys())if(!current.has(id))this.motions.delete(id);
        const ai=engine.battle.actors;
        for(const u of actors)this.actor(u,now,quiet,engine.data.actorConfig,ai.enemies.get(u.originalId),current);
        for(let i=this.markCount;i<this.marks.length;i++)this.marks[i].node.active=false;
        this.scratch=this.units;
        this.scratch.clear();
        this.units=current;
        for(const [id,end] of this.frostEnds)if(now>end+.72)this.frostEnds.delete(id);
        for(const z of f.zones){
            const x=this.x(z.center??z.origin),y=this.y(z.center??z.origin),age=now-z.bornAt;
            if(z.kind==='fire_beam')this.startFire(z);
            else if(z.kind==='thunder')continue;
            else if(z.kind.endsWith('vortex')){
                const fade=clamp(age/.18)*clamp((z.endAt-now)/.18);
                const radius=z.radius??8;
                // The funnel is behind the actors so their silhouettes remain
                // visible as they move. Inward ribbons trace the wider pull zone.
                const size=(radius>=10?.91:.76)*(quiet?.83:.92+.08*fade);
                const pull=engine.battle.abilities.instances.get(z.id)?.pullRadius??radius;
                this.ground.draw('reel_wind',age*(quiet?8:20)%16,x,y,size,size,0,fade*(quiet?.55:.92));
                if(!quiet)for(let j=0;j<6;j++){
                    const p=(age*.88+j*.37)%1,spin=age*2.5+j*Math.PI/3;
                    const r=pull*(1-.82*p),rx=Math.cos(spin)*3.14,ry=Math.sin(spin)*(this.h-420)/100;
                    this.ground.draw('reel_trail_wind',age*22%6,x+r*rx,y+r*ry,.39,.48,
                        -spin*180/Math.PI-110,fade*.78*Math.sin(p*Math.PI));
                }
                if(z.kind==='fire_vortex')this.ground.draw('ignite',age*20%8,x,y-25,size,size,0,.73);
            }else if(z.kind==='focused_warning'){
                const lock=engine.battle.abilities.instances.get(z.id)?.lock;
                const target=current.get(lock?.originalId);
                this.fx.draw('reel_focus',Math.min(4,age*20),x,y-(target?.boss?57:20),1,1,0,quiet?.65:1);
            }else if(z.kind==='frost_warning'){
                this.fx.draw('frost',age*24,x,y,.72,.72,0,quiet?.56:.84);
                // Queue once at the warning's actual end, including a whiff.
                if(!this.frostEnds.has(z.id)){
                    this.frostEnds.set(z.id,z.endAt);
                    this.burst('reel_frost',z.center,z.endAt,.72,quiet?.56:.83);
                }
            }else this.fx.draw('warning',age*24,x,y,.72,.72);
        }
        // At 120 Hz the fixed-step remainder can be a few ulps below zero.
        this.animateFire(now+Math.max(0,residual),quiet);
        this.animateShots(now+Math.max(0,residual),quiet);
        for(const a of f.projectiles){
            if(!a.kind.startsWith('enemy_'))continue;
            const age=now-a.bornAt;
            const x=this.x(a.position),y=this.y(a.position);
            const owner=ai.projectiles.get(a.id)?.enemyId;
            if(ai.enemies.get(owner)?.type==='tide_thunder'){
                this.fx.draw('chargeTip',age*24%this.art.sheets.chargeTip.count,x,y,.65,.65,180);
            }else this.fx.draw('stone',age*32%18,x,y,.95,.95);
        }
        let alive=0;
        for(const e of this.effects){
            if(!(now-e.at<e.duration))continue;
            this.effects[alive++]=e;
            if(now<e.at)continue;
            const frame=e.first+(now-e.at)/e.duration*(this.art.sheets[e.key].count-e.first);
            if(e.key==='reel_surge_back'){
                // One ring split at its equator. The rising far wall stays behind
                // the actors. Only the low foreground breakers cross their feet.
                const x=this.x(e.pos),y=this.y(e.pos),sx=e.size*3.14/38,sy=e.size*(this.h-420)/5100;
                this.ground.draw(e.key,frame,x,y,sx,sy,0,quiet?.62:1);
                this.fx.draw('reel_surge_front',frame,x,y,sx,sy,0,quiet?.55:.97);
                continue;
            }
            this.fx.draw(e.key,frame,this.x(e.pos),this.y(e.pos)-e.lift,e.size,e.size,0,quiet?.55:1);
        }
        this.effects.length=alive;
        this.ground.end();this.army.end();this.fx.end();
    }
}
