import {Node} from 'cc';
import {Piece, StageArt} from './StageArt';
import {seatX, castY} from './BattleHeader';

// D355. Separate the advancing leader and the short-lived contact discharge.
// The combat core alone chooses the next target and resolves damage.
interface Anchor { x:number; y:number; hop:number; at:number; seed:number }
interface Tail { from:Anchor; x:number; y:number; at:number }
const degrees=180/Math.PI;

export class Lightning {
    private paths=new Map<string,Anchor>();
    private live=new Set<string>();
    private tails:Tail[]=[];
    private sprites:Piece[]=[];
    private used=0;
    constructor(private parent:Node,private art:StageArt){}
    private take():Piece{
        const i=this.used++;
        return this.sprites[i]??(this.sprites[i]=new Piece(this.parent,this.art,'Lightning'));
    }
    reset():void{
        this.paths.clear();this.live.clear();this.tails.length=0;
        this.used=0;this.end();
    }
    start(id:string,slot:number,h:number,time:number):void{
        this.paths.set(id,{x:seatX(slot),y:castY(slot,h),hop:0,at:time,seed:slot*3});
    }
    contact(id:string,x:number,y:number,at:number):void{
        const from=this.paths.get(id);
        if(!from)return;
        this.tails.push({from,x,y,at});
        this.paths.set(id,{x,y,hop:from.hop+1,at,seed:from.seed+7});
    }
    begin(now:number,quiet:boolean):void{
        this.live.clear();
        this.used=0;
        for(let i=this.tails.length-1;i>=0;i--){
            const t=this.tails[i],age=now-t.at;
            if(age>=.24){this.tails.splice(i,1);continue;}
            // At 24 fps the handoff lasts about one frame, the contact glow lasts longer.
            if(age<.074)this.line(t.from,t.x,t.y,t.at,(1-age/.074)*(quiet?.46:1),quiet);
            const size=quiet?.59:.9;
            this.take().put('chargeHit',age*33,t.x,t.y,size,size,0,quiet?.54:1);
        }
    }
    head(id:string,x:number,y:number,now:number,quiet:boolean):void{
        const a=this.paths.get(id);
        if(!a)return;
        this.live.add(id);
        // Probe quickly, then cling to the moving lock. Only contact() can
        // generate an impact. Short hops can resolve within one simulation tick.
        const age=now-a.at;
        const duration=Math.max(.045,Math.min(.125,Math.hypot(x-a.x,y-a.y)/1800));
        const u=Math.max(0,Math.min(1,age/duration));
        const tx=a.x+(x-a.x)*u, ty=a.y+(y-a.y)*u;
        this.line(a,tx,ty,now,quiet?.48:1,quiet);
        const size=quiet?.56:.83;
        this.take().put('chargeTip',quiet?0:(age*24+a.seed)%8,tx,ty,size,size,0,quiet?.6:1);
    }
    end():void{
        this.paths.forEach((_,id)=>{if(!this.live.has(id))this.paths.delete(id);});
        for(let i=this.used;i<this.sprites.length;i++)this.sprites[i].hide();
    }
    private line(a:Anchor,x:number,y:number,time:number,alpha:number,quiet:boolean):void{
        const dx=x-a.x,dy=y-a.y,length=Math.hypot(dx,dy);
        if(length<1)return;
        const frame=quiet?0:Math.floor((time-a.at)*24+a.seed)%10;
        this.take().put('filament',frame,a.x,a.y,Math.min(1,.59+length/390),length/320,
            -Math.atan2(dx,-dy)*degrees,alpha);
    }
}
