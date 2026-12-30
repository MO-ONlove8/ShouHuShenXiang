// Versioned, read-only V4 choreography. The presentation consumes timed events,
// never rolls a critical hit or awards currency. Replace this source with M1 in M2.5.
export interface Strip {
    w: number; h: number; ox: number; oy: number;
    cw: number; ch: number; cols: number; count: number;
}
// Time, feet, sheet, pose, opacity, angle, local vertical offset.
export type Pose = [number,number,number,string,number,number,number,number];
export interface Walk {
    start:number; end:number; phase:number; cycles:number; horizontal:number;
    first:number; frames:number; matchFold:boolean;
}
// Preserve the phase at the edges of a baked armor transition. Between edges
// a shorter viewport can remove a whole step without popping to the other foot.
export function gaitPhase(w:Walk, time:number, yScale:number):number {
    const ratio=Math.hypot(w.horizontal,Math.sqrt(1-w.horizontal*w.horizontal)*yScale);
    const skip=w.cycles*(1-ratio);
    const cycles=w.cycles-(w.matchFold?Math.round(skip):skip);
    return w.phase+cycles*(time-w.start)/(w.end-w.start);
}
export interface Part {
    kind: string; start: number; samples: number[][];
    track?: Pose[]; walks?:Walk[]; shadow?: number; flip?: number;
}
export function poseIndex(keys:Pose[],time:number):number {
    if (!keys.length || time < keys[0][0]) return -1;
    let lo=0, hi=keys.length;
    while (lo+1<hi) {
        const mid=(lo+hi)>>>1;
        if (keys[mid][0]<=time) lo=mid;
        else hi=mid;
    }
    return lo;
}
export interface Hit { time: number; x: number; y: number; value: number; critical: boolean; boss: boolean }
export interface Travel { x: number; y: number; t: number; dx: number; dy: number }
export interface Shot extends Travel { arr: number; stop: number; k: number }
export interface Effect extends Travel { key: string; duration: number; loss?: number }
export interface Choreography {
    events?: Cue[];
    version: number; rate: number; duration: number; bossMax?: number;
    actors: Part[]; heroes: { kind:string; x:number; poses:number[][] }[];
    hud: number[][]; numbers: Hit[]; effects: Effect[]; shots: Shot[];
    strips: Record<string,Strip>;
}
// V2 payload references are local to one scene. Each run gets a fresh cursor.
// 'cast' links a launch and its resolved impact without inferring hits from flight.
export interface Cue {
    id:number; t:number; kind:string; sound?:string; cast?:string;
    fx?:number[]; shot?:number; hit?:number; actor?:number; meter?:number;
    pose?:number[];
}
export class Rehearsal {
    time=0;
    paused=false;
    private cursor=0;
    private meter=0;
    private testCritical=true;
    readonly data:Choreography;
    readonly effects:Effect[]=[];
    readonly shots:Shot[]=[];
    readonly poses:number[][]=[];
    readonly visible:boolean[];
    private readonly events:Cue[];
    constructor(data:Choreography){
        this.data=data;
        if(!Number.isFinite(data.duration)||!(data.duration>0)||!data.hud.length)throw Error('Invalid scene data');
        if(data.version===2&&data.events){
            this.events=data.events;
            for(let i=0;i<this.events.length;i++){
                const e=this.events[i];
                if(e.id!==i||!(e.t>=0&&e.t<data.duration)||(i&&e.t<this.events[i-1].t))
                    throw Error('Unordered or duplicate cue '+i);
            }
        }else if(data.version===1){
            // Legacy v1 fixtures still dispatch their meters and hits in order.
            const list:Cue[]=[];
            data.numbers.forEach((h,hit)=>list.push({id:0,t:h.time,kind:'impact',hit}));
            data.hud.forEach((h,meter)=>list.push({id:0,t:h[0],kind:'meter',meter}));
            data.effects?.forEach((e,index)=>list.push({id:0,t:e.t,kind:'effect',fx:[index]}));
            data.shots?.forEach((s,shot)=>list.push({id:0,t:s.t,kind:'launch',shot}));
            data.heroes?.forEach((h,i)=>h.poses.forEach(p=>list.push({id:0,t:p[0]-.35,kind:'gesture',pose:[i,...p]})));
            this.events=list.sort((a,b)=>a.t-b.t);
            this.events.forEach((e,i)=>e.id=i);
        }else throw Error('Unsupported scene version');
        this.visible=new Array(data.actors?.length??0);
        this.restart();
    }
    get hud():number[]{return this.data.hud[this.meter];}
    restart():void{
        this.cursor=this.time=this.meter=0;
        this.effects.length=this.shots.length=this.poses.length=0;
        this.visible.fill(true);
        for(const e of this.events)if(e.actor!==undefined)this.visible[e.actor]=false;
        this.testCritical=true;this.paused=false;
    }
    private consume(until:number,emit:(h:Hit)=>void,cue?: (e:Cue,age:number)=>void,expired=false):void{
        this.time=until;
        const data=this.data;
        let count=0;
        for(const e of this.effects)if(e.t+e.duration>until)this.effects[count++]=e;
        this.effects.length=count;count=0;
        for(const s of this.shots)if(s.stop>=until)this.shots[count++]=s;
        this.shots.length=count;count=0;
        for(const p of this.poses)if(p[1]+.35>=until)this.poses[count++]=p;
        this.poses.length=count;
        while(this.cursor<this.events.length&&this.events[this.cursor].t<=until){
            const e=this.events[this.cursor++];
            if(e.meter!==undefined)this.meter=e.meter;
            if(e.actor!==undefined)this.visible[e.actor]=true;
            if(e.pose&&e.pose[1]+.35>=until)this.poses.push(e.pose);
            if(e.fx)for(const i of e.fx){
                const fx=data.effects[i];
                if(fx.t+fx.duration>until)this.effects.push(fx);
            }
            if(e.shot!==undefined&&data.shots[e.shot].stop>=until)this.shots.push(data.shots[e.shot]);
            if(e.hit!==undefined)emit(data.numbers[e.hit]);
            cue?.(e,expired?Infinity:until-e.t);
        }
    }
    // Flush the outgoing cycle before resetting views and entering the next one.
    tick(dt:number,emit:(h:Hit)=>void,cue?:(e:Cue,age:number)=>void,reset?:(remaining:number)=>void):boolean{
        if(this.paused||!Number.isFinite(dt)||dt<=0)return false;
        let next=this.time+dt;
        const duration=this.data.duration,loop=next+1e-9>=duration;
        if(loop){
            // A large seek discards entirely unseen cycles. Do not replay their audio.
            this.consume(duration,emit,cue,true);
            next=next<duration?0:next%duration;
            this.restart();
            reset?.(next);
        }
        this.consume(next,emit,cue);
        return loop;
    }
    sample():boolean {
        const result=this.testCritical;
        if(!this.paused)this.testCritical=!result;
        return result;
    }
}
