import type {Node} from 'cc';
import type {StageArt} from './StageArt';
import {Piece} from './StageArt';
import {handX,handY} from './BattleHeader';

// D355, reel-combat and split-attack: every chain has its own live segment.
// The simulation alone selects targets and generates contacts. A flash is
// attached to the hit point, never to an estimated time of arrival.
type Point={x:number;y:number};
type Target={position:Point;lifeSegmentId:string;boss?:boolean;downed?:boolean;attackable?:boolean};
type Snapshot={now:number;projectiles:readonly {kind:string;id:string;position:Point;bornAt?:number}[];
    roster:{units:readonly {id:string;slot:number}[]}};
type Field={now:number;get(id:string):{speed:number;sourceId:string;
    lock?:{originalId:string;lifeSegmentId:string};
    lastContact?:{targetId:string;time:number;point:Point}|null}|null};
type Arc={x:number;y:number;at:number;seed:number;hop:number};
type Path=Arc&{slot:number;stamp:number;span:number;progress:number;tx:number;ty:number};
type Flash=Arc&{id:string;tx:number;ty:number;hit:number;tail:boolean};
const degrees=180/Math.PI;
const fadeSeconds=.105,flashSeconds=.24;
const screenX=(p:Point)=>28+3.14*p.x;
const screenY=(p:Point,h:number,boss=false)=>h-300-p.y*(h-420)/100-(boss?57:20);

export class Lightning {
    private paths=new Map<string,Path>();
    private flashes:Flash[]=[];
    private sprites:Piece[]=[];
    private used=0;
    private stamp=0;
    private rendered=0;
    private layoutHeight=0;
    constructor(private parent:Node,private art:StageArt){}
    private take():Piece{
        const i=this.used++;
        return this.sprites[i]??(this.sprites[i]=new Piece(this.parent,this.art,'Lightning'));
    }
    /** Call reset() before the next battle, including when IDs are reused. */
    reset():void{
        this.paths.clear();this.flashes.length=0;
        this.used=this.stamp=this.rendered=0;
        this.layoutHeight=0;
        for(const sprite of this.sprites)sprite.hide();
    }
    /** For an actual basic cast, start(e.id,source.slot,height,e.at). */
    start(id:string,slot:number,h:number,time:number):void{
        this.paths.set(id,{slot,x:handX(slot,'thunder'),y:handY(slot,h,'thunder'),at:time,hop:0,
            seed:slot*3,stamp:0,span:0,progress:0,tx:0,ty:0});
    }
    /** Only for a resolved chain segment, e.g. contact(e.attackId,x,y,e.at). */
    contact(id:string,x:number,y:number,at:number):void{
        const link=this.paths.get(id);
        if(!link||at<link.at)return;
        // On a cluster of short hops, preserve every real star but only
        // the most recent outgoing filament from this one chain.
        for(let i=this.flashes.length-1;i>=0;i--){
            const old=this.flashes[i];
            if(old.id===id){old.tail=false;break;}
        }
        this.flashes.push({id,x:link.x,y:link.y,seed:link.seed,hop:link.hop,at:link.at,
            tx:x,ty:y,hit:at,tail:true});
        link.x=x;link.y=y;link.at=at;link.hop++;link.seed+=7;link.progress=0;
    }
    /** Call sync(frame,battle.field,current,height) after processing all hit events. */
    sync(f:Snapshot,field:Field,actors:ReadonlyMap<string,Target>,h:number):void{
        const stamp=++this.stamp;
        // Screen-space tails from the old viewport no longer line up. Retain
        // progress, but project the last confirmed world contact again below.
        const resized=this.layoutHeight!==0&&h!==this.layoutHeight;
        if(resized)this.flashes.length=0;
        this.layoutHeight=h;
        for(const shot of f.projectiles){
            if(shot.kind!=='thunder')continue;
            const live=field.get(shot.id),lock=live?.lock;
            if(!live||!lock||!(live.speed>0))continue;
            const target=actors.get(lock.originalId);
            if(!target||target.lifeSegmentId!==lock.lifeSegmentId||target.attackable===false||target.downed)continue;
            let a=this.paths.get(shot.id);
            // A snapshot may resume midway through a chain. Recover the
            // launch or most recent hop without replaying a historical hit.
            const last=live.lastContact;
            if(!a){
                const source=f.roster.units.find(u=>u.id===live.sourceId);
                if(!source&&!last)continue;
                this.start(shot.id,source?.slot??0,h,last?.time??shot.bornAt??f.now);
                a=this.paths.get(shot.id)!;
            }
            if(last&&(last.time>a.at||!a.hop)){
                a.x=screenX(last.point);a.y=screenY(last.point,h,actors.get(last.targetId)?.boss);
                a.at=last.time;a.hop++;a.progress=0;
            }else if(!a.hop)a.y=handY(a.slot,h,'thunder');
            else if(resized&&last)a.y=screenY(last.point,h,actors.get(last.targetId)?.boss);
            a.stamp=stamp;
            const p=target.position;
            a.tx=screenX(p);a.ty=screenY(p,h,target.boss);
            // Field snapshots can lag the controller by a partial motion
            // step. Use the field clock for travel already covered, then
            // project the remaining distance using this leader's actual speed.
            const remaining=Math.hypot(p.x-shot.position.x,p.y-shot.position.y);
            a.span=Math.max(0,field.now-a.at)+remaining/live.speed;
        }
        for(const [id,a] of this.paths)if(a.stamp!==stamp)this.paths.delete(id);
    }
    /** Interpolate on display frames, e.g. draw(frame.now+residual,quiet). */
    draw(time:number,quiet:boolean):void{
        const now=this.rendered=Math.max(this.rendered,time);
        this.used=0;
        let count=0;
        for(const f of this.flashes){
            const age=now-f.hit;
            if(age>=flashSeconds)continue;
            this.flashes[count++]=f;
            if(age>=0&&age<fadeSeconds&&f.tail){
                const u=1-age/fadeSeconds;
                this.line(f,f.tx,f.ty,f.hit,(quiet?.35:.93)*u*u,quiet);
            }
        }
        this.flashes.length=count;
        for(const a of this.paths.values()){
            const age=now-a.at;
            if(age<0)continue;
            const u=a.progress=Math.max(a.progress,a.span>0?Math.min(1,age/a.span):1);
            const x=a.x+(a.tx-a.x)*u,y=a.y+(a.ty-a.y)*u;
            this.line(a,x,y,now,quiet?.55:1,quiet);
            this.take().put('reel_leader',quiet?3:age*28%8,x,y,1,1,0,quiet?.6:1);
        }
        for(const f of this.flashes){
            const age=now-f.hit;
            if(age<0)continue;
            const size=quiet?.75:f.hop?.9:1;
            this.take().put('reel_contact',age*10/flashSeconds,f.tx,f.ty,size,size,0,quiet?.48:1);
        }
        for(let i=this.used;i<this.sprites.length;i++)this.sprites[i].hide();
    }
    private line(a:Arc,x:number,y:number,time:number,alpha:number,quiet:boolean):void{
        const dx=x-a.x,dy=y-a.y,length=Math.hypot(dx,dy);
        if(length<1)return;
        const frame=quiet?0:Math.floor((time-a.at)*26+a.seed)%12;
        const width=Math.min(1.08,.78+length/900);
        this.take().put('reel_arc',frame,a.x,a.y,width,length/200,-Math.atan2(dx,-dy)*degrees,alpha);
    }
}
