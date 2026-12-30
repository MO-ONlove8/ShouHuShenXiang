import { AudioSource, Node } from 'cc';
import { StageArt, layer } from './StageArt';
import { VoiceBudget } from './VoiceBudget';
import type { Cue } from './Rehearsal';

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
    private candidate?:Cue;
    private best=-1;
    private closed=false;
    private enabled=false;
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
        const music=await art.sound('soundtrack');
        if(!this.closed)this.music.clip=music;
    }
    /** D350. Example: sync(true,false) keeps musical time through a combat pause. */
    sync(musicOn:boolean,combatOn:boolean):void{
        if(this.closed)return;
        if(!combatOn)this.stopEffects();
        this.enabled=combatOn;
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
        this.candidate=undefined;this.best=-1;
        this.budget?.reset();
    }
    /** Example: audio.trigger(event,clock-event.t), once per event, never per redraw. */
    trigger(e:Cue,age:number):void{
        if(!this.enabled||!e.sound||!this.budget||!this.sources[e.sound])return;
        const rank=this.budget.score(e.sound,e.t,age,e.kind);
        if(rank>this.best){this.best=rank;this.candidate=e;}
    }
    /** Example: flush(now) immediately after scanning this update's events. Never queue losers. */
    flush(now:number):void{
        const e=this.candidate;
        this.candidate=undefined;this.best=-1;
        if(!this.enabled||!e?.sound||!this.budget)return;
        const slot=this.budget.take(e.sound,e.t,now-e.t,e.kind);
        if(slot>=0)this.play(slot,e);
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
        this.music.stop();
        this.music.clip=null;
        for(const key in this.sources)this.sources[key].clip=null;
    }
}
