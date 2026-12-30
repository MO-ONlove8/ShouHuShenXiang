import { EventGamepad, EventKeyboard, EventTouch, Input, KeyCode, Node, UITransform, input, sys } from 'cc';
import { ChoiceVideo } from './ChoiceVideo';
import type { Attempt, Outcome } from './ChoiceVideo';
import { BattleSound } from './BattleSound';
import { StageArt, layer } from './StageArt';
import { Preferences, box, label, panel } from './StageHud';
import { PlayPanels } from './PlayPanels';
import { PlayHud, gods, names, seatAt, matches, enemyX, enemyY, enemyRadius } from './PlayHud';
import { boardBottom, summonOffset } from './BattleHeader';
import { Damage } from './Damage';
import { CombatStage } from './CombatStage';
import { CardShelf } from './CardShelf';
import { Encounter } from './Encounter';
import { EncounterView } from './EncounterView';
import { Landing, TitleScreen } from './Landing';
import { LocalGame } from './LocalGame';
import { ResultShop } from './ResultShop';
import { liveCards } from './CombatCore';
import { text } from './Copy';

type Point={x:number;y:number};
type Target={id:string;segment?:string};
type Aim={item:string;point?:Point;anchor?:Point;target?:Target;lost?:boolean;keyboard?:boolean;hint?:string};
const targeted=(id?:string)=>id==='A01'||id==='A03'||id==='A04'||id==='A05';
const aimPrompt=(id:string,invalid=false)=>id==='A04'?text.aimBlessing:id==='A05'?text.aimHourglass:
    id==='A01'?(invalid?text.invalidGod:text.aimGod):(invalid?text.invalidFoe:text.aimFoe);
type Gesture=Point & {id:number;unit?:any;item?:any;drag:boolean;startButton?:boolean;guide?:string;sidebar?:ReturnType<Landing['sidebarHit']>};
const tick=.05;
// Ephemeral navigation only. Never persist it in the player profile.
let enteredThisSession=false;

/** M2.6. One projection and command path for pointer and keyboard. */
export class Battle {
    private readonly art=new StageArt();
    private readonly root:Node;
    private readonly stage:Node;
    private readonly field:Node;
    private readonly modal:Node;
    private get engine():any{return this.local.engine;}
    private frame:any;
    private hud!:PlayHud;
    private ready!:Landing;
    private title?:TitleScreen;
    private enterGuard=0;
    private local!:LocalGame;
    private shop!:ResultShop;
    private pollElapsed=0;
    private panels!:PlayPanels;
    private video!:ChoiceVideo;
    private receipt?:{ticket:Attempt;outcome:Outcome};
    private shelf!:CardShelf;
    private showing='';
    private encounter!:Encounter;
    private guide!:EncounterView;
    private births:string[]=[];
    private birthCount=0;
    private readonly recordBirth=(u:{type:string})=>{
        if(!this.births.includes(u.type))this.births.push(u.type);
    };
    private cards:any[]=[];
    private combat!:CombatStage;
    private damage!:Damage;
    private sound!:BattleSound;
    private arenaReady=false;
    private preparing=false;
    private startRequested=false;
    private suspended=false;
    private accountKey='';
    private verifyAfterConnect=false;
    private identity?:{node:Node;message:ReturnType<typeof label>};
    private prefs:Preferences={large:false,quiet:false,contrast:false,audio:true};
    private height=844;
    private scale=1;
    private width=0;
    private screenH=0;
    private closed=false;
    private elapsed=0;
    private gesture?:Gesture;
    private aim?:Aim;
    private readonly pointers=new Set<number>();
    private selected?:string;
    private assist?:HTMLButtonElement;
    private assistCost=-1;
    constructor(private canvas:Node){
        this.root=layer(canvas,'Tide');
        this.stage=layer(this.root,'Stage');
        this.field=layer(this.stage,'Battlefield');
        this.modal=layer(this.root,'Modal');
    }
    async start():Promise<void>{
        const loading=label(this.root,'Loading',0,0,18,text.loading);
        try{
            await this.art.open(!enteredThisSession);
            this.arenaReady=!this.art.deferred;
            if(this.closed)return;
            this.video=new ChoiceVideo(this.art.deferred);
            this.video.suspend(this.suspended);
            this.local=new LocalGame(sys.localStorage,Date.now()>>>0,this.video,()=>this.accountChanged());
            await this.local.connect();
            if(this.closed)return;
            this.accountKey=this.local.teachingKey;
            const world=layer(this.field,'World');
            this.cards=liveCards(this.engine);
            this.hud=new PlayHud(layer(this.field,'Controls'),this.art,this.cards,this.video);
            this.ready=new Landing(layer(this.stage,'Lobby'),this.art,this.local,(op,payload)=>this.send(op,payload),this.video);
            this.sound=new BattleSound(layer(this.root,'Sound'));
            this.damage=new Damage(layer(this.root,'Damage'));
            this.modal.setSiblingIndex(-1);
            this.combat=new CombatStage(world,this.art,this.sound,this.damage,this.hud,this.hud.discharge);
            this.panels=new PlayPanels(this.modal,this.art,(op,payload)=>this.send(op,payload),this.video);
            this.shop=new ResultShop(this.modal,this.art,(op,payload)=>this.send(op,payload),this.video);
            this.shelf=new CardShelf(this.modal,this.art);
            this.encounter=new Encounter(sys.localStorage);
            this.guide=new EncounterView(this.modal,this.art);
            if(this.art.sheets.title)this.title=new TitleScreen(this.root,this.art);
            this.initAssist();
            this.resize();
            this.refresh();
            if(this.verifyAfterConnect&&!this.suspended){
                this.local.sync(true);
                if(this.local.verifyingIdentity)this.coverAccount(false);
            }
            if(this.arenaReady)this.loadAudio();
            loading.node.destroy();
            input.on(Input.EventType.TOUCH_START,this.down,this);
            input.on(Input.EventType.TOUCH_MOVE,this.move,this);
            input.on(Input.EventType.TOUCH_END,this.up,this);
            input.on(Input.EventType.TOUCH_CANCEL,this.cancel,this);
            input.on(Input.EventType.KEY_DOWN,this.key,this);
            if(this.title)input.on(Input.EventType.GAMEPAD_INPUT,this.pad,this);
            console.log('M2_SCENE_READY','five-waves');
        }catch(err){
            if(!this.closed){loading.string=text.failed;throw err;}
        }
    }
    private loadAudio():void{
        void this.sound.load(this.art).then(()=>{
            if(!this.closed)this.syncAudio();
        }).catch(e=>{if(!this.closed)console.warn('Music unavailable',e);});
    }
    private async prepare():Promise<void>{
        this.startRequested=true;
        this.ready.loading('pending');
        if(this.preparing)return;
        this.preparing=true;
        try{
            await this.art.openArena(this.local.profile.stage);
            if(this.closed)return;
            this.combat.layout(this.height,this.width/this.scale,this.screenH/this.scale);
            if(!this.arenaReady)this.loadAudio();
            this.arenaReady=true;
        }catch(error){
            if(!this.closed&&this.startRequested)this.ready.loading('failed');
            this.startRequested=false;
            console.warn('Arena unavailable',error);
            return;
        }finally{this.preparing=false;}
        if(!this.startRequested||this.suspended||this.frame.phase!=='lobby')return;
        this.startRequested=false;
        this.ready.loading('clear');
        this.resetGesture();
        this.send('start');
    }
    private resize():boolean {
        const {width,height}=this.canvas.getComponent(UITransform)!;
        if(!width||!height||(width===this.width&&height===this.screenH))return false;
        this.resetGesture();
        this.width=width;this.screenH=height;
        this.height=Math.max(694,Math.min(910,390*height/width));
        this.scale=Math.min(width/390,height/this.height);
        this.root.setScale(this.scale,this.scale,1);
        this.stage.setPosition(-195,this.height/2);
        this.modal.setPosition(-195,this.height/2);
        if(this.arenaReady)this.combat.layout(this.height,this.width/this.scale,this.screenH/this.scale);
        this.hud.layout(this.height);
        this.title?.layout(this.height,width/this.scale,height/this.scale,this.hud.headerOffset);
        this.placeAssist();
        this.configure();
        return true;
    }
    private configure():void{
        const p=this.prefs;
        this.hud.setLarge(p.large);
        this.damage.configure(this.height,p.large,p.quiet,p.contrast,this.hud.headerOffset);
    }
    // Only a browser has a DOM accessibility tree. Canvas retains all pointer input.
    private initAssist():void{
        if(!sys.isBrowser||typeof document==='undefined')return;
        const canvas=document.getElementById('GameCanvas');
        if(!canvas)return;
        canvas.setAttribute('aria-label',text.canvasName);
        const button=this.assist=document.createElement('button');
        button.type='button';button.hidden=true;
        button.setAttribute('aria-keyshortcuts','S');
        button.style.cssText='position:fixed;z-index:10;pointer-events:none;background:transparent;border:0;padding:0;transform:translate(-50%,-50%);border-radius:8px';
        button.onfocus=()=>{button.style.outline='3px solid white';button.style.boxShadow='0 0 0 5px black';};
        button.onblur=()=>{button.style.outline='';button.style.boxShadow='';};
        button.onclick=()=>{
            if(!this.canAssist()||this.gesture)return;
            if(this.title)this.enter();else this.summon();
        };
        document.body.appendChild(button);
    }
    private placeAssist():void{
        if(!this.assist)return;
        const box=document.getElementById('GameCanvas')!.getBoundingClientRect();
        const scale=Math.min(box.width/390,box.height/this.height);
        if(this.title){
            this.assist.setAttribute('aria-label',text.enterGameName);
            this.assist.setAttribute('aria-keyshortcuts','Enter Space');
            Object.assign(this.assist.style,{left:box.left+box.width/2+'px',
                top:box.top+box.height/2+(this.title.y-this.height/2)*scale+'px',
                width:this.title.width*scale+'px',height:this.title.height*scale+'px'});
            return;
        }
        this.assist.setAttribute('aria-keyshortcuts','S');
        Object.assign(this.assist.style,{left:box.left+box.width/2+143*scale+'px',
            top:box.top+box.height/2+(this.height/2-summonOffset)*scale+'px',
            width:90*scale+'px',height:49*scale+'px'});
    }
    private canAssist():boolean{
        if(this.title)return !this.closed&&!this.identity&&!this.suspended;
        return !this.closed&&this.frame?.phase==='battle'&&!this.identity&&!this.suspended&&!this.startRequested&&
            !this.video.busy&&!this.showing&&!this.guide.opened&&!this.aim&&!this.local.waiting;
    }
    private syncAssist():void{
        const button=this.assist;
        if(!button)return;
        const hide=!this.canAssist();
        if(button.hidden!==hide)button.hidden=hide;
        if(hide||this.title)return;
        const r=this.frame.roster,cost=r.units.length>=r.capacity?0:r.nextCost;
        if(this.assistCost===cost)return;
        this.assistCost=cost;
        button.setAttribute('aria-label',cost?text.summonName(cost):text.summonFull);
    }
    private syncAudio():void{
        this.syncAssist();
        const phase=this.frame.phase;
        const on=!this.title&&!this.identity&&!this.video.busy&&!this.suspended&&this.prefs.audio&&phase!=='result'&&phase!=='lobby';
        this.sound.sync(on,on&&phase==='battle'&&!this.showing&&!this.guide.opened,phase==='choices');
    }
    /** Keep the account's entire scene, including damage and modal layers, off screen. */
    private coverAccount(failed:boolean):void{
        if(!this.identity){
            this.pointers.clear();this.resetGesture();this.selected=undefined;
            this.startRequested=false;
            this.sound.sync(false,false);
            this.root.active=false;
            const node=layer(this.canvas,'IdentityCheck');
            if(this.assist)this.assist.hidden=true;
            node.setScale(this.scale,this.scale,1);
            const g=panel(node,'Status');
            box(g,-161,-31,322,62,16,'#d8b16d');
            box(g,-159,-29,318,58,14,'#123441');
            this.identity={node,message:label(node,'Message',0,0,18)};
        }
        this.identity.message.string=this.local.signedOut?text.signedOut:
            this.local.identityExpired?text.identityExpired:failed?text.identityRetry:text.identityCheck;
    }
    private accountChanged():void{
        if(this.closed||!this.frame)return;
        if(this.local.verifyingIdentity){this.coverAccount(true);return;}
        // A response received in the background cannot unlock a later foreground.
        if(this.identity&&this.suspended)return;
        if(this.local.platform&&this.accountKey!==this.local.teachingKey){
            this.accountKey=this.local.teachingKey;
            this.receipt=undefined;this.startRequested=false;this.pointers.clear();
            this.resetGesture();this.selected=undefined;this.showing='';
            this.ready.hide();this.shop.hide();this.shelf.hide();this.guide.hide();
            this.ready.accountSwitched();
            this.combat.reset();this.births.length=this.birthCount=0;
            this.encounter=new Encounter(sys.localStorage);
        }
        if(!this.identity){this.refresh();return;}
        const f=this.engine.frame();
        if(this.engine.battle&&f.phase!=='result')this.resumeBattle();
        else this.refresh(f);
        this.identity.node.active=false;this.identity.node.destroy();this.identity=undefined;
        this.root.active=true;
        this.finishResume();
    }
    private resetGesture():void{
        this.title?.press(false);
        this.gesture=undefined;this.hud?.drag(0,0);
        if(this.aim){this.aim=undefined;this.hud.aim();this.hud.toast('',0,0);}
    }
    private redraw():void{
        const rules=this.engine.data.config.rules;
        this.hud.show(this.frame,this.frame.roster.units.find((u:any)=>u.id===this.selected),rules.max_capacity,rules.max_merge_tier,this.frame.stage===1,this.prefs.quiet);
        this.hud.focus(this.frame.daily?.active.find((i:any)=>i.id==='A03')?.targetId??undefined);
        if(this.aim)this.preview();
        this.syncGuide();
    }
    private syncGuide():void{
        const f=this.frame;
        if(f.phase!=='battle'){this.hud.showHeading(true);this.guide.hide();return;}
        // Actors retain dead entries. The live projection can miss a monster
        // spawned and defeated inside the same batch of simulation steps.
        const enemies=this.engine.battle.actors.enemies;
        if(enemies.size!==this.birthCount){
            enemies.forEach(this.recordBirth);
            this.birthCount=enemies.size;
        }
        const visible=!this.suspended&&!this.video.busy&&!this.local.waiting&&!this.showing&&
            !this.guide.opened&&!this.aim&&!this.gesture?.drag;
        const book=this.encounter;
        book.update(f.runId,this.births,f.now,visible,this.local.teachingKey);
        this.hud.showHeading(!book.current);
        if(this.guide.opened)return;
        if(visible)this.guide.hud(this.height,this.hud.encounterY,book.current,book.focus,this.prefs,
            this.hud.headerOffset,f.wave.index+'/'+f.wave.total+' 波');
        else this.guide.hide();
    }
    private openGuide(id:string):void{
        if(!id||this.local.waiting||!this.encounter.list.includes(id))return;
        this.guide.show(this.height,id,this.encounter.list,this.prefs);
        this.syncGuide();
        this.encounter.read(id);
        this.syncAudio();
    }
    private guideAction(action:'close'|1|-1|0):void{
        if(action==='close'){
            this.guide.hide();this.syncGuide();this.syncAudio();
        }else if(action){
            const list=this.encounter.list;
            this.openGuide(list[list.indexOf(this.guide.selected)+action]);
        }
    }
    private refresh(f=this.engine.frame(),command=true):void{
        this.local.describe(f);
        if(f.phase==='result'&&this.local.busy&&!f.reopened)return;
        const changed=f.phase!==this.frame?.phase||f.runId!==this.frame?.runId;
        if(f.phase==='result'||f.runId!==this.frame?.runId){
            this.local.resetRound();
        }
        if(f.runId!==this.frame?.runId){
            this.combat.reset();this.births.length=this.birthCount=0;
        }
        this.frame=f;
        if(!changed&&command)this.syncAssist();
        if(changed){
            this.showing='';this.shelf.hide();this.guide.hide();
            this.selected=undefined;this.resetGesture();this.elapsed=0;this.syncAudio();
        }
        this.field.active=f.phase!=='lobby'&&!f.reopened;
        if(this.field.active){this.combat.show(f,this.engine,this.prefs.quiet,this.elapsed);this.redraw();}
        if(command||changed){
            if(f.phase==='lobby')this.ready.show(f,this.height,this.prefs.quiet,this.hud.headerOffset,this.prefs.large);else this.ready.hide();
            this.panels.show(f,this.height,this.prefs);
            if(f.phase==='result'){
                const {online,warning,reward}=this.local;
                // Keep the reward and its amount on the single line even in large text mode.
                let message=reward;
                if(!online&&warning){
                    message=reward?warning.split('，',1)[0]+'·'+reward.replace(' · ','·'):warning;
                }
                this.shop.show(f,this.height,message,this.prefs,this.local.profile.maintenance);
            }else this.shop.hide();
        }
    }
    update(dt:number):void{
        if(this.assist)this.syncAssist();
        if(this.suspended||this.closed)return;
        if(this.resize()){
            if(this.identity)this.identity.node.setScale(this.scale,this.scale,1);
            else{
                this.refresh(this.frame);
                if(this.showing)this.viewCards(this.showing);
                if(this.guide.opened)this.guide.show(this.height,this.guide.selected,this.encounter.list,this.prefs);
            }
        }
        if(this.title)return;
        this.enterGuard=Math.max(0,this.enterGuard-dt);
        this.pollElapsed+=dt;
        if(this.pollElapsed>=.5){
            this.pollElapsed=0;
            if(this.local.poll()&&this.frame.phase!=='battle')this.refresh();
        }
        if(this.identity||this.showing||this.guide.opened||this.local.waiting)return;
        if(this.frame.phase==='lobby'){this.ready.animate(dt,this.prefs.quiet);return;}
        if(this.frame.phase==='choices'){this.panels.update(dt);return;}
        if(this.frame.phase!=='battle')return;
        const delta=Math.min(.25,Math.max(0,dt));
        this.elapsed+=delta;
        this.damage.update(delta);
        const steps=Math.floor((this.elapsed+1e-9)/tick);
        if(!steps){
            this.combat.animateFire(this.frame.now+this.elapsed,this.prefs.quiet);
            this.combat.animateShots(this.frame.now+this.elapsed,this.prefs.quiet);
            this.hud.animateHands(this.frame.now+this.elapsed);
            return;
        }
        this.elapsed-=steps*tick;
        this.engine.advance(steps*tick);
        const next=this.engine.frame();
        if(next.phase==='result'){
            this.local.complete(next);
            if(this.local.busy)this.note(text.verifying);
        }
        this.refresh(next,false);
    }
    suspend(value:boolean):void {
        if(this.suspended===value)return;
        this.suspended=value;
        this.video?.suspend(value);
        if(value)this.pointers.clear();
        if(!this.frame){
            if(!value&&this.local?.platform)this.verifyAfterConnect=true;
            return;
        }
        this.resetGesture();this.selected=undefined;
        if(value&&!this.identity)this.syncGuide();
        if(value&&this.startRequested){this.startRequested=false;this.ready.loading('clear');}
        if(value)this.local.save();
        else this.local.sync(true);
        if(!value&&this.local.verifyingIdentity){this.coverAccount(false);return;}
        if(!value&&this.frame.phase==='lobby'&&this.local.sidebar())this.ready.returned();
        if(!value&&['lobby','result'].includes(this.frame.phase)){this.local.poll();this.refresh();}
        if(this.engine.battle&&this.frame.phase!=='result'){
            if(value)this.engine.handle('visibility',{visible:false});
            else this.resumeBattle();
        }
        if(value)this.syncAudio();else this.finishResume();
    }
    private resumeBattle():void{
        const r=this.engine.handle('visibility',{visible:true});
        this.refresh(r.frame.pauseReason==='background'?this.engine.handle('resume').frame:r.frame);
    }
    private finishResume():void{
        if(this.receipt){
            const {ticket,outcome}=this.receipt;
            this.receipt=undefined;
            this.receiveVideo(ticket,outcome);
        }
        this.syncAudio();
    }
    private receiveVideo(ticket:Attempt,outcome:Outcome):void{
        if(this.closed||(ticket.runId!==undefined&&ticket.runId!==this.frame?.runId))return;
        if(this.suspended||this.identity){this.receipt={ticket,outcome};return;}
        const r=this.local.receive(ticket,outcome);
        if(!r?.accepted)return;
        this.resetGesture();
        if(ticket.scope==='choice')this.panels.videoResult(outcome);
        this.refresh(r.frame);
        if(ticket.scope==='expand'&&outcome!=='unknown')this.note(text.expansion[outcome]);
        this.syncAudio();
    }
    private note(message:string):void{this.hud.toast(message,this.frame.now);}
    private send(op:string,payload:any={}):any{
        if(this.identity||this.suspended||this.video.busy||this.startRequested||this.closed)return;
        if(op==='offerSound'){if(this.prefs.audio)this.sound.offerCue(payload.key);return;}
        if(op==='start'&&(this.local.waiting||this.local.viewOnly))return;
        if(op==='start'&&this.frame.phase==='lobby'&&(!this.arenaReady||this.art.needsLater(this.local.profile.stage))){void this.prepare();return;}
        if(op==='pref'){
            const k=payload.key as keyof Preferences;
            this.prefs[k]=!this.prefs[k];this.configure();this.syncAudio();
            this.panels.show(this.frame,this.height,this.prefs);return;
        }
        const r=this.local.handle(op,payload,(ticket,outcome)=>this.receiveVideo(ticket,outcome));
        if(r.queued){
            if(this.frame.phase==='lobby')this.ready.show(this.frame,this.height,this.prefs.quiet,this.hud.headerOffset,this.prefs.large);
            return r;
        }
        if(r.frame.phase==='result')this.local.complete(r.frame);
        if(this.video.busy){this.resetGesture();this.syncAudio();}
        this.selected=undefined;
        this.refresh(r.frame);
        if(r.frame.phase==='battle'){
            if(!r.accepted){
                if(op==='summon')this.note('金币不足，击败怪物可获得金币');
                else if(op==='openChoices')this.note('翻卡进度  '+r.frame.xp+' / '+r.frame.xpTarget);
                else if(op==='useDaily')this.note('暂时无法使用该道具');
                else if(op==='merge')this.note('需要同神同阶，满阶不能合成');
            }else if(op==='start'&&!this.local.online&&this.local.warning)this.note(this.local.warning);
            else if(r.autoOpened)this.note('无可合成神灵，已自动开放 1 格');
            else if(op==='merge')this.note('合成成功');
            else if(op==='useDaily')this.note(payload.itemId==='A01'?text.upgrade:payload.itemId==='A03'?text.marked:
                r.frame.daily.active.find((a:any)=>a.id===payload.itemId)?.name??'');
        }
        return r;
    }
    private summon():void{
        const r=this.frame.roster;
        if(r.units.length<r.capacity)this.send('summon');
        else if(this.video.enabled('expand')&&!r.expansionUsed&&r.capacity<this.engine.data.config.rules.max_capacity)this.send('openExpansion');
        else this.note('阵位已满，请合成同神同阶的神灵');
    }
    private unitAt(x:number,y:number):any {
        const slot=seatAt(x,y,this.height);
        return this.frame.roster.units.find((u:any)=>u.slot===slot);
    }
    private itemAt(x:number,y:number):any{
        const index=Math.abs(x-78)<43?0:Math.abs(x-312)<43?1:-1;
        if(y>=this.height-boardBottom)return this.frame.daily?.active[index];
    }
    private merge(a:any,b:any):void {
        if(matches(a,b,this.engine.data.config.rules.max_merge_tier))
            this.send('merge',{sourceId:a.id,sourceSlot:a.slot,targetId:b.id,targetSlot:b.slot});
        else {this.selected=undefined;this.redraw();if(b&&b!==a)this.note('仅可合成同神同阶的神灵');}
    }
    private viewCards(god:string):void{
        const owned=this.frame.progression.acquired;
        const cards=this.cards.filter(c=>c.unit_type===god&&owned.includes(c.id));
        this.showing=cards.length?god:'';
        if(this.showing)this.shelf.show(this.height,god,cards,this.prefs,this.hud.portraitY(god));
        else this.shelf.hide();
        this.syncGuide();
        this.syncAudio();
    }
    // FR-433: only shift the HUD hit regions, never battlefield or projectile coordinates.
    private leftControl(x:number,y:number):'pause'|'stats'|undefined{
        if(x<0||x>=64)return;
        const localY=y-(this.hud.headerOffset??0);
        // Even the 278-wide viewport after a short portrait resize keeps 45 CSS px.
        if(localY>=0&&localY<85)return 'pause';
        if(x<57&&Math.abs(localY-133)<27)return 'stats';
    }
    private tap(x:number,y:number,capturedGuide?:string):void {
        if(this.identity||this.suspended||this.video.busy||this.startRequested||x<0||x>390||y<0||y>this.height)return;
        const f=this.frame,h=this.height;
        if(f.phase==='lobby'){this.ready.tap(x,y);return;}
        if(f.phase==='result'){this.shop.tap(x,y);return;}
        if(f.phase!=='battle'){this.panels.tap(x,y);return;}
        if(this.guide.opened){this.guideAction(this.guide.action(x,y));return;}
        const id=capturedGuide??this.guide.hit(x,y);
        if(id){this.openGuide(id);return;}
        const index=x>=336?this.hud.sideAt(y):-1;
        if(this.showing||index>=0){
            const key=gods[index]??'';
            this.viewCards(key===this.showing?'':key);
            return;
        }
        const control=this.leftControl(x,y);
        if(control==='pause'){this.send('pause');return;}
        if(x>=290&&Math.abs(y-h+summonOffset)<=25){this.summon();return;}
        if(y>=h-boardBottom&&Math.abs(x-195)<50){this.send('openChoices');return;}
        const item=this.itemAt(x,y);
        if(item&&targeted(item.id)){this.arm(item);return;}
        if(item){this.note(item.name+' · '+(item.implemented?'拖到战场释放，移出可取消':'本版仅收藏'));return;}
        const b=this.unitAt(x,y);
        if(b){
            const a=f.roster.units.find((u:any)=>u.id===this.selected);
            if(a&&matches(a,b,this.engine.data.config.rules.max_merge_tier))this.merge(a,b);
            else{
                this.selected=a===b?undefined:b.id;
                this.redraw();
                if(this.selected)this.note(names[gods.indexOf(b.god)]+'  '+b.tier+' 阶  ·  点同神同阶合成');
            }
            return;
        }
        this.selected=undefined;this.redraw();
        if(control==='stats'){
            if(f.progression.acquired.includes('team_critical'))this.viewCards('team');
            this.note('击败 '+f.kills+'  ·  召唤 '+f.roster.summonCount+'  ·  阵位 '+f.roster.units.length+'/'+f.roster.capacity);
        }
    }
    private arm(item:any):void{
        if(!item.implemented||item.remaining>0){this.use(item);return;}
        this.selected=undefined;
        this.aim={item:item.id};
        this.redraw();
        this.hud.toast(aimPrompt(item.id),this.frame.now,Infinity);
    }
    private eligible(item:string,u:any):boolean{
        if(item==='A04')return true;
        if(item==='A05')return !!u.canHasten;
        return item==='A01'?u.tier<this.engine.data.config.rules.max_merge_tier:
            u.attackable&&!u.downed&&u.hp>0;
    }
    private pick(item:string,p:Point):Target|undefined{
        if(item!=='A03'){
            const u=this.unitAt(p.x,p.y);
            return u&&this.eligible(item,u)?{id:u.id}:undefined;
        }
        if(p.x<0||p.x>390||p.y<60||this.leftControl(p.x,p.y)==='pause'||p.y>this.height-300)return;
        let best:any,dist=Infinity;
        for(const u of this.frame.enemies){
            if(!this.eligible(item,u))continue;
            const d=Math.hypot(enemyX(u)-p.x,enemyY(u,this.height)-p.y);
            if(d<=enemyRadius(u)&&(d<dist||(d===dist&&u.originalId<best.originalId))){
                best=u;dist=d;
            }
        }
        return best?{id:best.originalId,segment:best.lifeSegmentId}:undefined;
    }
    private matchesTarget(a:Aim,p:Point):boolean{
        if(!a.target)return false;
        const current=this.pick(a.item,p);
        return current?.id===a.target.id&&current?.segment===a.target.segment;
    }
    // T2: a stationary finger may lose a candidate, never acquire its replacement.
    private preview(p?:Point):void{
        const a=this.aim!;
        if(p){
            a.point=p;a.keyboard=false;
            if(!a.anchor||Math.hypot(p.x-a.anchor.x,p.y-a.anchor.y)>=3){
                a.anchor=p;a.target=this.pick(a.item,p);a.lost=false;
            }
        }
        if(a.keyboard&&a.target){
            const friend=a.item!=='A03';
            const list=friend?this.frame.roster.units:this.frame.enemies;
            const live=list.some((u:any)=>this.eligible(a.item,u)&&(friend?u.id===a.target?.id:
                u.originalId===a.target?.id&&u.lifeSegmentId===a.target?.segment));
            if(!live){a.target=undefined;a.lost=true;this.note(text.changed);}
        }
        if(a.target&&a.point&&!this.matchesTarget(a,a.point)){
            a.target=undefined;a.lost=true;this.note(text.changed);
        }
        if(a.hint!==a.target?.id){
            a.hint=a.target?.id;
            const friend=a.item!=='A03';
            let hint=a.lost?text.changed:aimPrompt(a.item,true);
            if(a.target){
                const u=(friend?this.frame.roster.units:this.frame.enemies).find((v:any)=>(friend?v.id:v.originalId)===a.hint);
                const name=names[gods.indexOf(u.god)];
                hint=a.item==='A04'?text.blessingTarget(name,u.blessings??0):a.item==='A05'?text.hourglassTarget(name):
                    friend?text.tierTarget(name,u.tier):text.foeTarget+(this.engine.data.config.enemies[u.type]?.name??text.foeNames[u.type]??u.type);
            }
            this.hud.toast(hint,this.frame.now,Infinity);
        }
        this.hud.aim(a.item,a.point?.x,a.point?.y,a.target?.id);
    }
    private finishAim(p?:Point):void{
        const a=this.aim!,target=a.target;
        const item=this.frame.daily.active.find((i:any)=>i.id===a.item);
        this.resetGesture();
        if(p&&this.itemAt(p.x,p.y)?.id===a.item){this.note(text.cancelItem);return;}
        if(!item?.implemented||item.remaining>0||!target||(p&&!this.matchesTarget(a,p))){
            this.note(a.lost||target?text.changed:aimPrompt(a.item,true));
            return;
        }
        this.send('useDaily',{itemId:a.item,targetId:target.id,targetLifeSegmentId:target.segment});
    }
    private use(item:any):void{
        if(!item.implemented)this.note('本版仅收藏');
        else if(item.remaining>0)this.note(item.name+'冷却中  '+Math.ceil(item.remaining)+' 秒');
        else this.send('useDaily',{itemId:item.id});
    }
    private point(e:EventTouch):Point{
        const p=e.getUILocation();
        return {x:(p.x-this.width/2)/this.scale+195,y:(this.screenH/2-p.y)/this.scale+this.height/2};
    }
    private enter():void{
        if(!this.title||this.identity||this.suspended||this.closed||this.gesture)return;
        input.off(Input.EventType.GAMEPAD_INPUT,this.pad,this);
        this.title.close();
        this.title=undefined;
        enteredThisSession=true;
        // The cover's button partly overlaps the lobby's fight action on short screens.
        this.enterGuard=.32;
        this.placeAssist();
        this.syncAudio();
    }
    private pad(e:EventGamepad):void{
        if(e.gamepad.buttonSouth.getValue()>.5)this.enter();
    }
    private down(e:EventTouch):void {
        if(this.identity||this.suspended||this.video.busy||this.startRequested)return;
        if(this.enterGuard>0)return;
        const id=e.getID()??0;
        this.pointers.add(id);
        if(this.title){
            if(this.pointers.size>1){this.resetGesture();return;}
            const p=this.point(e);
            if(this.title.hit(p.x,p.y)){
                this.gesture={...p,id,drag:false};
                this.title.press(true);
            }
            return;
        }
        if(this.pointers.size>1&&this.gesture?.startButton)this.gesture.drag=true;
        if(this.gesture||this.pointers.size!==1)return;
        const p=this.point(e),g:Gesture={...p,id,drag:false};
        this.gesture=g;
        if(this.frame.phase==='lobby'){
            g.startButton=this.ready.onStartButton(p.x,p.y);
            g.sidebar=this.ready.sidebarHit(p.x,p.y);
        }
        if(!this.showing&&!this.guide.opened&&this.frame.phase==='battle'){
            if(this.aim){
                if(this.leftControl(p.x,p.y)==='pause'){this.resetGesture();this.send('pause');return;}
                this.preview(p);return;
            }
            // Capture the displayed species even if the hint expires on release.
            g.guide=this.guide.hit(p.x,p.y);
            if(!g.guide){g.unit=this.unitAt(p.x,p.y);g.item=this.itemAt(p.x,p.y);}
        }
    }
    private move(e:EventTouch):void{
        const g=this.gesture;
        if(!g||g.id!==(e.getID()??0))return;
        const p=this.point(e);
        if(this.title){
            if(!this.title.hit(p.x,p.y)||Math.hypot(p.x-g.x,p.y-g.y)>24)this.resetGesture();
            return;
        }
        if(this.aim){this.preview(p);return;}
        if(g.startButton){
            // Reject excursions even if the finger comes back before release.
            if(!this.ready.onStartButton(p.x,p.y)||Math.hypot(p.x-g.x,p.y-g.y)>24)g.drag=true;
            return;
        }
        if(!g.drag&&Math.hypot(p.x-g.x,p.y-g.y)>(g.item?9:10)){
            g.drag=true;
            if(this.frame.phase==='battle')this.syncGuide();
            if(g.unit){this.selected=g.unit.id;this.redraw();}
            else if(targeted(g.item?.id)){
                this.arm(g.item);
                if(this.aim)this.preview(p);
                return;
            }
            else if(g.item)this.note(!g.item.implemented?'本版仅收藏':g.item.remaining>0?'冷却中  '+Math.ceil(g.item.remaining)+' 秒':'拖到战场释放，移出可取消');
        }
        if(g.drag&&g.unit)this.hud.drag(p.x,p.y,g.unit);
    }
    private cancel(e:EventTouch):void{
        this.pointers.delete(e.getID()??0);
        if(this.gesture?.id!==(e.getID()??0))return;
        const active=!!this.gesture?.item||!!this.aim;
        this.resetGesture();this.selected=undefined;
        if(active)this.note(text.cancelItem);
        if(this.frame.phase==='battle')this.redraw();
    }
    private up(e:EventTouch):void{
        this.pointers.delete(e.getID()??0);
        const g=this.gesture;
        if(!g||g.id!==(e.getID()??0))return;
        const p=this.point(e),{x,y}=p;
        if(this.title){
            this.resetGesture();
            if(this.title.hit(x,y)&&Math.hypot(x-g.x,y-g.y)<=24)this.enter();
            return;
        }
        if(this.aim){this.finishAim(p);return;}
        if(targeted(g.item?.id)){
            this.resetGesture();
            if(!g.drag&&Math.hypot(x-g.x,y-g.y)<=9&&this.itemAt(x,y)?.id===g.item.id)this.arm(g.item);
            return;
        }
        this.move(e);this.resetGesture();
        if(this.frame.phase==='lobby'&&(g.startButton!==this.ready.onStartButton(x,y)||g.sidebar!==this.ready.sidebarHit(x,y)))return;
        if(!g.drag){this.tap(x,y,g.guide);return;}
        if(this.frame.phase!=='battle')return;
        if(g.unit)this.merge(g.unit,this.unitAt(x,y));
        if(g.item){
            if(x>=0&&x<=390&&y>77&&y<this.height-305&&
                !(x>=336&&this.hud.sideAt(y)>=0)&&!this.leftControl(x,y))this.use(g.item);
            else this.note(text.cancelItem);
        }
    }
    private cycleAim(step:number):void{
        const a=this.aim!,friend=a.item!=='A03';
        const list=(friend?this.frame.roster.units:this.frame.enemies).filter((u:any)=>this.eligible(a.item,u));
        const index=list.findIndex((u:any)=>(friend?u.id:u.originalId)===a.target?.id);
        const u=list[(index<0?(step>0?0:list.length-1):index+step+list.length)%list.length];
        a.point=a.anchor=undefined;a.keyboard=true;a.lost=false;
        a.target=u?{id:friend?u.id:u.originalId,segment:u.lifeSegmentId}:undefined;
        this.preview();
    }
    private key(e:EventKeyboard):void{
        if(this.identity||this.suspended||this.video.busy||this.startRequested)return;
        const key=e.keyCode,f=this.frame;
        if(this.assist&&document.activeElement===this.assist&&(key===KeyCode.SPACE||key===KeyCode.ENTER))return;
        if(this.title){
            if(key===KeyCode.ENTER||key===KeyCode.SPACE)this.enter();
            return;
        }
        if(this.enterGuard>0&&key===KeyCode.ENTER)return;
        if(this.gesture){
            if(this.aim&&(key===KeyCode.ESCAPE||key===KeyCode.SPACE)){
                this.resetGesture();this.note(text.cancelItem);
                if(key===KeyCode.SPACE)this.send('pause');
            }
            return;
        }
        if(this.aim){
            if(key===KeyCode.ESCAPE){this.resetGesture();this.note(text.cancelItem);}
            else if(key===KeyCode.ARROW_UP||key===KeyCode.ARROW_LEFT)this.cycleAim(-1);
            else if(key===KeyCode.ARROW_DOWN||key===KeyCode.ARROW_RIGHT)this.cycleAim(1);
            else if(key===KeyCode.ENTER||key===KeyCode.SPACE)this.finishAim();
            return;
        }
        if(this.guide.opened){
            if(key===KeyCode.ESCAPE||key===KeyCode.KEY_M||key===KeyCode.ENTER)this.guideAction('close');
            else if(key===KeyCode.ARROW_LEFT)this.guideAction(-1);
            else if(key===KeyCode.ARROW_RIGHT)this.guideAction(1);
            return;
        }
        if(!this.showing&&f.phase==='battle'&&key===KeyCode.KEY_M){
            this.openGuide(this.encounter.focus);return;
        }
        if(!this.showing&&f.phase==='battle'&&(key===KeyCode.KEY_Q||key===KeyCode.KEY_E)){
            const item=f.daily?.active[key===KeyCode.KEY_Q?0:1];
            if(targeted(item?.id)){this.arm(item);if(this.aim)this.cycleAim(1);}
            return;
        }
        if(this.showing){
            if(key===KeyCode.ESCAPE||key===KeyCode.ENTER)this.viewCards('');
            return;
        }
        if(f.phase==='battle'&&key>=KeyCode.DIGIT_1&&key<=KeyCode.DIGIT_5){
            this.viewCards(gods[key-KeyCode.DIGIT_1]);return;
        }
        if(f.phase==='lobby'||f.phase==='result'){
            const view=f.phase==='result'?this.shop:this.ready;
            if(key===KeyCode.ENTER)view.activate();
            else if(key===KeyCode.ESCAPE)view.back();
            else if(key===KeyCode.ARROW_UP||key===KeyCode.ARROW_LEFT)view.moveFocus(-1);
            else if(key===KeyCode.ARROW_DOWN||key===KeyCode.ARROW_RIGHT)view.moveFocus(1);
            return;
        }
        if(f.phase==='battle'){
            if(key===KeyCode.SPACE||key===KeyCode.ESCAPE)this.send('pause');
            if(key===KeyCode.KEY_S)this.summon();
            if(key===KeyCode.KEY_U)this.send('openChoices');
        }else if(key===KeyCode.ESCAPE||(key===KeyCode.SPACE&&f.phase==='paused'))this.panels.back();
        else if(key===KeyCode.ENTER)this.panels.activate();
        else if(key===KeyCode.ARROW_UP||key===KeyCode.ARROW_LEFT)this.panels.moveFocus(-1);
        else if(key===KeyCode.ARROW_DOWN||key===KeyCode.ARROW_RIGHT)this.panels.moveFocus(1);
    }
    dispose():void{
        this.assist?.remove();this.assist=undefined;
        this.local?.dispose();
        this.closed=true;this.video?.dispose();this.receipt=undefined;
        input.off(Input.EventType.TOUCH_START,this.down,this);
        input.off(Input.EventType.TOUCH_MOVE,this.move,this);
        input.off(Input.EventType.TOUCH_END,this.up,this);
        input.off(Input.EventType.TOUCH_CANCEL,this.cancel,this);
        input.off(Input.EventType.KEY_DOWN,this.key,this);
        input.off(Input.EventType.GAMEPAD_INPUT,this.pad,this);
        this.identity?.node.destroy();
        this.sound?.dispose();this.damage?.dispose();this.root.destroy();this.art.dispose();
    }
}
