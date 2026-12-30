import { Color, Graphics, Label, Node, UITransform } from 'cc';
import { layer, Piece, StageArt } from './StageArt';
import { label, plate, Preferences } from './StageHud';
import { Offer, panelText as t, offerCopy } from './PanelText';
import { OfferView } from './OfferView';

import type { Attempt, ChoiceVideo, Outcome } from './ChoiceVideo';

interface Choice {
    id:string; candidates:Offer[]; selected:string[]; locked:string[];
    doubleEntitled:boolean; refreshReason:string|null; invalidatedIds:string[];
    attempt?:Attempt;
}
type Action=()=>void;
type Target={x:number;y:number;w:number;h:number;run:Action};
type Overlay='bag'|'leave'|'single'|'';
const ink='#16213B', gold='#FFE195', cream='#FFFAE9', edge='#DBAF6D';
const color=(hex:string)=>new Color().fromHEX(hex);

/** One modal layer. Only UI confirmation and input focus live here. */
export class PlayPanels {
    private root:Node;
    private reel:OfferView;
    private g:Graphics;
    private ring:Graphics;
    private labels:Label[]=[];
    private images:Piece[]=[];
    private used=0;
    private drawn=0;
    private frame:any;
    private height=0;
    private prefs!:Preferences;
    private overlay:Overlay='';
    private targets:Target[]=[];
    private focus=-1;
    private cancel?:Action;

    private feedback='';
    videoResult(outcome:Outcome):void{
        this.feedback=outcome==='cancel'?t.videoCancelled:outcome==='failed'?t.videoFailed:'';
    }
    constructor(parent:Node,private art:StageArt,private send:(op:string,payload?:any)=>void,private video:ChoiceVideo){
        this.root=layer(parent,'PlayPanels');
        this.reel=new OfferView(this.root,art);
        this.g=layer(this.root,'PanelSurface').addComponent(Graphics);
        this.ring=layer(this.root,'PanelFocus').addComponent(Graphics);
        this.root.active=false;
    }
    /** Advance the independent UI clock while the battle phase is choices. */
    update(dt:number):void{this.reel.update(dt);}
    /** Render a projection after an engine command or viewport change. */
    show(frame:any,height:number,prefs:Preferences):void {
        if(frame.runId!==this.frame?.runId||frame.choice?.id!==this.frame?.choice?.id||frame.choice?.attempt)this.feedback='';
        if(frame.choice?.attempt?.status!==this.frame?.choice?.attempt?.status||frame.phase!==this.frame?.phase || frame.choice?.id!==this.frame?.choice?.id ||
            frame.runId!==this.frame?.runId || frame.choice?.attempt?.id!==this.frame?.choice?.attempt?.id){
            this.reel.hide();
            this.overlay='';
            this.focus=-1;
        }
        this.frame=frame;
        this.height=height;
        this.prefs=prefs;
        this.paint();
    }
    /** Accept a completed tap in top-left design coordinates. Dispatch only one target. */
    tap(x:number,y:number):void {
        if(this.reel.flying){this.reel.skipFlight();return;}
        if(this.reel.reveal())return;
        this.focus=-1;
        this.drawFocus();
        const hit=this.targets.find(b=>Math.abs(x-b.x)<=b.w/2 && Math.abs(y-this.height/2-b.y)<=b.h/2);
        hit?.run();
    }
    /** Dismiss the innermost dialog, preserving the current selection. */
    back():void {if(this.reel.flying)this.reel.skipFlight();else this.cancel?.();}
    /** Shared keyboard and controller traversal. */
    moveFocus(step:number):void {
        if(this.reel.flying)return;
        const n=this.targets.length;
        if(!n)return;
        this.focus=this.focus<0?(step<0?n-1:0):(this.focus+step+n)%n;
        this.drawFocus();
    }
    /** Trigger the focused action only. */
    activate():void {if(this.reel.flying)this.reel.skipFlight();else if(!this.reel.reveal())this.targets[this.focus]?.run();}

    private drawFocus():void {
        this.ring.clear();
        const a=this.targets[this.focus];
        if(!a)return;
        this.ring.strokeColor=color('#278BFC');
        this.ring.lineWidth=3;
        this.ring.roundRect(a.x-a.w/2,-a.y-a.h/2,a.w,a.h,9);
        this.ring.stroke();
    }
    private open(which:Overlay):void {
        this.overlay=which;
        this.focus=-1;
        this.paint();
    }
    private paint():void {
        this.targets.length=0;
        this.cancel=undefined;
        this.used=this.drawn=0;
        const f=this.frame;
        const visible=['choices','paused','expansion'].includes(f.phase);
        const cards=f.phase==='choices'&&!f.choice?.attempt&&this.overlay!=='single';
        if(!cards)this.reel.hide();
        this.root.active=visible;
        if(!visible)return;
        this.root.setPosition(0,-this.height/2);
        this.g.node.active=true;this.g.clear();
        if(!cards){
            this.g.fillColor=new Color(9,10,33,this.prefs.contrast?214:178);
            this.g.rect(0,-this.height/2,390,this.height);
            this.g.fill();
        }
        if(f.phase==='expansion')this.expansion(f.expansion);
        else if(f.phase==='choices')this.choices(f.choice);
        else if(f.phase==='paused')this.pause();
        for(let i=this.used;i<this.labels.length;i++)this.labels[i].node.active=false;
        for(let i=this.drawn;i<this.images.length;i++)this.images[i].hide();
        if(this.focus>=this.targets.length)this.focus=-1;
        this.drawFocus();
        this.ring.node.setSiblingIndex(-1);
        if(this.reel.flying)this.hideActions();
    }
    private hideActions():void{
        this.ring.clear();this.g.node.active=false;
        for(const img of this.images)img.hide();
        for(const l of this.labels)l.node.active=false;
    }
    private rect(x:number,y:number,w:number,h:number,r:number,tint:string):void {
        this.g.fillColor=color(tint);
        this.g.roundRect(x-w/2,-y-h/2,w,h,r);
        this.g.fill();
    }
    private image(key:string,x:number,y:number,s:number):void {
        const i=this.drawn++;
        const piece=this.images[i]??(this.images[i]=new Piece(this.root,this.art,'Emblem'+i));
        piece.put(key,0,x,y,s,s);
    }
    private text(x:number,y:number,size:number,content:string,tint=cream,left=false):void {
        const i=this.used++;
        const l=this.labels[i]??(this.labels[i]=label(this.root,'Caption'+i,x,y,size));
        l.node.active=true;
        l.node.setPosition(x,-y);
        l.node.getComponent(UITransform)!.setAnchorPoint(left?0:.5,.5);
        l.horizontalAlign=left?Label.HorizontalAlign.LEFT:Label.HorizontalAlign.CENTER;
        const font=size+(this.prefs.large?2:0);
        l.fontSize=font*2;
        l.lineHeight=Math.round(font*(content.includes('\n')?2.3:2.5));
        l.enableOutline=false;
        l.color=color(tint);
        l.string=content;
    }
    private panel(h:number,title:string):void {
        const y=-h/2+41;
        plate(this.g,14,-h/2,362,h,'panel',21);
        for(const x of [75,315]){
            this.rect(x,y,54,1.5,.7,edge);
            this.rect(x,y+4,34,1,.5,edge);
            this.image('item_007',x,y,.65);
        }
        this.text(195,y,title===t.title?28:23,title,gold);
        const heading=this.labels[this.used-1];
        heading.enableOutline=true;
        heading.outlineWidth=4;
        heading.outlineColor=color('#45202B');
    }
    private button(x:number,y:number,w:number,caption:string,run?:Action,primary=false):void {
        const strong=primary&&!!run;
        const danger=caption===t.leave&&primary;
        plate(this.g,x-w/2,y-24,w,48,!run?'dim':danger?'red':strong?'primary':'soft',12);
        this.text(x,y-1,16,caption,!run?'#D1DBE5':strong&&!danger?'#603115':cream);
        if(run)this.targets.push({x,y,w,h:48,run});
    }
    private pair(y:number,left:string,right:string,cancel:Action,confirm?:Action):void {
        this.cancel=cancel;
        this.button(111,y,156,left,cancel);
        this.button(279,y,156,right,confirm,true);
    }
    private ad(title:string,hint:string,finish:(outcome:string)=>void):void {
        this.panel(338,title);
        this.text(195,-45,16,hint);
        this.pair(70,t.cancel,t.done,()=>finish('cancel'),()=>finish('success'));
        this.button(195,122,186,t.fail,()=>finish('failed'));
    }
    private expansion(e:{id:string;capacity:number;gain:number}):void {
        const finish=(outcome:string)=>this.send('finishExpansion',{flowId:e.id,kind:'ad',outcome});
        const enabled=this.video.enabled('expand'),pending=this.video.pending('expand');
        if(!this.video.native&&enabled){
            this.ad(t.expand,t.capacity(e.capacity,e.gain),finish);
            return;
        }
        const cancel=()=>finish('cancel');
        this.panel(276,pending==='pending'?t.videoLoading:pending?t.checking:t.expand);
        if(pending==='unknown'||!enabled&&!pending){
            this.text(195,-10,16,pending?t.expandWait:t.expandBlocked);
            this.cancel=cancel;
            this.button(195,70,220,t.resume,cancel);
            return;
        }
        this.text(195,-10,16,t.expandHint(e.capacity,e.gain));
        if(!pending)this.pair(70,t.cancel,t.watch,cancel,()=>this.send('expandAd',{flowId:e.id}));
    }
    private confirm(title:string,hint:string,left:string,right:string,accept:Action):void {
        this.panel(252,title);
        this.text(195,-11,16,hint);
        this.pair(70,left,right,()=>this.open(''),accept);
    }

    private choices(c:Choice):void {
        const choice=(op:string,cardId?:string)=>this.send('choice',{choiceId:c.id,action:{op,cardId}});
        const a=c.attempt;
        if(a&&(a.external||this.video.native)){
            const waiting=a.status==='pending';
            this.panel(276,waiting?t.videoLoading:t.checking);
            this.text(195,-10,16,waiting?t.adBody:t.checkHint);
            if(!waiting){
                this.cancel=()=>choice('defer');
                this.button(195,76,220,t.defer,this.cancel);
                this.focus=0;
            }
            return;
        }
        if(a){
            this.ad(t.simulation,t.adBody,outcome=>this.send('finishAd',{
                scope:'choice',choiceId:c.id,runId:a.runId,attemptId:a.id,outcome,
            }));
            return;
        }
        const accept=()=>{
            if(this.reel.flying)return;
            this.send('offerSound',{key:'confirm'});
            this.hideActions();
            this.reel.accept(()=>choice('confirm'));
        };
        if(this.overlay==='single'){
            this.confirm(t.single,t.singleHint,t.more,t.one,()=>{this.open('');accept();});
            return;
        }
        const n=c.candidates.length, limit=c.doubleEntitled?2:1;
        const canRefresh=c.doubleEntitled||(n>1&&this.video.enabled('choice'));
        if(this.reel.show(c,this.frame.roster.units,this.height,this.prefs,canRefresh))
            this.send('offerSound',{key:'open'});
        const selectedCard=c.candidates.find(card=>card.id===c.selected[c.selected.length-1]);
        const info=selectedCard?offerCopy(selectedCard)[3]:this.feedback||
            (c.invalidatedIds.length?t.expired:n>0&&n<3?t.short:canRefresh?t.lockHint:'');
        c.candidates.forEach((card,i)=>{
            const x=195+(i-(n-1)/2)*126;
            const selected=c.selected.includes(card.id),locked=c.locked.includes(card.id);
            const canLock=locked||c.locked.length<2;
            if(selected||c.selected.length<limit){
                this.targets.push({x,y:canRefresh?-32:-13,w:120,h:canRefresh?207:248,run:()=>{
                    this.send('offerSound',{key:'pick'});
                    choice('select',card.id);
                }});
            }
            if(!canRefresh)return;
            plate(this.g,x-48,89,96,42,locked?'primary':canLock?'soft':'dim',11);
            this.image('padlock',x-20,109,1);
            this.text(x+10,109,14,locked?t.unlock:canLock?t.lock:t.full,locked?ink:cream);
            if(canLock)this.targets.push({x,y:110,w:100,h:48,run:()=>choice('lock',card.id)});
        });
        if(!n)this.text(195,-20,17,t.unavailable);
        if(info)this.text(195,canRefresh?205:143,info.length>23?13:14,info,cream);
        const defer=()=>choice('defer');
        const confirm=!c.selected.length?undefined:()=>{
            if(c.doubleEntitled&&c.selected.length===1&&n>1)this.open('single');
            else accept();
        };
        if(!canRefresh){
            this.cancel=defer;
            this.text(195,237,14,t.deferOffer,'#FFE6B0');
            this.targets.push({x:195,y:237,w:122,h:46,run:defer});
            if(confirm)this.targets.push({x:195,y:180,w:164,h:48,run:confirm});
            return;
        }
        if(c.doubleEntitled){
            const reason=c.refreshReason;
            this.button(195,161,324,!reason?t.refresh:reason==='no_replaceable_slot'?t.unlockFirst:t.noOther,
                reason?undefined:()=>choice('refresh'));
        }else if(canRefresh){
            this.button(195,161,324,t.upgrade,()=>this.send('beginChoiceAd',{choiceId:c.id}));
        }
        this.text(111,234,16,t.selected(c.selected.length,limit),gold);
        this.text(279,234,16,t.locked(c.locked.length));
        this.pair(278,t.defer,t.confirm,defer,confirm);
    }
    private pause():void {
        const daily=this.frame.daily;
        const items=daily?[...daily.active,...daily.passive]:[];
        if(this.overlay==='bag'){
            this.panel(490,t.bag);
            this.text(195,-161,14,t.bagHint,cream);
            items.forEach((item,i)=>{
                const y=-119+i*48;
                plate(this.g,35,y-21,320,42,'paper',9);
                this.image('daily_'+item.id,63,y,.8);
                this.text(95,y,15,item.name,ink,true);
                this.text(285,y,14,!item.implemented?t.collection:item.kind==='active'?t.active:t.passive,'#854318');
            });
            this.cancel=()=>this.open('');
            this.button(195,189,220,t.stay,this.cancel);
            return;
        }
        if(this.overlay==='leave'){
            this.confirm(t.quitTitle,t.warn,t.stay,t.leave,()=>this.send('abandon'));
            return;
        }
        this.panel(534,t.pause);
        const rates=this.frame.criticalProfiles;
        if(rates){
            plate(this.g,33,-206,324,98,'paper',13);
            this.text(195,-185,14,t.critical(rates.wind.criticalMultiplier),'#703B1E');
            ['wind','thunder','water','fire','ice'].forEach((key,i)=>{
                const x=69+i*63;
                this.image('mini_'+key,x-11,-155,.63);
                this.text(x+15,-155,14,t.gods[i],ink);
                this.text(x,-128,14,String(rates[key].criticalBp/100)+'%',ink);
            });
        }
        (['audio','large','quiet','contrast'] as const).forEach((key,i)=>{
            const y=-68+50*i,on=this.prefs[key];
            this.rect(195,y,324,46,9,this.prefs.contrast?'#0D1428':'#253D5C');
            this.text(52,y,16,t[key],cream,true);
            this.rect(311,y,64,30,15,on?gold:'#0C1B34');
            this.rect(311+(on?17:-17),y,22,22,11,on?ink:cream);
            this.text(311+(on?-12:12),y,14,on?t.on:t.off,on?ink:cream);
            this.targets.push({x:195,y,w:324,h:46,run:()=>this.send('pref',{key})});
        });
        if(items.length)this.button(195,136,324,t.viewBag(items.length),()=>this.open('bag'));
        else this.text(195,134,14,t.warn,gold);
        this.pair(194,t.leave,t.resume,()=>this.open('leave'),()=>this.send('resume'));
        this.cancel=()=>this.send('resume');
    }
}
