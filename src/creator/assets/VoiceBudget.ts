// Pure admission policy for combat audio. Lower ranks yield first. All times in seconds.
export interface Sample {
    duration:number;priority:number;gap:number;group:string;gain:number;repeat?:number;core_only?:boolean;
    // Alternate timbres share one repeat window. duck_db applies to admitted attacks only.
    family?:string;duck_db?:number;
}
export interface Bank {version:number;music:number;stale:number;voices:number;clips:Record<string,Sample>;holds?:Record<string,Record<string,number>>}
export class VoiceBudget {
    readonly bank:Bank;
    private readonly until:number[];
    private readonly rank:number[];
    private readonly names:string[];
    private readonly next:Record<string,number>=Object.create(null);
    private readonly repeatAt:Record<string,number>=Object.create(null);
    constructor(bank:Bank){
        if(bank.version!==1||!(bank.voices>0))throw Error('Bad audio configuration');
        this.bank=bank;
        this.until=new Array(bank.voices);
        this.rank=new Array(bank.voices);
        this.names=new Array(bank.voices);
        this.reset();
    }
    /** Example: voices.reset() on replay, hide or mute. */
    reset():void{
        this.until.fill(-1);this.rank.fill(0);this.names.fill('');
        for(const key in this.next)this.next[key]=-1;
        for(const key in this.repeatAt)this.repeatAt[key]=-1;
    }
    /** Example: compare score('critical',t,age) with other cues before committing one. */
    score(name:string,t:number,age:number,role?:string):number{
        const c=this.bank.clips[name];
        if(!c||age>this.bank.stale||c.group==='visual')return -1;
        // Ice shares one launch sample between basic, innate and phoenix casts.
        if(c.core_only&&role!=='core')return -1;
        if(this.next[c.group]>t+1e-7||this.repeatAt[c.family??name]>t+1e-7)return -1;
        return c.priority;
    }
    /** Example: take('storm', 5.85, 0.01) returns a channel or -1 to stay quiet. */
    take(name:string,t:number,age:number,role?:string):number{
        if(this.score(name,t,age,role)<0)return -1;
        const c=this.bank.clips[name];
        let free=-1,weak=0;
        for(let i=0;i<this.until.length;i++){
            if(this.names[i]===name){free=i;break;}
            if(this.until[i]<=t&&free<0)free=i;
            if(this.rank[i]<this.rank[weak]||this.rank[i]===this.rank[weak]&&this.until[i]<this.until[weak])weak=i;
        }
        if(free<0&&this.rank[weak]>=c.priority)return -1;
        const slot=free<0?weak:free;
        this.rank[slot]=c.priority;
        this.names[slot]=name;
        this.until[slot]=t+c.duration;
        this.next[c.group]=t+c.gap;
        if(c.repeat)this.repeatAt[c.family??name]=t+c.repeat;
        // Only an admitted sound can reserve space. Ignored events never postpone the next hit.
        const holds=this.bank.holds?.[c.group];
        if(holds)for(const group in holds){
            this.next[group]=Math.max(this.next[group]??-1,t+holds[group]);
        }
        return slot;
    }
}
