import {createEngine,growthRules,serviceRules,stageInfo} from './CombatCore';
import type {ChoiceVideo,Attempt,Outcome,Scope} from './ChoiceVideo';
import {Growth} from './Growth';
import {Account} from './Account';

// The generated JS adds these fields after construction, so TS cannot infer them.
type RunEngine=ReturnType<typeof createEngine>&{
    authoritative?:boolean;
    frozenInventory?:Record<string,number>;
    market:{open(time:number,result:unknown):void;showing:boolean;closed:boolean;received:unknown;resultView:unknown};
};
const slot='tide.campaign.m3.v1';
type Store={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void;
    readonly length?:number;key?:(index:number)=>string|null};
type Commit={ptr:'a'|'b';raw:string};
type SidebarBridge={supported:boolean;visitAt:number;amount:number;open:(fail:()=>void)=>void};
type SidebarState={readonly state:'go'|'ready'|'full'|'claimed'|'blocked';readonly amount:number};
function sidebarBridge(){
    const host=globalThis as {GameGlobal?:{__m5Sidebar?:SidebarBridge};__m5Sidebar?:SidebarBridge};
    return host.GameGlobal?.__m5Sidebar??host.__m5Sidebar;
}

/** Only the pointed-to slot is authoritative. An older backup may still contain spent assets. */
class LocalSlots {
    private head?:Commit;
    private pending?:Commit;
    private firstWrite?:string;
    private storage:Store;
    private key:string;
    constructor(storage:Store,key:string){this.storage=storage;this.key=key;}
    private name(ptr:string){return this.key+'.'+ptr;}
    private read(key:string){
        const raw=this.storage.getItem(key);
        if(raw!==null&&typeof raw!=='string')throw Error('unavailable');
        if(raw!==null&&raw!=='')return raw;
        // wx/tt can return '' for a missing key. An indexed but unreadable key is never new.
        const {length}=this.storage;
        if(!this.storage.key||length===undefined||!Number.isSafeInteger(length)||length<0)throw Error('index');
        for(let i=0;i<length;i++){
            const name=this.storage.key(i);
            if(typeof name!=='string'||name===key)throw Error('empty');
        }
        return null;
    }
    load(){
        const ptr=this.read(this.key);
        if(ptr===null){
            if(this.read(this.name('a'))!==null||this.read(this.name('b'))!==null)throw Error('orphan');
            return null;
        }
        if(ptr!=='a'&&ptr!=='b')throw Error('pointer');
        const raw=this.read(this.name(ptr));
        if(raw===null)throw Error('slot');
        const data=JSON.parse(raw);
        // D365. A v2 record without a valid ledger must never re-enable a claim.
        if(!data?.profile||!data.market||
            !(data.version===1&&data.sidebarDay===undefined||
              data.version===2&&Number.isSafeInteger(data.sidebarDay)&&data.sidebarDay>=0&&
              data.sidebarDay<=data.market.shop?.day))throw Error('cache');
        this.head={ptr,raw};
        return data;
    }
    private matches(ptr:string|null){
        if(this.head)return ptr===this.head.ptr&&this.storage.getItem(this.name(ptr))===this.head.raw;
        return ptr===null&&this.read(this.name('b'))===null&&
            this.read(this.name('a'))===(this.pending?.raw??null);
    }
    private pointer(){return this.head?this.storage.getItem(this.key):this.read(this.key);}
    // After a lost acknowledgement the candidate may already be live. Never rewrite its bytes.
    private confirm(candidate:Commit):boolean{
        const {ptr,raw}=candidate,name=this.name(ptr);
        const current=this.pointer();
        if(this.storage.getItem(name)!==raw)return false;
        if(current!==ptr){
            if(!this.matches(current))return false;
            this.storage.setItem(this.key,ptr);
        }
        if(this.storage.getItem(this.key)!==ptr||this.storage.getItem(name)!==raw)throw Error('pointer');
        this.head=candidate;
        this.pending=undefined;
        return true;
    }
    /** False means another writer or an inconsistent read. Stop writing until a fresh load. */
    commit(raw:string):boolean{
        // The first write can reach disk before setItem or its readback throws.
        // Only this instance can prove which orphan it attempted, before any pointer write.
        if(this.firstWrite!==undefined){
            if(this.pointer()!==null||this.read(this.name('b'))!==null)return false;
            const stored=this.read(this.name('a'));
            if(stored!==null){
                if(stored!==this.firstWrite)return false;
                this.pending={ptr:'a',raw:stored};
            }
            this.firstWrite=undefined;
        }
        if(this.pending&&!this.confirm(this.pending))return false;
        if(this.head?.raw===raw)return true;
        if(!this.matches(this.pointer()))return false;
        const ptr=this.head?.ptr==='a'?'b':'a',name=this.name(ptr);
        if(!this.head)this.firstWrite=raw;
        this.storage.setItem(name,raw);
        if(this.storage.getItem(name)!==raw)throw Error('write');
        this.firstWrite=undefined;
        this.pending={ptr,raw};
        return this.confirm(this.pending);
    }
    /** A failed grant must not later be replayed by an unrelated save. */
    commitGrant(raw:string):'ok'|'retry'|'conflict'{
        try{return this.commit(raw)?'ok':'conflict';}
        catch{
            const candidate=this.pending;
            this.pending=undefined;
            // The pointer may have switched before the host threw. Verify without writing.
            try{
                const ptr=this.pointer();
                if(candidate&&ptr===candidate.ptr&&this.storage.getItem(this.name(ptr))===raw){
                    this.head=candidate;
                    return 'ok';
                }
                if(this.matches(ptr))return 'retry';
            }catch{ /* Unknown commit outcome. Only a fresh load can resolve it. */ }
            return 'conflict';
        }
    }
}
const writes=['selectStage','train','favor','claimChest','claimAll','start','abandon','shop','openShop'];
const inputs=['summon','merge','openChoices','choice','useDaily','pause','resume'];

/** Local sandbox and remote accounts never share an asset store. */
export class LocalGame {
    engine:any;
    profile!:Growth;
    warning='';
    reward='';
    busy=false;
    private slots?:LocalSlots;
    private sidebarDay?:number;
    private sidebarView?:SidebarState;
    private key:string;
    private ticket?:Attempt;
    private account?:Account;
    private log:any[]=[];
    private seed:number;
    private runStage=1;
    private lastSync=0;
    private syncing=false;
    private checkId=0;
    private disconnected=false;
    private resuming=false;
    private identityStatus:'ready'|'pending'|'expired'|'signedOut'='ready';
    private spectator=false;
    private readOnly=false;
    private destroyed=false;
    private video?:ChoiceVideo;
    private changed:()=>void;
    private guideId='';
    /** Scope local tutorial state to a device sandbox or a stable opaque account key. */
    get teachingKey(){return this.online?(this.guideId?'online.'+this.guideId:''):this.key;}
    get online(){return !!this.account;}
    get platform(){return !!this.account?.platform;}
    get verifyingIdentity(){return this.identityStatus!=='ready';}
    get identityExpired(){return this.identityStatus==='expired';}
    get signedOut(){return this.identityStatus==='signedOut';}
    get viewOnly(){return this.readOnly;}
    now(){return this.account?.now()??Date.now();}
    constructor(storage:Store,seed:number,video?:ChoiceVideo,changed=()=>{}){
        this.video=video;this.changed=changed;this.seed=seed;
        this.key=video?.native===false?slot+'.simulation':slot;
        if(Account.configured()){this.account=new Account();return;}
        try{
            const slots=new LocalSlots(storage,this.key);
            const s=slots.load();
            this.profile=new Growth(growthRules,s?.profile,this.now());
            if(this.profile.active)this.profile.abandon(this.profile.active.runId);
            this.engine=this.make(s?.market);
            this.sidebarDay=s?.sidebarDay;
            this.slots=slots;
        }catch{
            this.warning='原存档无法读取，当前仅临时试玩';
            this.profile=new Growth(growthRules,null,this.now());this.engine=this.make();
        }
        this.save();
    }
    async connect(interactive=true){
        if(!this.account||this.destroyed)return;
        const checkId=this.checkId;
        const data=await this.account.login(interactive);
        if(this.destroyed||checkId!==this.checkId)return;
        this.restore(data,'login');
        this.lastSync=Date.now();
    }
    dispose(){this.destroyed=true;}
    private make(market?:any,run?:any,profile=this.profile,time?:number){
        let serial=0;
        const e=createEngine(run?.seed??this.seed,'live',{
            stage:run?.stage??profile.stage,clock:()=>time??this.now(),market,externalAds:this.video?.native!==false,
            training:()=>run?.counts??profile.counts,
            identity:()=>run?(serial++?run.runId+'-'+serial:run.runId):String(++profile.serial)
        }) as RunEngine;
        time=undefined;
        if(this.account){e.authoritative=true;e.frozenInventory=run?.inventory;}
        return e;
    }
    private restore(data:any,op='',before?:any){
        const login=op==='login',same=data.guideKey===this.guideId;
        if((!same&&!login)||(same&&data.revision<this.account!.revision))throw Error('STALE_SAVE');
        // Validate both halves before replacing the previous profile, guide, session or engine.
        const profile=new Growth(growthRules,data.profile,data.time);
        const start=data.result?.start;
        if(start&&(!data.writable||start.runId!==data.runId||start.stage!==profile.active?.stage))throw Error('START');
        const next=this.make(data.market,start,profile,data.time);
        if(start&&!next.handle('start',{preference:start.preference}).accepted)throw Error('START');
        if(op==='settle'||op==='openShop'){
            next.market.open(data.time,op==='settle'?before:null);
        }
        if(op==='shop'&&before){
            next.market.showing=true;next.market.closed=data.result.closed;
            next.market.received=data.result.received;next.market.resultView=before;
        }
        this.account!.accept(data,login);
        if(login&&!same&&this.guideId){
            this.ticket=undefined;
            this.video?.reset();
            this.video?.clearFeedback();
        }
        this.guideId=data.guideKey;
        this.profile=profile;
        if(login)this.spectator=!data.writable&&!!data.runId;
        this.readOnly=!data.writable||!!(data.runId&&!start);
        this.warning=this.readOnly?(data.writable?'正在核对上局记录':
            data.runId?'其他设备正在游戏 · 当前只读':'账号已在其他设备登录 · 当前只读'):'';
        if(start||login){this.runStage=start?.stage??profile.stage;this.log=[];this.reward='';}
        if(op==='settle'||op==='openShop')this.reward=data.result?.reward??'';
        if(op==='settle'&&this.engine.battle)this.engine.market=next.market;
        else this.engine=next;
    }
    describe(frame:any){
        const info=stageInfo(this.runStage);
        frame.stage=this.runStage;frame.stageName=info.name;frame.realmIndex=info.realmIndex;
    }
    private snapshot(day=this.sidebarDay,bonus=0){
        const profile=this.profile.snapshot();
        profile.energy+=bonus;
        return JSON.stringify({version:day===undefined?1:2,sidebarDay:day,profile,market:this.engine.market.snapshot()});
    }
    save():void{
        if(!this.slots)return;
        try{
            const next=this.snapshot();
            if(!this.slots.commit(next)){
                this.slots=undefined;
                this.warning='存档已变化，当前仅临时试玩';
            }else this.warning='';
        }catch{this.warning='本机保存失败，请勿关闭页面';}
    }
    // D365 / FR-484. Same local day boundary as the daily shop, independent of season.
    private gameDay(time:number){
        const {utc_offset_hours,reset_hour}=this.engine.data.dailyItems;
        return Math.floor((time+(utc_offset_hours-reset_hour)*3600000)/86400000);
    }
    /** Read the current lobby offer. Only the host can supply the latest visit. */
    sidebar():SidebarState|null{
        const bridge=sidebarBridge();
        if(bridge?.supported!==true||typeof bridge.open!=='function'||this.online||this.destroyed||
            this.key!==slot||this.engine.battle||this.engine.market.showing)return null;
        const {amount,visitAt}=bridge,now=this.now(),day=this.gameDay(now);
        if(!Number.isSafeInteger(amount)||amount<=0||amount>growthRules.energy_limit)return null;
        let state:SidebarState['state'];
        if(!this.slots||this.warning||this.waiting||this.viewOnly||this.video?.busy||
           this.profile.maintenance||this.profile.active||day<this.engine.market.day)state='blocked';
        else if(this.sidebarDay!==undefined&&day<=this.sidebarDay)state='claimed';
        else if(!Number.isSafeInteger(visitAt)||visitAt<=0||visitAt>now||this.gameDay(visitAt)!==day)state='go';
        else state=this.profile.energy+amount>growthRules.energy_limit?'full':'ready';
        if(this.sidebarView?.state!==state||this.sidebarView.amount!==amount)
            this.sidebarView=Object.freeze({state,amount});
        return this.sidebarView;
    }
    /** A successful jump never grants anything. Wait for a new host show event. */
    openSidebar(fail:()=>void):void{
        if(this.sidebar()?.state!=='go'){fail();return;}
        try{sidebarBridge()!.open(fail);}catch{fail();}
    }
    private claimSidebar(){
        const frame=this.engine.frame(),reject={accepted:false,frame};
        if(this.online||this.destroyed||frame.phase!=='lobby'||!this.slots||this.warning)return reject;
        this.poll(); // Apply natural recovery, season transitions and daily shop reset first.
        const offer=this.sidebar(),day=this.engine.market.day;
        if(offer?.state!=='ready'||day!==this.gameDay(this.now()))return reject;
        const status=this.slots.commitGrant(this.snapshot(day,offer.amount));
        if(status!=='ok'){
            if(status==='conflict'){
                this.slots=undefined;
                this.warning='存档状态未确认，请重新打开游戏';
            }else this.warning='本机保存失败，请勿关闭页面';
            return reject;
        }
        this.profile.energy+=offer.amount;
        this.sidebarDay=day;
        return {accepted:true,frame,amount:offer.amount};
    }
    private tickProfile(now:number):boolean{
        const season=this.profile.season;
        const changed=this.profile.tick(now);
        if(this.reward&&season!==this.profile.season)this.reward=Growth.previousReward;
        return changed;
    }
    poll():boolean{
        if(this.online){
            if(Date.now()-this.lastSync>=serviceRules.heartbeat_ms)this.sync();
            return false;
        }
        const changed=this.engine.poll(), recovered=this.tickProfile(this.now());
        if(changed||recovered)this.save();
        return changed||recovered;
    }
    sync(resuming=false){
        if(this.destroyed||(!resuming&&(this.signedOut||this.identityExpired)))return;
        if(resuming&&!this.online&&this.slots&&this.warning)this.save();
        // Keep the gate closed through retries. A pending write must finish on its original token.
        if(resuming&&this.platform)this.identityStatus='pending';
        if(this.account&&resuming&&this.engine.battle&&!this.busy)this.resuming=true;
        if(this.account&&!this.busy&&(!this.syncing||resuming)){
            const checkId=++this.checkId;
            this.lastSync=Date.now();this.syncing=true;
            void this.heartbeat(checkId).then(refresh=>{
                if(this.destroyed||checkId!==this.checkId)return;
                this.syncing=false;this.resuming=false;
                if(refresh)this.changed();
            });
        }
    }
    private async heartbeat(checkId:number){
        const id=this.engine.battle?this.profile.active?.runId:undefined;
        const stale=()=>checkId!==this.checkId||this.destroyed||this.busy;
        let refresh=this.verifyingIdentity;
        try{
            if(this.verifyingIdentity){
                await this.account!.verifyIdentity();
                if(stale())return;
            }
            const progress=id?{events:this.log.slice(),end:this.engine.battle.session.now}:undefined;
            const state=await this.account!.send('heartbeat',{runId:id,progress});
            if(stale()||state.revision<this.account!.revision)return;
            if(this.disconnected&&this.platform)this.warning='';
            if(this.spectator&&!state.runId){
                await this.connect(false);
                if(stale())return;
                refresh=true;
            }else if(id&&(!state.writable||state.runId!==id)){
                this.restore(state);this.warning='本局已失效，已恢复账号记录';refresh=true;
            }else if(!id&&(this.engine.frame().phase==='lobby'||(this.platform&&!state.writable))){
                this.restore(state);refresh=true;
            }else if(this.engine.market.poll(state.time))refresh=true;
            this.identityStatus='ready';
            this.disconnected=false;
            return refresh;
        }catch(error){
            if(stale())return;
            this.disconnected=true;
            const reason=error instanceof Error?error.message:'';
            if(reason==='PLATFORM_SIGNED_OUT'){
                this.identityStatus='signedOut';
            }else if(reason==='LOGIN_REQUIRED'&&this.platform&&this.readOnly){
                // An expired viewer has no proof it may take the current device's write lease.
                this.identityStatus='expired';
                this.warning='登录已过期，请重新打开游戏';
            }else if(reason==='LOGIN_REQUIRED'||(reason==='IDENTITY_CHANGED'&&this.verifyingIdentity)){
                if(!this.platform)this.readOnly=true;
                try{
                    await this.connect(false);
                    if(stale())return;
                    this.disconnected=false;
                    this.identityStatus='ready';
                }catch(retryError){
                    if(stale())return;
                    if(retryError instanceof Error&&retryError.message==='PLATFORM_SIGNED_OUT')
                        this.identityStatus='signedOut';
                    this.warning='登录已过期，正在重新连接';
                }
            }else this.warning='网络异常，正在核验';
            return true;
        }
    }
    get waiting(){return this.disconnected||this.busy||this.resuming||this.verifyingIdentity;}
    private async write(op:string,args:any,before?:any){
        this.busy=true;
        try{
            const data=await this.account!.send(op,args);
            if(!this.destroyed)this.restore(data,op,before);
        }catch(error){
            if(this.destroyed)return;
            try{
                const state=await this.account!.send('read');
                if(this.destroyed)return;
                if(state.runId&&state.runId===this.profile.active?.runId&&state.writable&&op==='settle'){
                    this.restore(state);this.readOnly=true;
                    this.warning='核验未完成，正在核对本局';return;
                }else this.restore(state);
                this.warning=String(error).includes('TRAIN_REJECTED')?'培养资源不足或攻击差距过大':'操作未完成，已核对账号状态';
            }catch{if(!this.destroyed){this.disconnected=true;this.warning='网络异常，正在核验';}}
        }finally{
            this.busy=false;
            if(!this.destroyed){
                if(this.verifyingIdentity)this.sync(true);
                else this.changed();
            }
        }
    }
    /** Called at the transition to a locked result, never by rendering. */
    complete(f:any){
        if(this.busy||this.verifyingIdentity||!this.profile.active||f.phase!=='result'||f.reopened)return;
        if(this.account)void this.write('settle',{runId:f.runId,events:this.log,end:f.now},f);
        else{this.reward=this.profile.settle(f,this.now());this.save();}
    }
    /** Only the original SDK callback can settle the outstanding transaction. */
    receive(ticket:Attempt,outcome:Outcome):any{
        if(ticket!==this.ticket)return;
        if(outcome!=='unknown')this.ticket=undefined;
        switch(ticket.scope){
            case 'energy':
                if(outcome==='success'){this.profile.topUp(Date.now());this.save();}
                break;
            case 'expand':
                if(outcome!=='unknown')return this.apply('finishExpansion',{flowId:ticket.id,kind:'ad',outcome});
                break;
            case 'choice':case 'shop':
                return this.apply('finishAd',{scope:ticket.scope,choiceId:ticket.choiceId,runId:ticket.runId,
                    offerId:ticket.offerId,attemptId:ticket.id,outcome});
        }
        return {accepted:true,frame:this.engine.frame()};
    }
    resetRound():void{
        if(this.ticket?.scope==='choice'||this.ticket?.scope==='expand'){
            this.ticket=undefined;
            this.video?.reset();
        }
    }
    /** UI commands can request a video but cannot complete one on a public build. */
    handle(op:string,payload:any={},report?:(ticket:Attempt,outcome:Outcome)=>void):any{
        if(this.waiting||this.readOnly)return {accepted:false,frame:this.engine.frame(),reason:this.warning||'请稍候'};
        if(op==='claimSidebar')return this.claimSidebar();
        if(this.online&&writes.includes(op)){
            const frame=this.engine.frame();
            const args=op==='start'?{stage:this.profile.stage}:op==='abandon'?{runId:frame.runId}:payload;
            void this.write(op,args,frame);
            return {accepted:true,queued:true,frame};
        }
        const v=this.video;
        const reject=()=>({accepted:false,reason:'ad-unavailable',frame:this.engine.frame()});
        if(v?.busy)return reject();
        const scope:Scope|undefined=op==='energyAd'?'energy':op==='expandAd'?'expand':
            op==='beginChoiceAd'?'choice':op==='shop'&&payload.op==='beginAd'?'shop':undefined;
        if(op==='openExpansion'&&!v?.enabled('expand'))return reject();
        if(v?.native!==false){
            if(op==='finishAd')return reject();
            if(op==='finishExpansion'){
                if(payload.outcome!=='cancel'||payload.kind!=='ad')return reject();
                const r=this.apply(op,payload);
                if(r.accepted)this.resetRound();
                return r;
            }
            if(scope){
                if(!v?.enabled(scope)||!report||this.ticket)return reject();
                const f=this.engine.frame();
                let ticket:Attempt;
                if(scope==='energy'){
                    const rules=this.engine.data.profileRules;
                    if(f.phase!=='lobby'||this.profile.energy+rules.ad_energy>rules.energy_limit)return reject();
                    ticket={scope,id:this.engine.identity(),status:'pending'};
                }else if(scope==='expand'){
                    if(f.phase!=='expansion'||f.expansion.id!==payload.flowId)return reject();
                    ticket={scope,id:payload.flowId,runId:f.runId,status:'pending'};
                }else{
                    const r=this.apply(op,{...payload,external:true});
                    if(!r.accepted)return r;
                    ticket=scope==='choice'?{...r.frame.choice.attempt,scope}:
                        {scope,id:r.attemptId,offerId:payload.offerId,status:'pending'};
                }
                this.ticket=ticket;
                v.play(ticket,report);
                return {accepted:true,frame:this.engine.frame()};
            }
        }
        return this.apply(op,payload);
    }
    private apply(op:string,payload:any):any{
        const now=this.now(),p=this.profile;
        const reject=(reason:string)=>({accepted:false,reason,frame:this.engine.frame()});
        if(op==='start'){
            p.tick(now);
            if(p.maintenance||p.active||this.engine.frame().phase!=='lobby'||p.energy<growthRules.entry_cost)return reject('无法开局');
            const engine=this.make(this.engine.market.snapshot());
            const r=engine.handle('start',{preference:p.preference});
            if(!r.accepted||!p.start(r.frame.runId,p.stage,now))return reject('无法开局');
            this.engine=engine;this.runStage=p.stage;this.reward='';this.seed=(this.seed+1)>>>0;
            this.save();return r;
        }
        if(op==='restart')return reject('home-required');
        if(['train','favor','selectStage','claimChest','claimAll','energyAd'].includes(op)){
            const frame=this.engine.frame();
            if(frame.phase!=='lobby')return reject('invalid-state');
            p.tick(now);
            let reason='';
            const prior=p.balance;
            if(op==='train')reason=p.train(payload.god);
            if(op==='favor'&&!p.favor(payload.god))reason='请选择神灵';
            if(op==='selectStage'&&!p.select(payload.stage))reason='尚未解锁';
            if(op==='claimChest'&&!p.claim(payload.stage))reason='暂无待领宝箱';
            if(op==='claimAll'&&!p.claimAll())reason='暂无待领宝箱';
            if(op==='energyAd'&&!p.topUp(now))reason='体力空间不足';
            this.save();
            return {accepted:!reason,reason,frame,amount:p.balance-prior};
        }
        // A result or lobby action may arrive just before the next half-second poll.
        const transition=['home','openShop','abandon','shop','finishAd'].includes(op);
        const changed=transition&&!this.online&&this.tickProfile(now);
        const time=this.engine.battle?.session.now;
        const r=this.engine.handle(op,payload);
        if(this.online&&r.accepted&&inputs.includes(op))this.log.push([time,op,payload]);
        if(r.accepted&&op==='abandon'&&p.active)p.abandon(p.active.runId);
        if(r.accepted&&op==='home')this.reward='';
        if(changed||(transition&&r.accepted))this.save();
        return r;
    }
}
