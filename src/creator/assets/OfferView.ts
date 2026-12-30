import {Color,Label,Node,UIOpacity,UITransform} from 'cc';
import {Piece,StageArt,layer} from './StageArt';
import {seatX,seatY} from './BattleHeader';
import {label,Preferences} from './StageHud';
import {Offer,offerCopy,panelText as t} from './PanelText';

// The reel's 720-wide keyframes, scaled to the live 390-unit battle viewport.
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
const ease=(v:number)=>1-(1-clamp(v))**3;
function smooth(v:number):number{const u=clamp(v);return u*u*(3-2*u);}
const accents:Record<string,string>={wind:'#114654',water:'#115B80',ice:'#162E73',
    thunder:'#581982',fire:'#AE3012',team:'#713C0B'};
const flip=.285,stagger=.06,travel=.72;
type Action=()=>void;
type Hand={id:string;candidates:Offer[];selected:string[]};
type Unit={god:string;slot:number;tier:number;spawnOrder:number};

function opacity(node:Node):UIOpacity {
    node.addComponent(UITransform);
    return node.addComponent(UIOpacity);
}
function line(l:Label,size:number,content:string,ink:string):void{
    l.string=content;l.fontSize=size*2;l.lineHeight=Math.ceil(2.45*size);
    l.color=new Color().fromHEX(ink);
}
function card(parent:Node,art:StageArt){
    const root=layer(parent,'Blessing'),alpha=opacity(root);
    const paper=new Piece(root,art,'Card');
    const shine=new Piece(root,art,'Gleam');
    const copy=layer(root,'Lettering');
    const deity=label(copy,'Patron',0,-92,12,'','#fff8db','#391b2a');
    const title=label(copy,'Name',0,21,17,'','#fffae6','#46141b');
    const lead=label(copy,'Effect',0,55,15);
    const value=label(copy,'Amount',0,76,17);
    lead.enableOutline=value.enableOutline=false;
    const check=new Piece(copy,art,'Selected');
    const sparks=Array.from({length:4},()=>new Piece(copy,art,'Inlay'));
    const trail=Array.from({length:9},()=>new Piece(parent,art,'Stardust'));
    return {root,alpha,paper,shine,copy,deity,title,lead,value,check,sparks,trail,
        selected:false,since:-1,key:'',x:0,tx:195,ty:0};
}

/** One presentation per choice. No game state changes until the caller confirms. */
export class OfferView {
    private root:Node;
    private shade:Piece;
    private cards:ReturnType<typeof card>[];
    private button:Piece;
    private dust:Piece[];
    private clock=0;
    private identity='';
    private quiet=false;
    private contrast=false;
    private ad=false;
    private height=0;
    private count=0;
    private picked=false;
    private leaving=0;
    private complete?:Action;
    constructor(parent:Node,art:StageArt){
        this.root=layer(parent,'BlessingReel');
        this.root.active=false;
        this.shade=new Piece(this.root,art,'BlessingHalo');
        this.dust=Array.from({length:18},()=>new Piece(this.root,art,'Mote'));
        this.cards=Array.from({length:3},()=>card(this.root,art));
        this.button=new Piece(this.root,art,'Confirm');
    }
    get flying():boolean{return !!this.complete;}
    /** Exit or invalidate a choice without carrying a callback into another run. */
    hide():void {
        this.root.active=false;
        this.identity='';this.complete=undefined;
    }
    /** Returns true only when entering a new hand, never on focus or selection changes. */
    show(choice:Hand,roster:Unit[],h:number,p:Preferences,ad:boolean):boolean{
        const id=choice.id+'/'+choice.candidates.map(v=>v.id).join('/');
        const open=id!==this.identity;
        if(open){this.clock=0;this.complete=undefined;this.identity=id;}
        this.root.active=true;
        this.height=h;this.ad=ad;this.quiet=p.quiet;this.contrast=p.contrast;
        this.count=choice.candidates.length;
        this.picked=choice.selected.length>0;
        for(let i=0;i<this.cards.length;i++){
            const a=this.cards[i],o=choice.candidates[i];
            for(const trail of a.trail)trail.hide();
            a.root.active=!!o;
            if(!o)continue;
            const [title,lead,amount]=offerCopy(o),god=o.unit_type;
            const selected=choice.selected.includes(o.id);
            if(open||a.selected!==selected)a.since=open?-1:this.clock;
            a.selected=selected;a.key='offer_'+god;
            a.x=195+(i-(this.count-1)/2)*126;
            // Mirror the first ready caster without changing the roster or choosing an attack.
            let u:Unit|undefined;
            if(god!=='team')for(const v of roster){
                if(v.god!==god)continue;
                if(!u||v.tier>u.tier||(v.tier===u.tier&&v.spawnOrder<u.spawnOrder))u=v;
            }
            a.tx=u?seatX(u.slot):195;
            a.ty=u?seatY(u.slot,h)-h/2:h/2-46;
            const tag=t.deity[god]+(o.kind==='core'?(o.level===2?t.enhanced:t.technique):'');
            line(a.deity,p.large?14:12.5,tag,'#FFF9D2');
            line(a.title,title.length>4?(p.large?17:16):(p.large?19:17.5),title,'#fff6ce');
            line(a.lead,p.large?16:15,lead,'#432216');
            line(a.value,amount.length<=5?(p.large?19:17):(p.large?17:16),amount,p.contrast?'#27142c':accents[god]);
        }
        // Selected edges and ticks must stay in front of adjacent foils.
        for(const a of this.cards)if(a.selected)a.root.setSiblingIndex(-1);
        this.draw();
        return open;
    }
    /** Consume a first tap during the turn so hidden choices never receive it. */
    reveal():boolean{
        if(!this.root.active||this.quiet||this.clock>=flip+2*stagger)return false;
        this.clock=flip+2*stagger;this.draw();return true;
    }
    /** A second tap can skip the flight, but cannot accept the same offer twice. */
    skipFlight():void{
        const done=this.complete;
        this.complete=undefined;
        done?.();
    }
    accept(done:Action):void{
        if(this.flying)return;
        if(this.quiet){done();return;}
        this.reveal();this.leaving=this.clock;this.complete=done;
    }
    /** UI clock only. Battle remains paused for all of this animation. */
    update(dt:number):void{
        if(!this.root.active||this.quiet)return;
        this.clock+=Math.max(0,dt);
        if(this.flying&&this.clock-this.leaving>=travel){this.skipFlight();return;}
        this.draw();
    }
    private draw():void{
        const t=this.clock,quiet=this.quiet,fly=this.flying?clamp((t-this.leaving)/travel):0;
        const fade=1-smooth(fly),reveal=quiet?1:ease(t/.32);
        this.shade.put('offer_bg',0,195,0,1,this.height/780,0,reveal*fade);
        for(let j=0;j<this.dust.length;j++){
            const m=this.dust[j];
            if(quiet){m.hide();continue;}
            const x=(j*121.3+15)%390,y=300-(t*(18+j%3*5)+j*81.7)%600;
            const z=j%4?.19:.4;
            m.put('offer_star',0,x,y,z,z,t*18+j*74,reveal*fade*(.51+.35*Math.sin(4*t+j)));
        }
        if(this.ad)this.button.hide();
        else{
            const s=1-.085*Math.sin(Math.PI*clamp(fly*3));
            this.button.put(this.picked?'offer_yes':'offer_no',0,195,180,s,s,0,
                (quiet?1:smooth((t-.24)/.15))*(1-ease(fly*3)));
        }
        for(let i=0;i<this.count;i++){
            const a=this.cards[i],side=i-(this.count-1)/2;
            const flipT=quiet?1:clamp((t-stagger*i)/flip);
            const front=flipT>=.5;
            const pick=quiet?1:smooth((t-a.since)/.24);
            const scale=a.selected?1.16:side===0&&!this.picked?1.10:.965;
            const active=a.selected||(!this.picked&&side===0);
            const dim=this.picked&&!a.selected;
            const press=a.selected&&!quiet?.05*Math.sin(clamp((t-a.since)/.38)*2*Math.PI):0;
            const q=a.selected?smooth(fly):0,z=(scale-press)*(1-.91*q)*(this.ad?.86:1);
            const y0=this.ad?-32:-13;
            const x=a.x+(a.tx-a.x)*q+(a.selected?0:side*fly*70);
            const y=y0+(a.ty-y0)*q+50*(1-ease(flipT))-17*Math.sin(Math.PI*q);
            a.root.setPosition(x,-y);
            a.root.angle=quiet?0:-side*2.58*(a.selected?1-pick:1)-q*26;
            a.root.setScale(z*Math.max(.03,Math.abs(Math.cos(flipT*Math.PI))),z,1);
            a.alpha.opacity=Math.round(255*ease(flipT)*(dim?(this.contrast?.85:.61):1)*
                (a.selected?1-smooth((fly-.38)/.48):1-ease(fly*2.1)));
            a.paper.put(front?a.key:'offer_back',0,0,0);
            a.copy.active=front;
            if(front&&a.selected)a.check.put('offer_check',0,0,104,pick,pick);
            else a.check.hide();
            const shine=((t+.1)*.83)%1;
            if(!quiet&&front&&active&&shine<.45&&!fly)
                a.shine.put('offer_shine',0,-28+shine*125,0,1,.96,-7,.62*Math.sin(shine/.45*Math.PI));
            else a.shine.hide();
            for(let k=0;k<a.sparks.length;k++){
                const star=a.sparks[k];
                if(!active||quiet){star.hide();continue;}
                const s=(.61+.19*Math.sin(6*t+k*5))*(1-fly);
                star.put('offer_star',0,k%2?52:-52,k<2?-87:78,s,s,t*17+k*11);
            }
            if(a.selected&&fly>0){
                for(let j=0;j<a.trail.length;j++){
                    const p=smooth(fly-j*.035),v=1-j/a.trail.length;
                    const tx=a.x+(a.tx-a.x)*p+Math.sin(j*4.3)*14*(1-v);
                    const ty=y0+(a.ty-y0)*p-17*Math.sin(p*Math.PI);
                    const end=smooth((fly-.75)*5);
                    const s=(j===0?1+end*2:.62*v);
                    a.trail[j].put('offer_star',0,tx,ty,s,s,fly*46+j*31,
                        v*smooth(fly*4)*(1-smooth((fly-.9)*10)));
                }
            }
        }
    }
}
