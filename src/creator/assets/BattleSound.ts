import { AudioSource, Node } from 'cc';
import { StageArt, layer } from './StageArt';
import { VoiceBudget } from './VoiceBudget';
import type { Cue } from './Rehearsal';

const core:Record<string,string>={wind:'reel_vortex',water:'birth',fire:'reel_roar',thunder:'reel_storm'};
const innate:Record<string,string>={water:'bless',fire:'beam',ice:'reel_frost'};
const lift:Record<string,string>={wind:'reel_lift_wind',fire:'reel_lift_fire',ice:'reel_lift_ice',thunder:'reel_lift_thunder'};
const bolts=['reel_bolt0','reel_bolt1','reel_bolt2'];

// Scene-local sources. Avoid uninterruptible one-shot playback. Only music seeks.
export class BattleSound {
    readonly music:AudioSource;
    private budget?:VoiceBudget;
    private sources:Record<string,AudioSource> = Object.create(null);
    private channels:(AudioSource|undefined)[]=[];
    // One reservation per voice, no event references held across updates.
    private queued:(AudioSource|undefined)[]=[];
    private readonly order:number[]=[];
    private batchTimer?:ReturnType<typeof setTimeout>;
    private first?:AudioSource;
    private musicTimer?:ReturnType<typeof setTimeout>;
    private musicWanted=false;
    private readonly nextImpact:Record<string,number>=Object.create(null);
    // Slot zero may be reserved for a complete discharge. Keep other thunder
    // hits and the missing-clip fallback on the ordinary impact variants.
    private firstThunderImpact=0;
    private discharge=false;
    private readonly dragons=new Map<string,number>();
    private readonly accent:Cue={id:0,t:0,kind:''};
    // Preserve the phoenix call even if a dragon starts in this same simulation
    // update. Both voices still pass through the four-channel budget.
    private readonly bird:Cue={id:0,t:0,kind:'core',sound:'reel_wing'};
    private pendingBird=false;
    private dip=0;
    private dipAt=0;
    private candidate?:Cue;
    private best=-1;
    private closed=false;
    private enabled=false;
    private inOffer=false;
    private readonly offerKeys=['reel_offer_open','reel_offer_pick','reel_offer_confirm'];
    constructor(private parent:Node){
        this.music=this.source('Music');
    }
    private source(name:string):AudioSource{
        const source=layer(this.parent,name).addComponent(AudioSource);
        source.playOnAwake=false;
        return source;
    }
    /** Example: await audio.load(sceneArt). A missing sound never cancels the scene. */
    async load(art:StageArt):Promise<void>{
        const bank=await art.bank();
        if(this.closed)return;
        this.budget=new VoiceBudget(bank);
        this.channels=new Array(bank.voices);
        this.queued=new Array(bank.voices);
        this.music.loop=true;
        this.music.volume=bank.music;
        const pending=Object.keys(bank.clips).map(async name=>{
            try{
                const clip=await art.sound('sfx/'+name);
                if(this.closed)return;
                const s=this.source(name);
                s.volume=bank.clips[name].gain;
                s.clip=clip;
                this.sources[name]=s;
            }catch{if(!this.closed)console.warn('Missing sound',name);}
        });
        await Promise.all(pending);
        this.firstThunderImpact=bank.clips.reel_thunder0?.group==='discharge'?1:0;
        this.discharge=!!(this.firstThunderImpact&&this.sources.reel_thunder0);
        const music=await art.sound('soundtrack');
        if(!this.closed)this.music.clip=music;
    }
    /** D350. Example: sync(true,false) keeps musical time through a combat pause. */
    sync(musicOn:boolean,combatOn:boolean,choosing=false):void{
        if(this.closed)return;
        if(!combatOn)this.stopEffects();
        this.enabled=combatOn;
        const wasChoosing=this.inOffer;
        this.inOffer=musicOn&&choosing;
        if(!musicOn||wasChoosing&&!this.inOffer){
            for(const key of this.offerKeys){
                if(!musicOn||key!=='reel_offer_confirm')this.sources[key]?.stop();
            }
            if(this.budget)this.music.volume=this.budget.bank.music;
        }
        if(this.inOffer&&this.budget)this.music.volume=this.budget.bank.music*.708;
        if(!this.music.clip)return;
        // Pause immediately. Collapse rapid off/on changes until the old pause drains.
        const changed=this.musicWanted!==musicOn;
        this.musicWanted=musicOn;
        if(!musicOn){
            if(this.musicTimer===undefined&&(changed||this.music.playing)){
                this.music.pause();
                this.musicTimer=setTimeout(this.resumeMusic,0);
            }
        }else if(this.musicTimer===undefined&&!this.music.playing)this.music.play();
    }
    /** The hand animates while simulation time is frozen. Example: offerCue('pick'). */
    offerCue(key:'open'|'pick'|'confirm'):void{
        if(!this.inOffer||this.closed||!this.budget)return;
        const s=this.sources['reel_offer_'+key];
        if(!s)return;
        this.music.volume=this.budget.bank.music*(key==='confirm'?.575:.708);
        s.play();
    }
    private readonly resumeMusic=():void=>{
        this.musicTimer=undefined;
        if(!this.closed&&this.musicWanted&&this.music.clip&&!this.music.playing)this.music.play();
    };
    // The player can issue stop + play internally. Wait for its promise chain,
    // including other callers' microtasks, before restarting a stopped source.
    private scheduleBatch():void{
        if(this.batchTimer===undefined&&!this.closed)this.batchTimer=setTimeout(this.finishBatch,0);
    }
    private stopEffects():void{
        this.queued.fill(undefined);
        this.order.length=0;
        this.first=undefined;
        for(const s of this.channels)if(s){
            s.stop();
            this.scheduleBatch();
        }
        this.channels.fill(undefined);
        this.candidate=undefined;this.best=-1;this.pendingBird=false;
        this.dip=0;
        if(this.budget)this.music.volume=this.budget.bank.music;
        this.budget?.reset();
    }
    /** Called on run changes. Pauses close channels but preserve airborne dragons. */
    resetAttacks():void{
        this.dragons.clear();
        this.pendingBird=false;
        for(const k in this.nextImpact)this.nextImpact[k]=0;
    }
    // One reusable candidate per simulation update. No sound is reserved until flush().
    private offer(sound:string,kind:string,t:number,now:number):void{
        if(!this.enabled||!this.budget||!this.sources[sound])return;
        const rank=this.budget.score(sound,t,now-t,kind);
        if(rank<=this.best)return;
        this.best=rank;
        const cue=this.accent;
        cue.sound=sound;cue.kind=kind;cue.t=t;
        this.candidate=cue;
    }
    /** Use the actual cast form, e.g. launch('ice','core',t,now,id,ray.kind). */
    launch(god:string,role:string,t:number,now:number,id?:string,carrier?:string):void{
        if(role==='body'&&god==='thunder'&&this.discharge)return;
        if(role==='core'&&god==='ice'){
            if(carrier==='ice_ball')this.offer('reel_orb','core',t,now);
            if(carrier==='phoenix'&&this.enabled&&this.sources.reel_wing){
                this.bird.t=t;this.pendingBird=true;
            }
            return;
        }
        if(role==='core'&&god==='fire'&&id){
            for(const [key,at] of this.dragons)if(t-at>5)this.dragons.delete(key);
            this.dragons.set(id,t);
        }
        // Water has no lift in the film. A missed projectile never creates an impact.
        const name=role==='core'?core[god]:role==='innate'?innate[god]??lift[god]:
            god==='thunder'?lift[god]:undefined;
        if(name)this.offer(name,role,t,now);
    }
    /** The projectile is close enough for its lift transient to lead the contact. */
    approach(god:string,now:number):void{
        if(god==='thunder'&&this.discharge)return;
        if(lift[god])this.offer(lift[god],'body',now,now);
    }
    /** Example: hit(e.element,e.critical,e.at,now,e.attackId,e.segmentId) after a damaging contact. */
    hit(god:string,critical:boolean,t:number,now:number,attackId?:string,segmentId?:string):void{
        if(god==='thunder'&&this.discharge&&segmentId?.startsWith('chain:')){
            if(segmentId==='chain:0')this.offer('reel_thunder0',god,t,now);
            return;
        }
        if(attackId&&this.dragons.delete(attackId)){
            this.offer('reel_crush','impact',t,now);
            return;
        }
        const start=god==='thunder'?this.firstThunderImpact:0;
        const name=critical?'reel_crit_'+god:'reel_'+god+(this.nextImpact[god]||start);
        this.offer(name,god,t,now);
    }
    /** Example: strike(2,t,now) once at the third ground strike, irrespective of target count. */
    strike(index:number,t:number,now:number):void{
        if(bolts[index])this.offer(bolts[index],'strike',t,now);
    }
    // Restore the base gain on the simulation clock. The strongest active dip wins.
    private duck(now:number,depth:number):void{
        if(!this.budget||(!depth&&!this.dip))return;
        const hold=this.dip>2?.12:.04,release=this.dip>2?.34:.16;
        const u=Math.min(1,Math.max(0,(now-this.dipAt-hold)/release));
        let db=this.dip*(1+Math.cos(Math.PI*u))*.5;
        if(depth>db){
            this.dipAt=now;
            db=this.dip=depth;
        }else if(u===1)this.dip=0;
        this.music.volume=this.budget.bank.music*Math.pow(10,-db/20);
    }
    /** Example: audio.trigger(event,clock-event.t), once per event, never per redraw. */
    trigger(e:Cue,age:number):void{
        if(!this.enabled||!e.sound||!this.budget||!this.sources[e.sound])return;
        const rank=this.budget.score(e.sound,e.t,age,e.kind);
        if(rank>this.best){this.best=rank;this.candidate=e;}
    }
    /** Example: flush(now) immediately after scanning this update's events. Never queue losers. */
    flush(now:number):void{
        const e=this.candidate,bird=this.pendingBird;
        this.candidate=undefined;this.best=-1;this.pendingBird=false;
        if(!this.enabled||!this.budget)return;
        const depth=bird?this.admit(this.bird,now):0;
        this.duck(now,Math.max(depth,e?this.admit(e,now):0));
    }
    private admit(e:Cue,now:number):number{
        if(!this.budget||!e.sound)return 0;
        const slot=this.budget.take(e.sound,e.t,now-e.t,e.kind);
        if(slot<0)return 0;
        const clip=this.budget.bank.clips[e.sound];
        if(clip.group==='impact'){
            const start=e.kind==='thunder'?this.firstThunderImpact:0;
            this.nextImpact[e.kind]=((this.nextImpact[e.kind]||start)+1)%7;
        }
        this.play(slot,e);
        return clip.duck_db??0;
    }
    private play(slot:number,e:Cue):void{
        const s=this.sources[e.sound!];
        if(this.batchTimer===undefined){
            this.scheduleBatch();
            // Start an idle source synchronously. A replay can enqueue stop+play
            // in Cocos 3.8.8, so defer it until the final channel selection.
            if(!s.playing){
                const old=this.channels[slot];
                if(old!==s)old?.stop();
                const previous=this.channels.indexOf(s);
                if(previous>=0)this.channels[previous]=undefined;
                this.channels[slot]=this.first=s;
                s.play();
            }
        }
        const duplicate=this.queued.indexOf(s);
        if(duplicate>=0&&duplicate!==slot)this.queued[duplicate]=undefined;
        this.queued[slot]=s;
        // Keep the surviving requests in admission order, independent of slot.
        let n=0;
        for(let i=0;i<this.order.length;i++){
            const prev=this.order[i];
            if(prev!==slot&&prev!==duplicate)this.order[n++]=prev;
        }
        this.order[n]=slot;
        this.order.length=n+1;
    }
    // Several fixed updates can run before Web Audio drains its promise queue.
    // Retire losers before starting winners; never stop a voice moving slots.
    private readonly finishBatch=():void=>{
        this.batchTimer=undefined;
        if(this.closed||!this.enabled)return;
        for(let i=0;i<this.channels.length;i++){
            const old=this.channels[i];
            if(!old||old===this.queued[i])continue;
            if(this.queued.includes(old))this.channels[i]=undefined;
            else if(this.queued[i])old.stop();
        }
        for(let j=0;j<this.order.length;j++){
            const i=this.order[j],s=this.queued[i]!;
            this.channels[i]=s;
            if(s!==this.first)s.play();
        }
        this.queued.fill(undefined);
        this.order.length=0;
        this.first=undefined;
    };
    /** Example: audio.dispose() before releasing the parent scene and retained clips. */
    dispose():void{
        if(this.closed)return;
        this.closed=true;
        if(this.batchTimer!==undefined)clearTimeout(this.batchTimer);
        if(this.musicTimer!==undefined)clearTimeout(this.musicTimer);
        this.batchTimer=this.musicTimer=undefined;
        this.enabled=false;
        this.stopEffects();
        this.resetAttacks();
        this.music.stop();
        this.music.clip=null;
        for(const key of this.offerKeys)this.sources[key]?.stop();
        for(const key in this.sources)this.sources[key].clip=null;
    }
}
