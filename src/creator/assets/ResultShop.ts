import {Color, Graphics, Label, Node} from 'cc';
import {layer, Piece, StageArt} from './StageArt';
import {label, panel, Preferences} from './StageHud';
import {shopWords as t} from './ShopWords';
import type {ChoiceVideo} from './ChoiceVideo';

type Kind='active'|'passive';
type Item={id:string; kind:Kind; name:string; description:string; cooldown_s?:number; implemented:boolean};
type Slots={active:string[];passive:string[]};
type Offer={id:string;counter:string[];unlocked:boolean;older?:boolean;carried:boolean;
    attempt?:{id:string;status:string}};
type Shop={offer?:Offer;closed?:string;received?:string;items:Item[];inventory:Slots;
    limits:{active:number;passive:number};pending:number;older?:boolean};
type Result={result:{outcome:string};runId:string;wave:{index:number};kills:number;now:number;
    roster:{summonCount:number};shop:Shop;reopened?:boolean};
type Target={x:number;y:number;w:number;h:number;run:()=>void};
const ink='#10353D',cream='#FFFAE9',gold='#FFDA85',mint='#AFEFDD',muted='#B0C9C9',edge='#BA9258';
const color=(hex:string)=>new Color().fromHEX(hex);

// D342. The market owns the FIFO head, entitlements, limits, and inventory.
// Only unconfirmed choices and focus live here. All inputs share target bounds.
export class ResultShop {
    private root:Node;
    private g:Graphics;
    private pictures:Node;
    private captions:Node;
    private ring:Graphics;
    private labels:Label[]=[];
    private images:Piece[]=[];
    private used=0;
    private drawn=0;
    private targets:Target[]=[];
    private focus=-1;
    private cancel:()=>void=()=>this.home();
    private f!:Result;
    private h=844;
    private reward='';
    private maintenance=false;
    private tab:Kind='active';
    private selected='';
    private fromCounter=false;
    private replace='';
    private mode:'skip'|'replace'|''='';
    private message='';
    private prefs?:Preferences;
    constructor(parent:Node,private art:StageArt,private send:(op:string,payload?:any)=>any,
        private video:ChoiceVideo){
        this.root=layer(parent,'ResultShop');
        this.g=panel(this.root,'Counter');
        this.pictures=layer(this.root,'ShopArt');
        this.captions=layer(this.root,'ShopCopy');
        this.ring=panel(this.root,'ShopFocus');
        this.root.active=false;
    }
    show(frame:Result,h:number,reward:string,prefs?:Preferences,maintenance=false):void {
        this.maintenance=maintenance;
        const next=frame.shop.offer,old=this.f?.shop.offer;
        if(!this.root.active||this.f?.runId!==frame.runId||old?.id!==next?.id||old?.carried!==next?.carried){
            this.mode='';this.replace=this.selected=this.message='';
            this.tab='active';this.focus=-1;
        }else if(this.video.native&&old?.attempt&&!next?.attempt){
            const feedback=this.video.feedback('shop');
            this.message=feedback==='failed'?t.failed:feedback==='cancel'?t.cancelled:'';
        }
        if(next?.attempt?.status!==old?.attempt?.status)this.focus=-1;
        this.root.active=true;
        this.f=frame;this.h=h;this.reward=reward;this.prefs=prefs;
        this.paint();
    }
    hide():void{
        if(!this.root.active)return;
        this.root.active=false;
        this.targets.length=0;this.focus=-1;
        this.cancel=()=>this.home();
        // show initializes the frame before any interaction. Never retain a closed result.
        this.f=undefined!;
    }
    tap(x:number,y:number):void{
        if(!this.root.active)return;
        this.focus=-1;this.drawFocus();
        this.targets.find(b=>Math.abs(x-b.x)<=b.w/2&&Math.abs(y-b.y)<=b.h/2)?.run();
    }
    back():void{if(this.root.active)this.cancel();}
    activate():void{if(this.root.active)this.targets[this.focus]?.run();}
    moveFocus(delta:number):void{
        const n=this.targets.length;
        if(!this.root.active||!n)return;
        this.focus=this.focus<0?(delta<0?n-1:0):(this.focus+delta+n)%n;
        this.drawFocus();
    }
    private drawFocus():void{
        this.ring.clear();
        const b=this.targets[this.focus];
        if(!b)return;
        this.ring.strokeColor=color('#6CFFFF');
        this.ring.lineWidth=3;
        this.ring.roundRect(b.x-b.w/2,-b.y-b.h/2,b.w,b.h,9);
        this.ring.stroke();
    }
    private rect(x:number,y:number,w:number,h:number,r:number,c:string):void{
        this.g.fillColor=color(c);
        this.g.roundRect(x-w/2,-y-h/2,w,h,r);
        this.g.fill();
    }
    private text(x:number,y:number,size:number,s:string,c=cream):void{
        const i=this.used++;
        const l=this.labels[i]??(this.labels[i]=label(this.captions,'ShopLabel'+i,0,0,size));
        const font=size+(this.prefs?.large?2:0);
        l.node.active=true;
        l.node.setPosition(x,-y);
        l.fontSize=font*2;l.lineHeight=Math.round(font*2.5);
        l.enableOutline=false;l.color=color(c);l.string=s;
    }
    private image(name:string,x:number,y:number,scale:number):void{
        const i=this.drawn++;
        (this.images[i]??(this.images[i]=new Piece(this.pictures,this.art,'Goods'+i))).put(name,0,x,y,scale,scale);
    }
    private button(x:number,y:number,w:number,s:string,run?:()=>void,strong=false,h=46):void{
        const selected=strong&&!!run;
        this.rect(x,y+1,w,h,11,!run?'#446467':selected?'#B36A29':edge);
        this.rect(x,y-1,w-3,h-5,10,!run?'#29484C':selected?'#FFC263':'#225459');
        if(selected)this.rect(x,y-h*.21,w-5,h*.44,9,'#FFDF90');
        this.text(x,y-1,15,s,!run?muted:selected?'#613819':cream);
        if(run)this.targets.push({x,y,w,h,run});
    }
    private border(y:number,h:number):void{
        this.rect(195,y+3,366,h,20,'#081E28');
        this.rect(195,y,364,h,20,this.prefs?.contrast?gold:edge);
        this.rect(195,y,360,h-4,18,this.prefs?.contrast?'#04262E':ink);
    }
    private item(id?:string):Item|undefined{return this.f.shop.items.find(item=>item.id===id);}
    private own(item:Item):boolean{return this.f.shop.inventory[item.kind].includes(item.id);}
    private full(item:Item):boolean{
        const s=this.f.shop;return s.inventory[item.kind].length>=s.limits[item.kind];
    }
    private stock():string{
        const {inventory:v,limits:l}=this.f.shop;
        return t.stock(v.active.length,l.active,v.passive.length,l.passive);
    }
    private home():void{this.send('home');}
    private reset():void{
        this.mode='';this.replace=this.message='';this.focus=-1;this.paint();
    }
    private command(offer:Offer,op:string,extra={}):void{
        if(offer.id!==this.f.shop.offer?.id)return;
        this.message='';this.focus=-1;
        const reply=this.send('shop',{op,offerId:offer.id,...extra});
        if(reply&&!reply.accepted){this.message=t.error;this.paint();}
    }
    private paint():void{
        const s=this.f.shop,o=s.offer;
        this.g.clear();
        this.targets.length=0;this.used=this.drawn=0;
        this.cancel=()=>this.home();
        this.g.fillColor=new Color(3,20,29,203);
        this.g.rect(0,-this.h,390,this.h);this.g.fill();
        if(!o)this.receipt();
        else if(o.attempt?.status==='pending'&&this.video.pending('shop')!=='unknown')this.ad(o,o.attempt.id);
        else if(this.mode==='skip')this.skip(o);
        else if(this.mode==='replace')this.swap(o);
        else this.counter(o);
        for(let i=this.used;i<this.labels.length;i++)this.labels[i].node.active=false;
        for(let i=this.drawn;i<this.images.length;i++)this.images[i].hide();
        if(this.focus>=this.targets.length)this.focus=-1;
        this.drawFocus();
    }
    private header(top:number):void{
        const f=this.f,s=Math.floor(f.now);
        const time=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
        this.image('star',97,top+23,.36);this.image('star',293,top+23,.36);
        this.text(195,top+22,23,f.result.outcome==='victory'?t.win:t.loss,gold);
        this.text(195,top+48,14,t.stats(time,f.wave.index,f.kills,f.roster.summonCount));
        this.text(195,top+70,15,this.reward,mint);
    }
    private tile(item:Item,x:number,y:number,h:number,big:boolean):void{
        const picked=this.selected===item.id&&big===this.fromCounter,owned=this.own(item);
        const w=big?103:79;
        this.rect(x,y+2,w,h,10,'#061F2A');
        this.rect(x,y,w,h,10,picked?'#FFCD55':big?'#D4994C':'#507779');
        const border=picked?6:2;
        this.rect(x,y,w-border,h-border,8,big?picked?'#FFF7CF':'#F7E7C5':picked?'#206960':'#20474D');
        const scale=Math.min(big?1.24:.97,(h-23)/44);
        if(!owned)this.image('daily_'+item.id,x,y-9,scale);
        this.text(x,y+h/2-13,big?15:14,item.name,big?'#5A3819':cream);
        if(owned){
            this.rect(x,y-9,w-6,21,6,'#10383F');
            this.text(x,y-9,13,t.owned,mint);
        }
        if(picked&&!owned&&!this.f.shop.offer?.attempt&&(big||this.f.shop.offer?.unlocked)){
            this.rect(x+w/2-11,y-h/2+11,19,19,9,'#FFD465');
            this.text(x+w/2-11,y-h/2+11,14,t.picked,ink);
        }
        this.targets.push({x,y,w,h,run:()=>{this.selected=item.id;this.fromCounter=big;this.message='';this.paint();}});
    }
    private counter(o:Offer):void{
        const e=Math.min(128,this.h-694),top=(this.h-648-e)/2;
        this.border(this.h/2,648+e);
        this.header(top+e*.06);
        const line=top+88+e*.12;
        this.rect(195,line,330,2,1,'#577778');
        this.image('merchant',69,line+36+e*.04,.74+e*.001);
        this.text(235,line+17+e*.03,17,(this.f.shop.older?t.previous:t.market)+'  ·  '+t.limit,gold);
        this.text(235,line+39+e*.05,14,this.stock());
        this.text(235,line+59+e*.07,14,o.carried?t.carried:t.free,mint);
        const counter=top+196+.25*e;
        if(!o.carried){
            const high=72+e*.1;
            this.rect(195,counter+high/2+2,342,7,3,'#93522F');
            this.rect(195,counter+high/2-1,342,4,2,'#DDAD6B');
            o.counter.forEach((id,i)=>this.tile(this.item(id)!,85+110*i,counter,high,true));
        }else{
            this.image('star',195,counter,.63);
        }
        const tabs=top+261+.4*e;
        for(const kind of ['active','passive'] as const){
            const x=kind==='active'?88:193;
            this.button(x,tabs,100,t[kind]+t.shelf,()=>{
                if(kind!==this.tab&&!this.fromCounter)this.selected='';
                this.tab=kind;this.message='';this.paint();
            },kind===this.tab,44);
        }
        this.text(303,tabs,14,o.attempt?t.wait:o.unlocked?t.open:t.locked,o.unlocked?gold:muted);
        const active=this.tab==='active';
        this.f.shop.items.filter(item=>item.kind===this.tab).forEach((item,i)=>{
            const row=Math.floor(i/4);
            const y=active?325+.51*e+row*(80+.22*e):311+.49*e+row*(56+.125*e);
            this.tile(item,69+84*(i%4),top+y,active?74+e*.17:52+e*.11,false);
        });
        const selected=this.item(this.selected),details=top+492+e*.89;
        this.rect(195,details,336,76+e*.12,10,'#092830');
        if(this.message||!selected||o.attempt){
            this.text(195,details-11,15,this.message||(o.attempt?t.waitHint:t.browse),gold);
            this.text(195,details+13,14,this.maintenance?t.maintenance:t.reset,muted);
        }else this.details(selected,details);
        const eligible=selected&&!this.own(selected)&&!o.attempt&&
            (o.unlocked||(this.fromCounter&&o.counter.includes(selected.id)));
        const action=top+559+e;
        const showAd=!!o.attempt||o.unlocked||this.video.enabled('shop');
        if(showAd)this.button(131,action,202,o.attempt?t.wait:o.unlocked?t.unlocked:t.ad,
            o.attempt||o.unlocked?undefined:()=>this.command(o,'beginAd'));
        const full=selected&&this.full(selected);
        this.button(showAd?299:195,action,showAd?124:332,!showAd&&!eligible?t.chooseCounter:full&&eligible?t.replace:t.take,!eligible?undefined:()=>{
            if(full){this.mode='replace';this.focus=-1;this.paint();}
            else this.command(o,'claim',{itemId:this.selected});
        },true);
        this.button(110,action+52,160,t.skip,o.attempt?undefined:()=>{this.mode='skip';this.focus=-1;this.paint();});
        this.button(283,action+52,160,t.later,()=>this.home());
    }
    private details(item:Item,y:number):void{
        const cd=item.cooldown_s?' · '+t.cooldown(item.cooldown_s):'';
        const state=this.own(item)?t.owned:this.maintenance?t.expires:item.implemented?t.usable:t.trial;
        this.text(195,y-21,14,item.name+' · '+t[item.kind]+cd+' · '+state,gold);
        // Creator's loose spread transform treats a string as one element.
        // Prefer a whole clause, then a space, so percentages stay together.
        const str=item.description;
        const limit=this.prefs?.large?19:22;
        const width=(s:string)=>s.replace(/[0-9. ]/g,'').length+s.replace(/[^0-9. ]/g,'').length*.6;
        let rows=[str];
        if(width(str)>limit){
            let best=Infinity;
            for(let i=1;i<str.length;i++){
                if(!'，； '.includes(str[i-1]))continue;
                const a=str.slice(0,i).trim(),b=str.slice(i).trim();
                const longest=Math.max(width(a),width(b));
                const score=longest+(str[i-1]===' '?limit:0);
                if(longest<=limit&&score<best){rows=[a,b];best=score;}
            }
            if(rows.length===1)rows=[str.slice(0,limit),str.slice(limit)];
        }
        rows.forEach((r,i)=>this.text(195,y+(rows.length===1?9:0)+i*19,14,r));
    }
    private ad(o:Offer,id:string):void{
        const mid=this.h/2;
        if(this.video.native){
            this.border(mid,224);
            this.text(195,mid-60,21,t.loading,gold);
            this.text(195,mid+13,15,t.adHint);
            this.cancel=()=>{};
            return;
        }
        const finish=(outcome:string)=>{
            if(!this.root.active||this.f.shop.offer?.attempt?.id!==id)return;
            this.message=outcome==='failed'?t.failed:'';
            this.send('finishAd',{scope:'shop',offerId:o.id,attemptId:id,outcome});
        };
        this.cancel=()=>finish('cancel');
        this.border(mid,404);
        this.text(195,mid-158,23,t.adTitle,gold);
        this.text(195,mid-99,15,t.adHint);
        this.button(195,mid-6,300,t.done,()=>finish('success'),true);
        this.button(195,mid+48,300,t.fail,()=>finish('failed'));
        this.button(195,mid+102,300,t.unknown,()=>finish('unknown'));
        this.button(195,mid+156,300,t.cancel,this.cancel);
    }
    private skip(o:Offer):void{
        const mid=this.h/2;
        this.cancel=()=>this.reset();
        this.border(mid,264);
        this.text(195,mid-86,21,t.skipTitle,gold);
        this.text(195,mid-19,15,t.skipHint);
        this.button(110,mid+73,157,t.back,this.cancel,true);
        this.button(280,mid+73,157,t.confirmSkip,()=>this.command(o,'skip'));
    }
    private swap(o:Offer):void{
        const mid=this.h/2,next=this.item(this.selected)!;
        const old=this.item(this.replace);
        this.cancel=()=>this.reset();
        this.border(mid,496);
        this.text(195,mid-211,21,t.full(t[next.kind]),gold);
        this.text(195,mid-177,14,this.stock());
        this.text(195,mid-141,16,t.chooseOld);
        this.f.shop.inventory[next.kind].forEach((id,i)=>{
            const x=118+154*(i%2),y=mid-86+58*Math.floor(i/2);
            const item=this.item(id)!;
            this.button(x,y,145,item.name,()=>{this.replace=id;this.paint();},id===this.replace,50);
        });
        if(old)this.details(old,mid+55);
        this.text(195,mid+130,17,old?t.to(old.name,next.name):next.name,gold);
        this.button(110,mid+190,157,t.cancel,this.cancel);
        this.button(280,mid+190,157,t.confirmReplace,old?
            ()=>this.command(o,'claim',{itemId:next.id,replaceId:old.id}):undefined,true);
    }
    private receipt():void{
        const s=this.f.shop,mid=this.h/2;
        const item=this.item(s.received);
        this.border(mid,454);this.header(mid-208);
        this.rect(195,mid-116,326,2,1,'#537578');
        this.image(item?'daily_'+item.id:'merchant',195,mid-64,item?1.65:.88);
        this.text(195,mid-2,21,item?t.claimed+' · '+item.name:s.closed==='skipped'?t.skipped:t.expired,gold);
        this.text(195,mid+34,15,this.stock());
        const cleared=item&&!this.own(item);
        const hint=!item?t.reset:cleared?t.cleared:this.maintenance?t.maintenance:item.implemented?t.usable:t.collectHint;
        this.text(195,mid+70,14,hint,mint);
        if(s.pending||(!cleared&&!this.maintenance))this.text(195,mid+104,14,s.pending?t.pending:t.retained,muted);
        this.button(195,mid+171,306,t.later,()=>this.home(),true);
    }
}
