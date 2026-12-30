import { Color, Graphics, Label, Node, UITransform } from 'cc';
import { layer, Piece, StageArt } from './StageArt';
import { label, Preferences } from './StageHud';
import { benefit, Offer, panelText as t } from './PanelText';

import type { Attempt, ChoiceVideo, Outcome } from './ChoiceVideo';

interface Choice {
    id:string; candidates:Offer[]; selected:string[]; locked:string[];
    doubleEntitled:boolean; refreshReason:string|null; invalidatedIds:string[];
    attempt?:Attempt;
}
type Action=()=>void;
type Target={x:number;y:number;w:number;h:number;run:Action};
type Overlay='bag'|'leave'|'single'|'';
const ink='#12383D', gold='#F9D78A', cream='#FFFAE9', edge='#B29153';
const color=(hex:string)=>new Color().fromHEX(hex);

/** One modal layer. Only UI confirmation and input focus live here. */
export class PlayPanels {
    private root:Node;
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
        this.g=layer(this.root,'PanelSurface').addComponent(Graphics);
        this.ring=layer(this.root,'PanelFocus').addComponent(Graphics);
        this.root.active=false;
    }
    /** Render a projection after an engine command or viewport change. */
    show(frame:any,height:number,prefs:Preferences):void {
        if(frame.runId!==this.frame?.runId||frame.choice?.id!==this.frame?.choice?.id||frame.choice?.attempt)this.feedback='';
        if(frame.choice?.attempt?.status!==this.frame?.choice?.attempt?.status||frame.phase!==this.frame?.phase || frame.choice?.id!==this.frame?.choice?.id ||
            frame.runId!==this.frame?.runId || frame.choice?.attempt?.id!==this.frame?.choice?.attempt?.id){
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
        this.focus=-1;
        this.drawFocus();
        const hit=this.targets.find(b=>Math.abs(x-b.x)<=b.w/2 && Math.abs(y-this.height/2-b.y)<=b.h/2);
        hit?.run();
    }
    /** Dismiss the innermost dialog, preserving the current selection. */
    back():void {this.cancel?.();}
    /** Shared keyboard and controller traversal. */
    moveFocus(step:number):void {
        const n=this.targets.length;
        if(!n)return;
        this.focus=this.focus<0?(step<0?n-1:0):(this.focus+step+n)%n;
        this.drawFocus();
    }
    /** Trigger the focused action only. */
    activate():void {this.targets[this.focus]?.run();}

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
        this.root.active=visible;
        if(!visible)return;
        this.root.setPosition(0,-this.height/2);
        this.g.clear();
        this.g.fillColor=new Color(3,20,29,182);
        this.g.rect(0,-this.height/2,390,this.height);
        this.g.fill();
        if(f.phase==='expansion')this.expansion(f.expansion);
        else if(f.phase==='choices')this.choices(f.choice);
        else if(f.phase==='paused')this.pause();
        for(let i=this.used;i<this.labels.length;i++)this.labels[i].node.active=false;
        for(let i=this.drawn;i<this.images.length;i++)this.images[i].hide();
        if(this.focus>=this.targets.length)this.focus=-1;
        this.drawFocus();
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
        l.lineHeight=Math.round(font*2.5);
        l.enableOutline=false;
        l.color=color(tint);
        l.string=content;
    }
    private panel(h:number,title:string):void {
        const y=-h/2+41;
        this.rect(195,4,360,h+3,23,'#081F26');
        this.rect(195,0,358,h,22,this.prefs.contrast?gold:edge);
        this.rect(195,0,354,h-4,20,this.prefs.contrast?'#06262E':ink);
        for(const x of [75,315]){
            this.rect(x,y,54,2,1,edge);
            this.image('star',x,y,.35);
        }
        this.text(195,y,23,title,gold);
    }
    private button(x:number,y:number,w:number,caption:string,run?:Action,primary=false):void {
        const strong=primary&&!!run;
        this.rect(x,y,w,48,11,run?(strong?'#C58E41':edge):'#4D6868');
        this.rect(x,y-1,w-3,44,10,!run?'#375357':strong?gold:'#225359');
        this.text(x,y-1,16,caption,!run?'#B8C9C6':strong?ink:cream);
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
        if(this.overlay==='single'){
            this.confirm(t.single,t.singleHint,t.more,t.one,()=>choice('confirm'));
            return;
        }
        const n=c.candidates.length, limit=c.doubleEntitled?2:1;
        const canRefresh=c.doubleEntitled||(n>1&&this.video.enabled('choice'));
        const offset=canRefresh?0:24;
        this.panel(614-offset*2,t.title);
        this.text(195,-228+offset,14,this.feedback||(c.invalidatedIds.length?t.expired:
            canRefresh?t.choose+' · '+t.lockHint:t.pickOne));
        c.candidates.forEach((card,i)=>{
            const y=-152+offset+i*110, selected=c.selected.includes(card.id), locked=c.locked.includes(card.id);
            const canLock=locked||c.locked.length<2;
            this.rect(195,y,326,100,13,selected?'#FFBC42':edge);
            this.rect(195,y,selected?318:324,selected?92:98,11,selected?'#FFF1C6':cream);
            this.rect(66,y-6,50,50,25,'#224A50');
            this.image(card.unit_type==='team'?'idol':'portrait_'+card.unit_type,66,y-6,.75);
            if(selected){
                this.rect(66,y+27,24,24,12,this.prefs.contrast?'#163D97':ink);
                this.g.strokeColor=color(cream);
                this.g.lineWidth=3;
                this.g.moveTo(59,-y-26);this.g.lineTo(64,-y-31);this.g.lineTo(73,-y-22);
                this.g.stroke();
            }
            const description=benefit(card);
            const extended=description.split('\n').length===3;
            this.text(99,y-(extended?31:23),card.name.length>=10?16:17,card.name,ink,true);
            this.text(99,y+(extended?11:12),14,description,this.prefs.contrast?'#101E28':'#315255',true);
            if(selected||c.selected.length<limit){
                this.targets.push({x:canRefresh?161:195,y,w:canRefresh?258:326,h:100,run:()=>choice('select',card.id)});
            }
            if(!canRefresh)return;
            this.rect(322,y,52,52,10,locked?ink:canLock?'#E7D6AA':'#E5E3D9');
            this.text(322,y,14,locked?t.unlock:canLock?t.lock:t.full,locked?cream:ink);
            if(canLock)this.targets.push({x:322,y,w:60,h:62,run:()=>choice('lock',card.id)});
        });
        if(n<3)this.text(195,(n===0?-42:68)+offset,15,n?t.short:t.unavailable);
        if(c.doubleEntitled){
            const reason=c.refreshReason;
            this.button(195,148,324,!reason?t.refresh:reason==='no_replaceable_slot'?t.unlockFirst:t.noOther,
                reason?undefined:()=>choice('refresh'));
        }else if(canRefresh){
            this.button(195,148,324,t.upgrade,()=>this.send('beginChoiceAd',{choiceId:c.id}));
        }
        this.text(canRefresh?111:195,199-offset,16,t.selected(c.selected.length,limit),gold);
        if(canRefresh)this.text(279,199,16,t.locked(c.locked.length));
        this.pair(255-offset,t.defer,t.confirm,()=>choice('defer'),!c.selected.length?undefined:()=>{
            if(c.doubleEntitled && c.selected.length===1 && n>1)this.open('single');
            else choice('confirm');
        });
    }
    private pause():void {
        const daily=this.frame.daily;
        const items=daily?[...daily.active,...daily.passive]:[];
        if(this.overlay==='bag'){
            this.panel(490,'本局道具');
            this.text(195,-161,14,'按开战时的持有清单生效',gold);
            items.forEach((item,i)=>{
                const y=-119+i*48;
                this.rect(195,y,320,44,9,'#20494F');
                this.image('daily_'+item.id,63,y,.8);
                this.text(95,y,15,item.name,cream,true);
                this.text(285,y,14,!item.implemented?'仅收藏':item.kind==='active'?'主动':'被动',gold);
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
            this.rect(195,-157,324,98,13,'#0B292F');
            this.text(195,-185,14,t.critical(rates.wind.criticalMultiplier),gold);
            ['wind','thunder','water','fire','ice'].forEach((key,i)=>{
                const x=69+i*63;
                this.image('portrait_'+key,x-13,-155,.4);
                this.text(x+10,-155,14,t.gods[i]);
                this.text(x,-128,14,String(rates[key].criticalBp/100)+'%');
            });
        }
        (['audio','large','quiet','contrast'] as const).forEach((key,i)=>{
            const y=-68+50*i,on=this.prefs[key];
            this.rect(195,y,324,46,9,'#20494F');
            this.text(52,y,16,t[key],cream,true);
            this.rect(311,y,64,30,15,on?gold:'#0C343A');
            this.rect(311+(on?17:-17),y,22,22,11,on?ink:cream);
            this.text(311+(on?-12:12),y,14,on?t.on:t.off,on?ink:cream);
            this.targets.push({x:195,y,w:324,h:46,run:()=>this.send('pref',{key})});
        });
        if(items.length)this.button(195,136,324,'查看本局道具 · '+items.length,()=>this.open('bag'));
        else this.text(195,134,14,'退出不退体力，不结算本局奖励',gold);
        this.pair(194,t.leave,t.resume,()=>this.open('leave'),()=>this.send('resume'));
        this.cancel=()=>this.send('resume');
    }
}
