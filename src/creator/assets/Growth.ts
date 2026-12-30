// D300, D336, FR-456. Plain account state shared by the client and the transaction service.
const gods=['wind','thunder','water','fire','ice'];
const natural=(v:number)=>Number.isSafeInteger(v)&&v>=0;
const validId=(id:unknown)=>typeof id==='string'&&id.length>0;
const validStage=(stage:number,passed:number)=>natural(stage)&&stage>=1&&stage<=passed+1;
const validSeason=(s:unknown)=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&s>='1970-01';
const blank=():Record<string,number>=>({wind:0,thunder:0,water:0,fire:0,ice:0});
const clone=(v:any)=>JSON.parse(JSON.stringify(v));
const seasonOf=(date:Date)=>date.toISOString().slice(0,7);
function nextMonth(value:string):string {
    const d=new Date(value+'-01T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth()+1);
    return seasonOf(d);
}

/** Construct from server-owned data or a separate offline slot. */
export class Growth {
    static readonly previousReward='上季战果 · 不计入本季';
    readonly rules:any;
    energy:number;
    balance:number;
    preference='wind';
    counts=blank();
    passed=0;
    stage=1;
    serial=0;
    season:string;
    inherited=0;
    maintenance=false;
    active:any=null;
    private recoveryAt:number;
    private claimed=new Set<number>();
    private through=0;
    private records=new Map<string,string>();
    private archive:any[]=[];
    constructor(rules:any,saved:any=null,now=Date.now()){
        this.rules=rules;
        this.season=seasonOf(this.date(now));
        this.energy=rules.initial_energy;
        this.balance=rules.initial_balance;
        this.recoveryAt=now;
        if(saved!=null)this.load(clone(saved));
        this.tick(now);
    }
    private date(now:number){
        if(!natural(now))throw Error('Invalid time');
        return new Date(now+this.rules.timezone_hours*3600000);
    }
    private version(season:string){
        const rows=this.rules.calendar.filter((c:any)=>c.from<=season);
        const key=rows[rows.length-1]?.version;
        if(!this.rules.versions[key])throw Error('Missing season rules');
        return key;
    }
    private get table(){return this.rules.versions[this.version(this.season)];}
    private validProgress(row:any){
        return validSeason(row?.season)&&natural(row.passed)&&natural(row.balance)&&this.valid(row.counts)&&
            natural(row.through)&&row.through<=row.passed&&Array.isArray(row.claimed)&&
            row.claimed.every((g:number)=>natural(g)&&g>row.through&&g<=row.passed)&&
            new Set(row.claimed).size===row.claimed.length;
    }
    private validArchive(s:any,records:Map<string,string>){
        const tails=new Set<string>();
        let inherited=0;
        for(let i=0;i<s.archive.length;i++){
            const row=s.archive[i],next=s.archive[i+1]??s;
            // The archive stores the inheritance rules of the destination season.
            if(!this.validProgress(row)||row.passed<inherited||!natural(row.h)||row.h>row.passed||
               row.next!==nextMonth(row.season)||row.next!==next.season||row.version!==this.version(row.next))return false;
            inherited=row.h;
            const tail=row.tail;
            if(tail===undefined)continue;
            if(!validId(tail?.runId)||!records.get(tail.runId)||tails.has(tail.runId)||
               !validStage(tail.stage,row.passed)||!natural(tail.amount)||typeof tail.first!=='boolean'||
               (tail.first&&tail.stage<=row.passed))return false;
            tails.add(tail.runId);
        }
        return inherited===s.inherited;
    }
    private validActive(s:any,records:Map<string,string>){
        const a=s.active;
        if(a===null)return true;
        if(!validId(a?.runId)||records.has(a.runId)||!validSeason(a.season)||a.version!==this.version(a.season)||
           !natural(a.passed)||!validStage(a.stage,a.passed)||!natural(a.base)||!this.valid(a.counts)||
           a.preference!==s.preference)return false;
        // A run spanning midnight still belongs to its original season and training snapshot.
        const owner=a.season===s.season?s:s.archive.find((row:any)=>row.season===a.season);
        return !!owner&&!owner.tail&&owner.passed===a.passed&&(owner!==s||a.stage===s.stage)&&
            gods.every(g=>owner.counts[g]===a.counts[g]);
    }
    private load(s:any){
        if(s.schema_version!==this.rules.schema_version||!this.validProgress(s)||s.version!==this.version(s.season)||
           ![s.energy,s.recoveryAt,s.serial,s.inherited].every(natural)||s.energy>this.rules.energy_limit||
           !validStage(s.stage,s.passed)||s.inherited>s.passed||!gods.includes(s.preference)||
           !Array.isArray(s.archive)||!Array.isArray(s.records)||s.records.some((r:any)=>!Array.isArray(r)||r.length!==2||
           !validId(r[0])||typeof r[1]!=='string'))throw Error('Invalid growth data');
        const records=new Map<string,string>(s.records);
        if(records.size!==s.records.length||!this.validArchive(s,records)||!this.validActive(s,records))
            throw Error('Invalid growth data');
        for(const k of ['season','energy','balance','passed','serial','stage','inherited','preference','counts','through',
            'recoveryAt','active','archive'])(this as any)[k]=s[k];
        this.claimed=new Set(s.claimed);
        this.records=records;
    }
    snapshot(){
        return clone({schema_version:this.rules.schema_version,version:this.version(this.season),season:this.season,
            energy:this.energy,recoveryAt:this.recoveryAt,balance:this.balance,counts:this.counts,passed:this.passed,
            inherited:this.inherited,stage:this.stage,serial:this.serial,preference:this.preference,through:this.through,
            claimed:Array.from(this.claimed),records:Array.from(this.records),archive:this.archive,active:this.active});
    }
    /** Rebuild once for each actual month missed, keeping the previous season separate. */
    private rollover(next:string){
        const version=this.version(next),r=this.rules.versions[version];
        let weight=0,last=0;
        for(let i=0;i<r.inherit_percent.length;i++){
            const bound=Math.min(this.passed,r.inherit_breaks[i]??this.passed);
            weight+=(bound-last)*r.inherit_percent[i];
            last=bound;
        }
        if(!natural(weight))throw Error('Invalid inheritance');
        const h=Math.floor(weight/100);
        this.archive.push({season:this.season,passed:this.passed,through:this.through,claimed:Array.from(this.claimed),
            balance:this.balance,counts:this.counts,next,version,h});
        this.passed=this.inherited=h;this.stage=h+1;
        this.balance=0;this.counts=blank();this.claimed.clear();this.through=0;this.season=next;
    }
    tick(now:number):boolean{
        const d=this.date(now),current=seasonOf(d);
        const gate=d.getUTCDate()===1&&d.getUTCHours()<this.rules.maintenance_until_hour;
        let changed=gate!==this.maintenance||current>this.season;
        if(current>=this.season)this.maintenance=gate;
        while(current>this.season)this.rollover(nextMonth(this.season));
        const {natural_limit,recovery_ms}=this.rules;
        if(this.energy<natural_limit&&now>=this.recoveryAt+recovery_ms){
            const n=Math.floor((now-this.recoveryAt)/recovery_ms);
            this.energy=Math.min(natural_limit,this.energy+n);
            this.recoveryAt=this.energy===natural_limit?now:this.recoveryAt+n*recovery_ms;
            changed=true;
        }
        return changed;
    }
    remaining(now:number){
        return this.energy>=this.rules.natural_limit?0:Math.max(0,Math.ceil((this.recoveryAt+this.rules.recovery_ms-now)/1000));
    }
    spend(now:number){
        this.tick(now);
        if(this.maintenance||this.energy<this.rules.entry_cost)return false;
        if(this.energy>=this.rules.natural_limit)this.recoveryAt=Math.max(now,this.recoveryAt);
        this.energy-=this.rules.entry_cost;return true;
    }
    topUp(now:number){
        this.tick(now);
        if(this.energy+this.rules.ad_energy>this.rules.energy_limit||this.maintenance)return false;
        this.energy+=this.rules.ad_energy;return true;
    }
    private valid(counts:any){
        if(!counts||Object.keys(counts).length!==gods.length||gods.some(k=>!natural(counts[k])))return false;
        const t=this.rules.training,a=gods.map(k=>this.rules.base_attack+counts[k]*t.attack_step);
        return Math.max(...a)*t.gap_denominator<=Math.min(...a)*t.gap_numerator;
    }
    train(god:string,_?:any):string{
        if(!gods.includes(god)||this.active||this.maintenance)return '当前不可培养';
        if(this.balance<this.rules.training.cost)return '培养资源不足';
        const next={...this.counts,[god]:this.counts[god]+1};
        if(!this.valid(next))return '请先培养攻击最低的神灵';
        this.balance-=this.rules.training.cost;this.counts=next;return '';
    }
    favor(god:string){
        if(!gods.includes(god)||this.maintenance||this.active)return false;
        this.preference=god;return true;
    }
    select(stage:number){
        if(!natural(stage)||stage<1||stage>this.passed+1||this.active||this.maintenance)return false;
        this.stage=stage;return true;
    }
    get cleared(){return this.stage<=this.passed;}
    get chest(){return this.chestState(this.stage)==='pending';}
    get pendingCount(){return this.passed-this.through-this.claimed.size;}
    chestState(g:number){
        if(!natural(g)||!g||g>this.passed)return 'locked';
        return g<=this.through||this.claimed.has(g)?'claimed':'pending';
    }
    value(g:number){return g<=this.table.early_through?this.table.first_reward:this.table.later_reward;}
    private credit(amount:number){
        if(!natural(amount)||!natural(this.balance+amount))throw Error('Invalid credit');
        this.balance+=amount;
    }
    claim(g=this.stage){
        if(this.maintenance||this.active||this.chestState(g)!=='pending')return false;
        this.credit(this.value(g));this.claimed.add(g);
        while(this.claimed.delete(this.through+1))this.through++;
        return true;
    }
    claimAll(){
        if(this.maintenance||this.active||!this.pendingCount)return 0;
        const r=this.table;
        const sum=(g:number)=>Math.min(g,r.early_through)*r.first_reward+Math.max(0,g-r.early_through)*r.later_reward;
        let amount=sum(this.passed)-sum(this.through);
        this.claimed.forEach(g=>amount-=this.value(g));
        this.credit(amount);this.through=this.passed;this.claimed.clear();return amount;
    }
    start(runId:string,stage:number,now:number){
        this.tick(now);
        if(!runId||this.records.has(runId)||this.energy<this.rules.entry_cost||!this.select(stage)||!this.spend(now))return null;
        const r=this.table;
        const base=stage>this.passed?this.value(stage):stage>this.passed-r.recent_stages?
            Math.floor(this.value(stage)*r.recent_percent/100):r.replay_reward;
        this.active={runId,stage,base,season:this.season,passed:this.passed,version:this.version(this.season),
            counts:{...this.counts},preference:this.preference};
        return clone(this.active);
    }
    abandon(runId:string){
        if(!this.active||this.active.runId!==runId)return false;
        this.records.set(runId,'');this.active=null;return true;
    }
    /** Input is a verified terminal frame. The caller commits market and profile together. */
    settle(frame:any,now=Date.now()):string{
        this.tick(now);
        const {runId,result,kills}=frame,a=this.active;
        if(this.records.has(runId))return this.records.get(runId)!;
        if(frame.reopened||!a||a.runId!==runId||!['victory','defeat'].includes(result?.outcome))return '';
        const r=this.rules.versions[a.version];
        if(!natural(kills)||kills>r.enemy_count)return '';
        const won=result.outcome==='victory',first=won&&a.stage>a.passed;
        const amount=won?a.base:frame.defeatReward>0?Math.max(1,Math.floor(a.base*kills/(r.enemy_count*r.defeat_divisor))):0;
        const tail=this.season!==a.season;
        if(tail){
            const old=this.archive.find(row=>row.season===a.season);
            if(!old)throw Error('Missing previous season');
            old.tail={runId,stage:a.stage,first,amount};
            if(!first)old.balance+=amount;
        }else if(first){
            this.passed=a.stage;this.stage=this.passed+1;
        }else this.credit(amount);
        const message=tail?Growth.previousReward:first?'首通宝箱 '+amount+' · 回首页领取':
            amount?'培养资源 +'+amount:'前两波未清完 · 无培养奖励';
        this.records.set(runId,message);this.active=null;
        return message;
    }
}
