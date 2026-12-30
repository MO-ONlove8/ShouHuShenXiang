import {handX,handY} from './BattleHeader';
import type {Piece} from './StageArt';
import type {BattleSound} from './BattleSound';

type Point={x:number;y:number};
type Projectile={id:string;kind:string;bornAt:number;position:Point;facing?:Point;direction?:Point};
type Flight={slot:number;god:string;at:number;source:string;split:number;stamp:number;
    shot?:Projectile;target?:Point;lift:number;speed:number;span:number;led:boolean};
type Storm={id:string;center:Point;strikeTimes:number[];next:number};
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
    private stamp=0;
    private clock=0;
    private rendered=0;
    private roster:readonly {god:string;slot:number;coreReadiness?:{remaining:number}}[]=[];
    constructor(private shots:Sprites,private sky:Sprites,private audio:BattleSound){}
    reset():void{
        this.flying.clear();this.storms.clear();this.roster=[];
        this.shots.end();this.sky.end();this.clock=this.rendered=0;
    }
    launch(id:string,slot:number,god:string,at:number,source:string):void{
        let split=0;
        // Dual projectiles have distinct combat IDs but the same cast and lock.
        for(const other of this.flying.values()){
            if(other.source===source&&other.at===at&&other.god===god){
                other.split=-1;split=1;break;
            }
        }
        this.flying.set(id,{slot,god,at,source,split,stamp:0,lift:20,speed:0,span:0,led:false});
    }
    sync(f:any,field:any,actors:Map<string,any>):void{
        const now=this.clock=f.now,stamp=++this.stamp;
        this.roster=f.roster.units;
        for(const a of f.projectiles){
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
    draw(time:number,h:number,quiet:boolean):number{
        const now=this.rendered=Math.max(this.rendered,time),dt=clamp((now-this.clock)/.05)*.05;
        const unit=(h-420)/100,ground=h-300;
        let dim=0;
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
        for(const f of this.flying.values()){
            const a=f.shot!,age=Math.max(0,now-a.bornAt);
            const sx=handX(f.slot,f.god),sy=handY(f.slot,h,f.god);
            const facing=a.direction??a.facing;
            const vx=facing?.x??0,vy=facing?.y??1;
            const px=28+3.14*(a.position.x+dt*f.speed*vx),py=ground-(a.position.y+dt*f.speed*vy)*unit;
            if(a.kind==='fire_dragon'){
                const fade=clamp(age/.16),size=.56+.44*fade;
                dim=Math.max(dim,.23*clamp(age/.13)*clamp((1.7-age)/.46));
                this.sky.draw('reel_dragon',quiet?4:age*28%12,px,py-19,size,size,
                    -Math.atan2(vx*3.14,vy*unit)*deg,quiet?.65:1);
                continue;
            }
            if(!heads[f.god])continue;
            const frame=quiet?0:age*30%6,scale=a.kind==='gust'?1.55:1;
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
                    this.ribbon(f.god,j,frame,X,Y,X-lastX,Y-lastY,scale,quiet);
                    lastX=X;lastY=Y;
                }
            }else{
                // Free travel after ice pierces its first target follows the real segment.
                // continueIce keeps the ID but resets bornAt at first contact.
                const inset=a.kind==='ice_continuation'?0:clamp(1-age/.16);
                x+=(sx-x)*inset;y+=(sy-y)*inset;
                const part=Math.min(age,quiet?.07:.145)*f.speed/3;
                for(let j=0;j<3;j++)this.ribbon(f.god,j,frame,x-(2-j)*part*dx,y-(2-j)*part*dy,part*dx,part*dy,scale,quiet);
            }
            this.shots.draw(heads[f.god],frame,x,y,scale,scale,-Math.atan2(dy,dx)*deg);
        }
        this.shots.end();this.sky.end();
        return quiet?0:dim;
    }
    private ribbon(god:string,index:number,frame:number,x:number,y:number,dx:number,dy:number,size:number,quiet:boolean):void{
        const length=Math.hypot(dx,dy);
        if(length>.4)this.shots.draw(trails[god][index],frame,x,y,(length+.4)/52.5,size,
            -Math.atan2(dy,dx)*deg,quiet?.44:1);
    }
}
