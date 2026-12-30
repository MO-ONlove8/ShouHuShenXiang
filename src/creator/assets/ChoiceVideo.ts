// Single foreground video per game. The platform owns the video, never the entitlement.
export type Outcome='success'|'cancel'|'failed'|'unknown';
type Event={isEnded?:boolean;useFallbackSharePage?:boolean};
type Listener=(value?:Event)=>void;
interface Video {
    load():Promise<unknown>;
    show():Promise<unknown>;
    onClose(fn:Listener):void;
    offClose(fn:Listener):void;
    onError(fn:Listener):void;
    offError(fn:Listener):void;
    onLoad?(fn:Listener):void;
    offLoad?(fn:Listener):void;
}
export type Scope='choice'|'energy'|'expand'|'shop';
interface Placement {
    scopes?:Scope[];
    provider:'wx'|'tt';
    unit:string;
    host:{createRewardedVideoAd?:(options:{adUnitId:string;disableFallbackSharePage?:boolean})=>Video};
}
type HostGlobal={__tideChoiceVideo?:Placement;__tideTestAds?:boolean};
export type Attempt={id:string;scope?:Scope;choiceId?:string;runId?:string;offerId?:string;external?:boolean;status:string};
type Session={ticket:Attempt;showing:boolean;dispose:()=>void;abort:()=>void};
const loadMs=15000,closeMs=90000;

export class ChoiceVideo {
    private placement?:Placement;
    private active?:Session;
    private video?:Video;
    private hidden=false;
    private last?:{scope:Scope;outcome:Outcome};
    private closed=false;
    readonly native:boolean;
    /** Raw mini-game exports also fail closed if no packaging bridge is installed. */
    constructor(deferred:boolean,placement=(globalThis as HostGlobal).__tideChoiceVideo,
                testOnly=(globalThis as HostGlobal).__tideTestAds===true){
        this.placement=placement;
        this.native=deferred||!!placement||!testOnly;
    }
    /** Example: enabled('energy') controls both the button and the command. */
    enabled(scope:Scope):boolean{
        return !this.native || (this.available && (this.placement?.scopes??['choice']).includes(scope));
    }
    pending(scope:Scope):'pending'|'unknown'|''{
        const t=this.active?.ticket;
        return t && (t.scope??'choice')===scope ? (t.status==='unknown'?'unknown':'pending') : '';
    }
    feedback(scope:Scope):Outcome|''{
        return this.last?.scope===scope?this.last.outcome:'';
    }
    get busy():boolean{return !!this.active&&this.active.ticket.status!=='unknown';}
    get scope():Scope|undefined{return this.active ? this.active.ticket.scope??'choice':undefined;}
    clearFeedback():void{
        this.last=undefined;
    }
    get available():boolean{
        const p=this.placement;
        return !this.closed&&!this.active&&!!p?.unit&&typeof p.host?.createRewardedVideoAd==='function';
    }
    /** Never open the video in the background. A displayed video can itself hide the game. */
    suspend(hidden:boolean):void{
        this.hidden=hidden;
        if(hidden&&this.active&&!this.active.showing)this.active.abort();
    }
    /** Stop listening once the originating round ends. */
    reset():void{
        // The singleton supplies no attempt ID. Never give an unresolved close to a new round.
        if(this.active?.showing)this.closed=true;
        this.active?.dispose();
    }
    dispose():void{this.closed=true;this.reset();this.video=undefined;}

    /** Called only after a user's request is accepted. Unknown can later receive a definitive close. */
    play(ticket:Attempt,report:(ticket:Attempt,outcome:Outcome)=>void):void{
        const scope=ticket.scope??'choice';
        this.clearFeedback();
        const deliver=(outcome:Outcome)=>{
            ticket.status=outcome;
            this.last={scope,outcome};
            report(ticket,outcome);
        };
        if(!this.native||!this.enabled(scope)||this.hidden){deliver('failed');return;}
        const p=this.placement!;
        let ad:Video;
        try{
            ad=this.video??(this.video=p.host.createRewardedVideoAd!({
                adUnitId:p.unit,...(p.provider==='wx'?{disableFallbackSharePage:true}:{})
            }));
            if(!ad||!ad.offClose||!ad.offError)throw Error('Unsupported video lifecycle');
        }catch{deliver('failed');return;}
        let timer:ReturnType<typeof setTimeout>|undefined,uncertain=false;
        let displayed=false,early:Outcome|undefined;
        const dispose=()=>{
            if(this.active!==session)return;
            this.active=undefined;
            clearTimeout(timer);
            try{ad.offClose(close);}catch{}
            try{ad.offError(error);}catch{}
            try{ad.offLoad?.(loaded);}catch{}
        };
        const finish=(outcome:Outcome)=>{
            if(this.active!==session)return;
            if(outcome==='unknown'){
                if(uncertain)return;
                uncertain=true;
                clearTimeout(timer);
            }else dispose();
            deliver(outcome);
        };
        const error=()=>finish('failed');
        const loaded:Listener=value=>{if(value?.useFallbackSharePage)finish('failed');};
        const close:Listener=value=>{
            if(!session.showing)return;
            if(value?.useFallbackSharePage){finish('failed');return;}
            const outcome=value?.isEnded===true?'success':value?.isEnded===false?'cancel':'unknown';
            if(!displayed){
                if(!early||early==='unknown')early=outcome;
                return;
            }
            finish(outcome);
        };
        const session:Session={ticket,showing:false,dispose,abort:error};
        this.active=session;
        try{
            ad.onClose(close);ad.onError(error);
            if(ad.offLoad)ad.onLoad?.(loaded);
            timer=setTimeout(error,loadMs);
            void ad.load().then(value=>{
                if(this.active!==session)return;
                loaded(value as Event);
                if(this.active!==session||this.hidden)return;
                clearTimeout(timer);
                session.showing=true;
                timer=setTimeout(()=>finish('unknown'),closeMs);
                // show() resolving only means the SDK displayed something.
                return ad.show().then(()=>{
                    if(this.active!==session)return;
                    displayed=true;
                    if(early)finish(early);
                });
            }).catch(()=>finish('failed'));
        }catch{error();}
    }
}
