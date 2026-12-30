import {handX,handY,seatX,seatY} from './BattleHeader';
import type {Piece} from './StageArt';
import type {BattleSound} from './BattleSound';

type Point={x:number;y:number};
type Projectile={id:string;kind:string;bornAt:number;position:Point;facing?:Point;direction?:Point};
type Flight={slot:number;god:string;at:number;source:string;split:number;stamp:number;
    shot?:Projectile;target?:Point;lift:number;speed:number;span:number;led:boolean};
type Storm={id:string;center:Point;strikeTimes:number[];next:number};
type Ray={id:string;kind:string;bornAt:number;endAt:number;origin:Point;direction:Point;speed:number;halfWidth:number};
type Carrier=Ray&{charged:boolean;stamp:number;exiting:boolean};
type Blessing={slot:number;sourceSlot:number;start:number;end:number};
type Sprites={draw(...args:Parameters<Piece['put']>):void;end():void};
const clamp=(u:number)=>Math.min(1,Math.max(0,u));
const deg=180/Math.PI;
const trails:Record<string,string[]>={},heads:Record<string,string>={};
for(const g of ['fire','ice','water','wind']){
    trails[g]=['reel_tail_'+g,'reel_ribbon_'+g,'reel_trail_'+g];heads[g]='reel_head_'+g;
}

/** Event-driven presentation of the pocket reel. Never send a command or compute a hit here.
 * Call launch for each ability, sync once per snapshot, then draw on display frames. */
export class ReelFlight {
    private flying=new Map<string,Flight>();
    private storms=new Map<string,Storm>();
    private carriers=new Map<string,Carrier>();
    private blessings=new Map<string,Blessing>();
    private stamp=0;
    private clock=0;
    private rendered=0;
    private roster:readonly {id:string;god:string;slot:number;coreReadiness?:{remaining:number}}[]=[];
    constructor(private shots:Sprites,private sky:Sprites,private audio:BattleSound,private boon:Sprites=shots){}
    reset():void{
        this.flying.clear();this.storms.clear();this.carriers.clear();this.blessings.clear();this.roster=[];
        this.shots.end();this.sky.end();if(this.boon!==this.shots)this.boon.end();this.clock=this.rendered=0;
    }
    /** Called once per actual water-boost. A refresh replaces the badge on that unit. */
    bless(target:string,sourceSlot:number,slot:number,start:number,end:number):void{
        this.blessings.set(target,{slot,sourceSlot,start,end});
    }
    /** A short outward ray can start and cross the boundary within one display frame.
     * Capture it at ability-start as well as in sync(), e.g. carrier(field.get(id)). */
    carrier(ray:Ray|null):Carrier|undefined{
        if(!ray)return;
        const old=this.carriers.get(ray.id);
        if(old)return old;
        const {id,kind,bornAt,endAt,origin,direction,speed,halfWidth}=ray;
        if(kind!=='fire_dragon'&&kind!=='phoenix'&&kind!=='ice_ball')return;
        const c={id,kind,bornAt,endAt,origin,direction,speed,halfWidth,stamp:this.stamp,charged:false,exiting:false};
        this.carriers.set(id,c);
        return c;
    }
    launch(id:string,slot:number,god:string,at:number,source:string,innate=false):void{
        let split=0;
        // Only basic shots from one cast split. An innate gust can launch on the same tick.
        if(!innate)for(const other of this.flying.values()){
            if(other.god==='gust')continue;
            if(other.source===source&&other.at===at&&other.god===god){
                other.split=-1;split=1;break;
            }
        }
        this.flying.set(id,{slot,god:innate?'gust':god,at,source,split,stamp:0,lift:20,speed:0,span:0,led:false});
    }
    sync(f:any,field:any,actors:Map<string,any>):void{
        const now=this.clock=f.now,stamp=++this.stamp;
        this.roster=f.roster.units;
        for(const [id,b] of this.blessings){
            const unit=this.roster.find(u=>u.id===id);
            if(!unit||now>=b.end)this.blessings.delete(id);
            else b.slot=unit.slot;
        }
        for(const a of f.projectiles){
            if(a.kind==='fire_dragon'||a.kind==='phoenix'||a.kind==='ice_ball'){
                const c=this.carriers.get(a.id)??this.carrier(field.get(a.id));
                if(!c)continue;
                c.stamp=stamp;c.charged=a.synergy==='thunder_phoenix';
                continue;
            }
            const launch=this.flying.get(a.id);
            if(!launch)continue;
            launch.stamp=stamp;launch.shot=a;
            const live=field.get(a.id),lock=live?.lock,target=lock&&actors.get(lock.originalId);
            launch.speed=live?.speed??0;
            launch.target=undefined;
            if(a.kind!=='ice_continuation'&&target&&target.lifeSegmentId===lock.lifeSegmentId&&launch.speed>0){
                const to=launch.target=target.position;
                launch.lift=target.boss?57:20;
                const left=Math.hypot(to.x-a.position.x,to.y-a.position.y)/launch.speed;
                launch.span=Math.max(.01,now-a.bornAt+left);
                // Reel peak = contact -113ms, including 90ms lift and 18ms impact pre-roll.
                if(!launch.led&&a.kind===launch.god&&left<=.21){
                    launch.led=true;
                    this.audio.approach(launch.god,now);
                }
            }
        }
        for(const [id,flight] of this.flying)if(flight.stamp!==stamp)this.flying.delete(id);
        // Only a normal boundary crossing becomes a visual fly-out. The actual hit
        // window is closed and we never reinsert an entity into the simulation.
        for(const [id,c] of this.carriers)if(c.stamp!==stamp&&!c.exiting){
            if(now+1e-7<c.endAt||field.get(id)?.endReason!=='boundary')this.carriers.delete(id);
            else c.exiting=true;
        }
        for(const z of f.zones)if(z.kind==='thunder'&&!this.storms.has(z.id)){
            this.storms.set(z.id,{id:z.id,center:z.center,strikeTimes:z.strikeTimes,next:0});
        }
        for(const [id,storm] of this.storms){
            // The final strike removes its zone on that same tick. Retain the timestamps
            // for the third transient and dissipating ground ring, never for gameplay.
            const times=storm.strikeTimes;
            while(storm.next<times.length&&now>=times[storm.next]){
                const index=storm.next++;
                this.audio.strike(index,times[index],now);
            }
            if(now>=times[times.length-1]+1)this.storms.delete(id);
        }
    }
    draw(time:number,h:number,quiet:boolean,halfWidth=195,halfHeight=h/2):number{
        const now=this.rendered=Math.max(this.rendered,time),dt=clamp((now-this.clock)/.05)*.05;
        const unit=(h-420)/100,ground=h-300;
        let dim=0;
        for(const [id,c] of this.carriers){
            const age=Math.max(0,now-c.bornAt),dragon=c.kind==='fire_dragon',bird=c.kind==='phoenix';
            const vx=c.direction.x*3.14,vy=c.direction.y*unit;
            const x=28+c.origin.x*3.14+age*c.speed*vx;
            const y=ground-c.origin.y*unit-age*c.speed*vy-(dragon?19:0);
            const angle=-Math.atan2(vx,vy)*deg;
            // Conservative circle around the pivot, including the longest rotated
            // tail (154 by 407), phoenix wings (122 by 174) and charged overlay.
            const reach=dragon?436:bird?214:117;
            if(c.exiting&&(Math.abs(x-195)>halfWidth+reach||Math.abs(y-h/2)>halfHeight+reach)){
                this.carriers.delete(id);continue;
            }
            if(dragon){
                const size=.56+.44*clamp(age/.16);
                dim=Math.max(dim,.23*clamp(age/.13)*clamp((1.7-age)/.46));
                this.sky.draw('reel_dragon',quiet?4:age*28%12,x,y,size,size,angle,quiet?.65:1);
            }else if(bird){
                const size=(c.halfWidth>=8?1:.82)*(.65+.35*clamp(age/.19)),phase=age*(quiet?8:24)%16;
                this.sky.draw('reel_phoenix',phase,x,y,size,size,angle,quiet?.68:1);
                if(c.charged)this.sky.draw('chargedWing',phase,x,y,size*1.7,size*1.7,angle,quiet?.56:1);
            }else{
                const size=c.halfWidth*2/9;
                this.sky.draw('reel_orb',age*(quiet?8:24)%12,x,y,size,size,angle,quiet?.7:1);
            }
        }
        for(const z of this.storms.values()){
            const x=28+3.14*z.center.x,y=ground-z.center.y*unit-19;
            const first=z.strikeTimes[0],last=z.strikeTimes[z.strikeTimes.length-1];
            dim=Math.max(dim,.34*clamp((now-first+.4)/.35)*clamp((last+.65-now)/.6));
            for(let i=0;i<z.strikeTimes.length;i++){
                const d=now-z.strikeTimes[i];
                if(d<-.5||d>=1)continue;
                const s=i===0?.68:i===1?.76:1;
                if(!quiet||i===0||d>=0&&d<.35)
                    this.sky.draw('reel_storm',(d+.5)*16,x,y,s,s,0,quiet?.41:1);
                if(d>=-.16&&d<.32){
                    const frame=12*(i%3)+(quiet?5:Math.min(11,Math.floor((d+.16)*25)));
                    this.sky.draw('reel_bolt',frame,x,y,1,y/325,0,quiet?.34:1);
                }
            }
        }
        if(!quiet)for(const u of this.roster){
            if(u.god!=='fire')continue;
            const wait=u.coreReadiness?.remaining;
            if(wait!==undefined&&wait>0&&wait<=.5){
                this.shots.draw('reel_charge',Math.min(9,(.5-wait+dt)*20),handX(u.slot,'fire'),
                    handY(u.slot,h,'fire')-23,.8,.8,0,.9);
            }
        }
        for(const b of this.blessings.values()){
            const age=now-b.start,x=seatX(b.slot),y=seatY(b.slot,h)-4;
            if(age<0||now>=b.end)continue;
            if(!quiet&&age<.48){
                const sx=handX(b.sourceSlot,'water'),sy=handY(b.sourceSlot,h,'water');
                const p=clamp(age/.38),height=32+Math.abs(x-sx)*.12;
                const from=clamp((age-.12)/.38);
                const tipX=sx+(x-sx)*p,tipY=sy+(y-sy)*p-height*Math.sin(Math.PI*p);
                this.ribbon('water',2,age*30%6,tipX,tipY,(x-sx)*(p-from),
                    (y-sy)*(p-from)-height*(Math.sin(Math.PI*p)-Math.sin(Math.PI*from)),.88,false,this.boon);
                this.boon.draw('reel_head_water',age*30%6,tipX,tipY,.74,.74,0,clamp((.48-age)/.11));
            }
            // Preserve the recipient mark for the full buff, even on reduced motion.
            const progress=clamp((age-.24)/(b.end-b.start-.24));
            const frame=quiet?11:progress*24;
            this.boon.draw('reel_bless',frame,x,y,.88,.88,0,quiet?.64:1);
        }
        for(const f of this.flying.values()){
            const a=f.shot!,age=Math.max(0,now-a.bornAt);
            const gust=a.kind==='gust',god=gust?'wind':f.god;
            const sx=handX(f.slot,god),sy=handY(f.slot,h,god);
            const facing=a.direction??a.facing;
            const vx=facing?.x??0,vy=facing?.y??1;
            const px=28+3.14*(a.position.x+dt*f.speed*vx),py=ground-(a.position.y+dt*f.speed*vy)*unit;
            if(!heads[god])continue;
            const frame=quiet?0:age*30%6,scale=gust?1.55:1;
            let x=px,y=py-f.lift,dx=vx*3.14,dy=-vy*unit;
            if(f.target){
                const ex=28+3.14*f.target.x,ey=ground-f.target.y*unit-f.lift;
                const p=clamp(age/f.span),back=clamp((age-(quiet?.07:.145))/f.span);
                const curve=(ex-sx)*.086+(f.split?f.split*17:f.god==='water'?-13:13);
                const lift=f.god==='water'?29:0;
                const bend=Math.sin(Math.PI*p),prev=Math.sin(Math.PI*(p-.03));
                x=sx+(ex-sx)*p+curve*bend;y=sy+(ey-sy)*p-lift*bend;
                dx=(ex-sx)*.03+curve*(bend-prev);
                dy=(ey-sy)*.03-lift*(bend-prev);
                // Three contiguous sections of the original tapered ribbon follow
                // the last 145 ms of the curve. Draw the head on its own tangent.
                let lastX=sx+(ex-sx)*back+curve*Math.sin(Math.PI*back);
                let lastY=sy+(ey-sy)*back-lift*Math.sin(Math.PI*back);
                for(let j=0;j<3;j++){
                    const u=back+(p-back)*(j+1)/3,arc=Math.sin(Math.PI*u);
                    const X=sx+(ex-sx)*u+curve*arc,Y=sy+(ey-sy)*u-lift*arc;
                    this.ribbon(god,j,frame,X,Y,X-lastX,Y-lastY,scale,quiet);
                    lastX=X;lastY=Y;
                }
            }else{
                // Free travel after ice pierces its first target follows the real segment.
                // continueIce keeps the ID but resets bornAt at first contact.
                const inset=a.kind==='ice_continuation'?0:clamp(1-age/.16);
                x+=(sx-x)*inset;y+=(sy-y)*inset;
                const part=Math.min(age,quiet?.07:.145)*f.speed/3;
                for(let j=0;j<3;j++)this.ribbon(god,j,frame,x-(2-j)*part*dx,y-(2-j)*part*dy,part*dx,part*dy,scale,quiet);
            }
            const angle=-Math.atan2(dy,dx)*deg;
            if(gust)this.shots.draw('reel_gust',quiet?3:age*24%8,x,y,1,1,angle-90,quiet?.72:1);
            else this.shots.draw(heads[god],frame,x,y,scale,scale,angle);
        }
        this.shots.end();this.sky.end();if(this.boon!==this.shots)this.boon.end();
        return quiet?0:dim;
    }
    private ribbon(god:string,index:number,frame:number,x:number,y:number,dx:number,dy:number,size:number,quiet:boolean,pool=this.shots):void{
        const length=Math.hypot(dx,dy);
        if(length>.4)pool.draw(trails[god][index],frame,x,y,(length+.4)/52.5,size,
            -Math.atan2(dy,dx)*deg,quiet?.44:1);
    }
}
