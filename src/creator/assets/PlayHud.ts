import { Color, Graphics, Label, Node } from 'cc';
import { layer, Piece, StageArt } from './StageArt';
import { box, label, panel, plate } from './StageHud';
import { text } from './Copy';
import { battleHeaderOffset, seatX as px, seatY as py, boardBottom, rankPitch, summonOffset, handX, handY } from './BattleHeader';
import { panelText } from './PanelText';
import type { ChoiceVideo } from './ChoiceVideo';

export const gods=['wind','thunder','water','fire','ice'];
export const names=['风神','雷神','水神','火神','冰神'];
const gold='#ffdc86', ink='#101933', brown='#592810';
// Pocket reel actors.js, expressed in battle seconds. The view can anticipate
// a cooldown, but only a real ability-start event can play the release.
const windup=.34,coreWindup=.56,followThrough=.23;
function smooth(t:number):number{
    t=Math.max(0,Math.min(1,t));
    return t*t*(3-2*t);
}
const miniKeys:Record<string,string>={},glowKeys:Record<string,string>={};
for(const god of gods){miniKeys[god]='mini_'+god;glowKeys[god]='reel_hand_'+god;}
// D345. Selection and display share the body centre. Ignore cosmetic flinch/bob.
export function enemyX(u:any):number{return 28+3.14*u.position.x;}
export function enemyY(u:any,h:number):number{
    const rise=u.type==='tempest'?43:u.boss?57:20;
    return h-300-u.position.y*(h-420)/100-rise;
}
export function enemyRadius(u:any):number{return u.boss?42:24;}
const mint=new Color(118,255,211,195);
export const seatAt=(x:number,y:number,h:number)=>{
    const col=Math.floor((x-11)/52.5),row=Math.floor((y-h+boardBottom)/rankPitch)+2;
    return col<0||col>6||row<0||row>1?-1:row*7+col;
};
export function matches(a:any,b:any,max:number):boolean {
    return a&&b&&a.id!==b.id&&a.god===b.god&&a.tier===b.tier&&a.tier<max;
}
function disc(g:Graphics,x:number,y:number,r:number,c:string){
    g.fillColor=new Color().fromHEX(c);g.circle(x,-y,r);g.fill();
}
function rim(g:Graphics,x:number,y:number,r:number,c:string){
    g.strokeColor=new Color().fromHEX(c);g.lineWidth=2;g.circle(x,-y,r);g.stroke();
}

export class PlayHud {
    readonly discharge:Node;
    readonly blessings:Node;
    private base:Node;
    private bars:Graphics;
    private mud:Graphics;
    private mudStamp=-1;
    private shield:Label;
    private bg:Graphics;
    private wall:Label;
    private clock:Label;
    private stats:Piece;
    private title:Label;
    private topInset=0;
    private large=false;
    get headerOffset():number{return this.topInset;}
    get encounterY():number{return this.side-48;}
    showHeading(visible:boolean):void{
        if(this.title.node.active===visible)return;
        this.wave.node.active=this.title.node.active=visible;
    }
    private wave:Label;
    private price:Label;
    private coin:Label;
    private count:Label;
    private counter:Label;
    private hint:Label;
    private loss:Label;
    private lossTime=-1;
    private expiry=0;
    // First-wave coaching is ephemeral and never writes to the player's save.
    private mergeUntil=0; // 0 = not shown, -1 = dismissed for the rest of this run
    private mergeAvailable=false;
    private checkedSummons=-1;
    private checkedCount=-1;
    private badge:Label[]=[];
    private badges:Graphics;
    private sideControls:Node;
    private relics:Piece[]=[];
    private counters:Label[]=[];
    private slots:{base:Piece;unit:Piece;tier:Label;star:Piece;hand:Piece}[]=[];
    private shownTiers=new Uint8Array(14);
    private portrait:Piece[]=[];
    private summon:Piece;
    private ghost:Piece;
    private heldItem:Piece;
    private candidates:Graphics;
    private hover:Node;
    private marker:Node;
    private enemies:any[]=[];
    private preview?:string;
    private previewDirty=false;
    private h=844;
    private side=210;
    private visible:number[]=[];
    private rings:Graphics;
    private dragId?:string;
    private roster:any[]=[];
    private maxTier=0;
    private signature='';
    private born=new Map<string,{at:number;core:boolean;arc:boolean}>();
    private handClock=0;
    private canCharge=false;
    private quietHands=false;
    constructor(private root:Node,private art:StageArt,private catalogue:readonly {id:string;unit_type:string}[],
        private video:ChoiceVideo){
        const word=(x:number,y:number,size:number,title='')=>label(root,'HUD',x,y,size,title);
        const image=(name:string)=>new Piece(root,art,name);
        this.base=layer(root,'Lower');
        this.bg=panel(this.base,'Board');
        new Piece(this.base,art,'Fort').put('rampart',0,195,204,.99,.58);
        this.discharge=layer(this.base,'Discharge');
        this.mud=panel(root,'GroundSlow');
        new Piece(this.base,art,'Soul').put('item_007',0,27,141,.75,.75);
        new Piece(this.base,art,'Shield').put('shield',0,26,165,.72,.72);
        this.bars=panel(this.base,'Status');
        this.summon=new Piece(this.base,art,'Add');
        new Piece(this.base,art,'Cards').put('idol',0,195,354,1.19,1.19);
        this.coin=word(63,0,15);
        this.count=label(root,'Formation',242,0,13,'',gold);
        this.wall=word(257,0,14);
        this.shield=label(root,'WallShield',0,0,13,'','#9af5ff');
        this.counter=word(224,0,15);
        this.price=label(root,'Price',356,0,16,'',brown,'#ffe4a3');
        this.title=label(root,'Chapter',195,0,18,text.title,gold,ink);
        this.wave=word(195,0,14);
        this.clock=word(29,68,12);
        this.sideControls=layer(root,'SideControls');
        this.stats=new Piece(this.sideControls,art,'Stats');
        this.rings=panel(this.sideControls,'OwnedCardRings');
        for(const god of gods)this.portrait.push(new Piece(this.sideControls,art,god));
        this.badges=panel(this.sideControls,'Rank');
        for(let i=0;i<gods.length;i++)this.badge.push(label(this.sideControls,'HUD',372,0,13));
        // Siblings sharing play_ui batch together. Keep the original row and actor order.
        for(let row=0;row<2;row++){
            const seats=Array.from({length:7},()=>image('Seat'));
            const units=seats.map(()=>image('God'));
            const hands=seats.map(()=>image('HandCharge'));
            const stars=seats.map(()=>image('Tier'));
            seats.forEach((base,col)=>this.slots.push({
                base,unit:units[col],hand:hands[col],star:stars[col],tier:word(px(row*7+col)+6,0,12)
            }));
        }
        this.blessings=layer(root,'Boon');
        for(const x of [78,312]){
            this.relics.push(image('Daily'));this.counters.push(word(x,0,13));
        }
        this.ghost=image('Drag');
        this.candidates=panel(root,'Eligible');
        const hover=panel(root,'Aim');
        this.hover=hover.node;
        rim(hover,0,0,22,ink);rim(hover,0,0,24,gold);
        for(const d of [-1,1]){
            disc(hover,d*24,0,3,ink);disc(hover,d*24,0,2,gold);
            disc(hover,0,d*24,3,ink);disc(hover,0,d*24,2,gold);
        }
        this.hover.active=false;
        const mark=panel(root,'Focus');
        this.marker=mark.node;
        mark.fillColor=new Color().fromHEX(ink);
        mark.moveTo(-6,-7);mark.lineTo(0,-17);mark.lineTo(6,-7);mark.close();mark.fill();
        disc(mark,0,0,11,ink);rim(mark,0,0,10,gold);
        new Piece(this.marker,art,'Flag').put('daily_A03',0,0,0,.47,.47);
        this.marker.active=false;
        this.heldItem=image('HeldDaily');
        this.hint=label(root,'Note',195,0,14,'',gold);
        this.loss=label(root,'WallLoss',256,0,16,'','#ffab89','#651d21');
    }
    setLarge(large:boolean):void{
        if(this.large===large)return;
        this.large=large;
        // StageHud creates half-scale labels. Keep their outline and logical size on resize.
        for(const [l,size] of [[this.title,18],[this.wave,14],[this.clock,12]] as const){
            const font=large?size*1.25:size;
            l.fontSize=font*2;
            l.lineHeight=Math.round(font*2.5);
        }
        this.positionHeading();
    }
    private positionHeading():void{
        // Leave the right capsule clear even for three-digit chapters on compact screens.
        const x=this.large?(this.h<=700?168:180):195;
        this.title.node.setPosition(x,-this.topInset-(this.large?29:35));
        this.wave.node.setPosition(195,-this.topInset-(this.large?59:58));
        this.clock.node.setPosition(29,-68-this.topInset);
    }
    layout(h:number):void {
        this.h=h;this.signature='';
        this.shield.node.setPosition(144,400-h-141);
        this.mud.clear();this.mudStamp=-1;
        this.topInset=battleHeaderOffset(h);
        this.positionHeading();
        this.stats.put('stats',0,29,133+this.topInset,.9,.9);
        this.base.setPosition(0,400-h);
        // D355. Draw under the status controls while retaining battlefield coordinates.
        this.discharge.setPosition(0,h-400);
        // Reserve a 48-unit row for the guide below the platform capsule,
        // retaining room for all five owners above the summon button.
        this.side=Math.max(Math.min(219,h-534),Math.min(h-510,126+this.topInset));
        const g=this.bg;g.clear();
        box(g,0,208,390,204,0,ink);
        box(g,4,212,382,104,7,'#94784c');box(g,5,213,380,102,7,'#13233c');
        box(g,0,316,390,90,0,'#0b1129');box(g,0,317,390,19,0,'#142444');
        box(g,13,130,78,22,11,'#d9ad66');box(g,14,131,76,20,10,ink);
        box(g,207,130,69,22,11,'#d9ad66');box(g,208,131,67,20,10,ink);
        disc(g,220,138,3,gold);box(g,215,142,10,5,2,gold);
        box(g,21,157,201,16,8,ink);
        for(const x of [78,312]){
            box(g,x-68,347,136,1,0,'#9b7749');
            disc(g,x,348,26,ink);rim(g,x,348,24,'#d6ad6a');
            disc(g,x,348,20,'#233957');rim(g,x,348,18,'#51728b');
            for(const d of [-1,1]){
                disc(g,x+d*26,348,2.3,gold);disc(g,x,348+d*25,2.3,gold);
            }
            // A quiet diamond denotes an empty active slot. Owned items cover it.
            g.fillColor=new Color().fromHEX('#7992aa');
            g.moveTo(x,-338);g.lineTo(x+6,-348);g.lineTo(x,-358);g.lineTo(x-6,-348);g.close();g.fill();
            disc(g,x,348,3,'#233957');
        }
        const pauseY=32+this.topInset-h+400;
        disc(g,29,pauseY+10,19,ink);rim(g,29,pauseY+10,18,gold);
        for(const x of [22,31]){box(g,x-1,pauseY,8,21,3,ink);box(g,x,pauseY+1,6,19,2,'#fff8d8');}
        for(const [l,x,y] of [[this.coin,62,141],[this.count,248,141],[this.wall,251,165],[this.counter,222,329],[this.hint,195,108]] as const)l.node.setPosition(x,400-h-y);
        this.slots.forEach((s,i)=>s.tier.node.setPosition(px(i)+17,-py(i,h)-13));
    }
    // D351. Count awarded cards, including individual core levels. Team cards
    // have a separate entry, never distributed across the five portraits.
    private owned(ids:readonly string[]):void {
        this.visible.length=0;
        this.rings.clear();
        this.badges.clear();
        this.portrait.forEach((p,i)=>{
            const count=this.catalogue.filter(c=>c.unit_type===gods[i]&&ids.includes(c.id)).length;
            const b=this.badges,n=this.badge[i];
            n.node.active=count>0;
            if(!count){p.hide();return;}
            const y=this.side+this.visible.length*48;
            this.visible.push(i);
            disc(this.rings,360,y,19,ink);rim(this.rings,360,y,19,'#d7ba79');
            p.put('mini_'+gods[i],0,360,y-1,.77,.77);
            disc(b,373,y+14,10,ink);rim(b,373,y+14,10,'#e6c98e');
            n.node.setPosition(373,-y-14);n.string=String(count);
        });
    }
    portraitY(god:string):number|undefined{
        const row=this.visible.indexOf(gods.indexOf(god));
        return row<0?undefined:this.side+48*row;
    }
    sideAt(y:number):number{return this.visible[Math.floor((y-this.side+24)/48)]??-1;}
    toast(msg:string,now:number,duration=2):void {
        if(this.mergeUntil>0)this.mergeUntil=-1;
        this.hint.string=msg;this.expiry=now+duration;
    }
    wallLoss(delta:number,t:number):void{this.loss.string='−'+Math.round(delta);this.lossTime=t;}
    reset():void{
        this.mergeUntil=0;this.mergeAvailable=false;this.checkedSummons=this.checkedCount=-1;
        this.handClock=0;this.canCharge=false;
        for(const slot of this.slots)slot.hand.hide();
        this.lossTime=-1;this.expiry=0;this.signature='';this.born.clear();this.drag(0,0);this.aim();this.focus();this.owned([]);
    }
    /** Example: aim('A03',x,y,id) during drag, aim('A03') for tap selection, aim() on cancel. */
    aim(itemId?:string,x?:number,y?:number,targetId?:string):void{
        if(itemId!=='A01'&&itemId!=='A03'&&itemId!=='A04'&&itemId!=='A05'){
            if(this.preview){
                this.preview=undefined;
                this.sideControls.active=true;
                this.candidates.clear();
                this.hover.active=false;
                this.heldItem.hide();
            }
            return;
        }
        const hero=itemId!=='A03',g=this.candidates;
        const redraw=this.previewDirty||this.preview!==itemId;
        if(this.preview!==itemId)this.sideControls.active=hero;
        this.preview=itemId;
        this.previewDirty=false;
        if(redraw){g.clear();g.strokeColor=mint;g.lineWidth=2;}
        const units=hero?this.roster:this.enemies;
        let available=false,selected=false;
        for(const u of units){
            if(hero?(itemId==='A01'&&u.tier>=this.maxTier)||(itemId==='A05'&&!u.canHasten):!u.attackable||u.downed||u.hp<=0)continue;
            const cx=hero?px(u.slot):enemyX(u);
            const cy=hero?py(u.slot,this.h)-2:enemyY(u,this.h);
            const radius=hero?24:enemyRadius(u);
            if(redraw){
                if(hero)g.circle(cx,-cy,radius-1);
                else g.ellipse(cx,-cy-radius*.78,radius*.69,radius*.22);
                available=true;
            }
            if((hero?u.id:u.originalId)===targetId){
                selected=true;
                // Keep the wave title clear as a tall boss enters. Mark its feet first.
                const top=cy-radius<76+this.topInset;
                this.hover.setPosition(cx,top?-cy-radius*.78:-cy);
                this.hover.setScale(radius/24,top?radius/96:radius/24,1);
            }
        }
        if(available)g.stroke();
        this.hover.active=selected;
        if(x===undefined||y===undefined)this.heldItem.hide();
        else {
            // The screen edge moves the preview inward. Selection stays at the actual touch.
            const nearTop=y<151+this.topInset;
            const ix=nearTop?x+(x>195?-66:66):x;
            // Keep the first row's stars visible when hovering over the second row.
            const backRow=hero&&y>=this.h-boardBottom-rankPitch&&y<this.h-boardBottom;
            const iy=nearTop?Math.max(95+this.topInset,y-12):backRow?this.h-201:y-56;
            this.heldItem.put('daily_'+itemId,0,
                Math.max(20,Math.min(370,ix)),iy,.87,.87,0,.92);
        }
    }
    /** Example: focus(item.targetId). Never transfer a mark when the enemy disappears. */
    focus(enemyId?:string):void{
        if(enemyId!=null){
            for(const u of this.enemies){
                if(u.originalId!==enemyId||!u.attackable||u.downed||u.hp<=0)continue;
                this.marker.active=true;
                // Keep the flag to the side of the boss's health bar and clear of the wave title.
                const x=enemyX(u),y=enemyY(u,this.h);
                const side=u.boss?1:Math.min(1,Math.max(0,(136+this.topInset-y)/38));
                this.marker.setPosition(x+side*(x>195?-1:1)*(enemyRadius(u)+6),-Math.max(82+this.topInset,y-34+side*25));
                return;
            }
        }
        this.marker.active=false;
    }
    drag(x:number,y:number,unit?:any):void {
        // D353. Only the hero sprite is dimmed. Badges, seats and the held
        // copy stay legible. Update once per gesture, not on each pointer move.
        if(this.dragId!==unit?.id){
            this.dragId=unit?.id;
            for(const u of this.roster){
                this.slots[u.slot].unit.dim(!!unit&&u.id!==unit.id&&!matches(unit,u,this.maxTier));
            }
        }
        if(unit)this.ghost.put('mini_'+unit.god,1,x,y-6,1.12,1.12,0,.86);
        else this.ghost.hide();
    }
    /** Example: cast(e.sourceId,e.at,e.role==='core'). Coalesce simultaneous dual shots. */
    cast(id:string,time:number,core=false,arc=false):void{
        const last=this.born.get(id);
        if(!last)this.born.set(id,{at:time,core,arc});
        else if(time>=last.at){
            last.arc=arc&&(last.at!==time||last.arc);
            last.core=core||(last.at===time&&last.core);
            last.at=time;
        }
    }
    /** Interpolate only between live snapshots. Example: animateHands(frame.now+residual). */
    animateHands(now:number):void{
        const quiet=this.quietHands,h=this.h;
        const residual=Math.max(0,now-this.handClock);
        for(const u of this.roster){
            const i=u.slot,s=this.slots[i],key=u.god;
            const last=this.born.get(u.id);
            let d=last?now-last.at:Infinity,big=!!last?.core;
            let arc=!!last?.arc;
            if(d>=followThrough&&this.canCharge){
                const body=u.bodyReadiness?.remaining,innate=u.innateReadiness?.remaining,core=u.coreReadiness?.remaining;
                const next=Math.min(body>0?body:Infinity,innate>0?innate:Infinity);
                big=core>0&&core<=coreWindup&&core<=next;
                arc=!big&&key==='thunder'&&next===body;
                // Never predict a release before the next authoritative tick.
                const wait=(big?core:next)-residual;
                d=wait<=(big?coreWindup:windup)?-Math.max(.001,wait):Infinity;
            }
            const pose=d>=-.125&&d<.235;
            const wave=now*2.55+i*1.802;
            const lift=quiet?0:smooth((d+.37)/.21)*(1-smooth((d+.16)/.135));
            const out=quiet?0:smooth((d+.136)/.114)*(1-smooth((d-.04)/.24));
            const spring=quiet?0:(big?3.5:1.95)*out-1.03*lift-.45*Math.sin(wave);
            const spin=quiet?0:.024*Math.sin(wave*.91)+(key==='water'?-1:1)*(.056*lift-.054*out);
            s.unit.put(miniKeys[key],pose?1:0,px(i),py(i,h)-2-spring,.91,.91,-spin*180/Math.PI);
            if(arc&&!big){
                // One small spark at release, including when both forks fire.
                const alpha=smooth((d+.047)/.047)*(1-smooth(d/.069));
                if(!(alpha>0)||this.dragId||this.preview)s.hand.hide();
                else s.hand.put('reel_leader',0,handX(i,key),handY(i,h,key),1,1,0,quiet?.36*alpha:alpha);
                continue;
            }
            const glow=glowKeys[key],lead=big?coreWindup:windup;
            if(d< -lead||d>=followThrough||this.dragId||this.preview||!this.art.sheets[glow]){
                s.hand.hide();continue;
            }
            const sample=d<0?d*windup/lead:d;
            const frame=Math.round((sample+windup)*13/(windup+followThrough));
            // Compensate for standard alpha on the small sprites (the film uses additive light).
            const scale=quiet?.75:big?1.65:1.34;
            s.hand.put(glow,frame,handX(i,key),handY(i,h,key),scale,scale,0,quiet?.38:1);
        }
    }
    private hasPair(units:any[],tier:number):boolean{
        for(let i=1;i<units.length;i++){
            for(let j=0;j<i;j++)if(matches(units[i],units[j],tier))return true;
        }
        return false;
    }
    private guide(f:any,sel:any,tier:number,firstStage:boolean,tierChanged:boolean):void{
        const r=f.roster,now=f.now;
        const teach=firstStage&&f.phase==='battle'&&f.wave.index===1&&(!this.mergeUntil||now<this.mergeUntil);
        // Summons add a unit, merges remove one, and A01 changes a tier in place.
        if(teach&&(tierChanged||r.summonCount!==this.checkedSummons||r.units.length!==this.checkedCount)){
            this.checkedSummons=r.summonCount;this.checkedCount=r.units.length;
            this.mergeAvailable=this.hasPair(r.units,tier);
        }
        if(now<this.expiry)return;
        let line='';
        if(!r.units.length)line=panelText.summonHint;
        else if(sel)line=panelText.targetHint;
        else if(f.pendingChoices)line=panelText.choiceHint;
        else if(teach&&this.mergeAvailable&&!f.paused&&!this.preview&&!this.dragId){
            if(!this.mergeUntil)this.mergeUntil=now+3;
            line=panelText.mergeHint;
        }
        if(this.mergeUntil>0&&line!==panelText.mergeHint)this.mergeUntil=-1;
        if(this.hint.string!==line)this.hint.string=line;
    }
    show(f:any,sel:any,cap:number,tier:number,firstStage=f.stage===1,quiet=false):void {
        const h=this.h,r=f.roster,now=f.now;
        this.title.string=f.stageName?text.chapter(f.stage??1,f.stageName):text.title;
        this.shield.string=f.wall.shield>0?text.shield(f.wall.shield):'';
        const mud=f.daily?.ground;
        if(this.mudStamp!==(mud?.bornAt??-1)){
            const g=this.mud;
            this.mudStamp=mud?.bornAt??-1;g.clear();
            if(mud){
                const x=28+3.14*mud.center.x,y=300-h+mud.center.y*(h-420)/100;
                const rx=3.14*mud.radius,ry=(h-420)*mud.radius/100;
                g.fillColor=new Color(77,89,44,96);g.ellipse(x,y,rx,ry);g.fill();
                g.strokeColor=new Color(222,222,124,180);g.lineWidth=2;
                g.ellipse(x,y,rx,ry);g.stroke();
            }
        }
        this.roster=r.units;this.maxTier=tier;
        this.enemies=f.enemies;
        this.previewDirty=true;
        this.loss.node.active=now-this.lossTime<.56;
        if(this.loss.node.active)this.loss.node.setPosition(333,311-h+(now-this.lossTime)*23);
        this.wave.string='第 '+f.wave.index+' / '+f.wave.total+' 波';
        this.clock.string=String(Math.floor(now/60)).padStart(2,'0')+':'+String(Math.floor(now%60)).padStart(2,'0');
        this.coin.string=String(f.coins);this.wall.string=String(Math.ceil(f.wall.hp));
        this.count.string=r.units.length+'/'+r.capacity;
        this.counter.string=f.pendingChoices?String(f.pendingChoices):'';
        const full=r.units.length>=r.capacity,expand=full&&!r.expansionUsed&&r.capacity<cap&&this.video.enabled('expand');
        const buttonText=full?(expand?panelText.expandShort:panelText.fullRoster):String(r.nextCost);
        const active=f.daily?.active??[];
        // A01 upgrades a unit without changing its id, slot or the player's coins.
        let tierChanged=false;
        for(const u of r.units){
            if(this.shownTiers[u.slot]!==u.tier){
                this.shownTiers[u.slot]=u.tier;
                tierChanged=true;
                this.signature='';
            }
        }
        this.guide(f,sel,tier,firstStage,tierChanged);
        this.hint.node.active=f.phase!=='choices';
        const sig=[f.wall.hp,f.xp,f.pendingChoices,f.coins,buttonText,r.capacity,sel?.id,...f.progression.acquired,...active.map((a:any)=>a.id),...r.units.map((u:any)=>u.id)].join('/');
        if(this.signature!==sig){
            this.signature=sig;
            const g=this.bars;g.clear();
            const hp=180*Math.max(.001,f.wall.hp/f.wall.maxHp),safe=f.wall.hp>f.wall.maxHp*.3;
            box(g,38,160,hp,10,Math.min(5,hp/2),safe?'#73ce48':'#ff754b');
            box(g,38,161,hp,4,Math.min(2,hp/2),safe?'#c6ff7e':'#ffb886');
            const enabled=expand||(!full&&f.coins>=r.nextCost),sy=400-summonOffset;
            plate(g,298,sy-18,80,36,enabled?'primary':'dim',10);
            if(!enabled&&!full)disc(g,317,sy,13,'#ffdf99');
            this.price.string=buttonText;this.price.node.setPosition(full?338:351,summonOffset-h);
            this.price.color=new Color().fromHEX(enabled?brown:'#fff5d9');
            this.price.outlineColor=new Color().fromHEX(enabled?'#ffeaaf':ink);
            if(full)this.summon.hide();else this.summon.put('summon',0,317,sy,.8,.8);
            if(f.pendingChoices){disc(g,222,329,12,gold);disc(g,222,329,10,'#bd3928');}
            box(g,149,392,92,4,2,'#42636b');
            const xp=(f.xp-f.xpPrevious)/Math.max(1,f.xpTarget-f.xpPrevious);
            if(xp>0)box(g,149,392,92*Math.min(1,xp),4,2,gold);
            this.owned(f.progression.acquired);
            for(let i=0;i<14;i++){
                const x=px(i),y=py(i,h),s=this.slots[i],u=r.units.find((v:any)=>v.slot===i);
                const cy=400-h+y;
                const match=matches(sel,u,tier);
                const picked=sel&&sel.id===u?.id;
                box(g,x-24,cy-21,48,42,6,picked?gold:match?'#70ffbd':u?'#8e815e':'#39516a');
                const lip=match||picked?2.6:1;
                box(g,x-24+lip,cy-21+lip,48-2*lip,42-2*lip,5,picked?'#513823':match?'#13504e':u?'#233653':'#17263d');
                if(u){
                    s.base.put('seat',0,x,y+9,.79,.52);s.star.put('star',0,x+7,y+13,.17,.17);
                    s.tier.string=String(u.tier);
                }else{
                    s.star.hide();s.unit.hide();s.hand.hide();s.tier.string='';
                    if(i>=r.capacity)s.base.put('padlock',0,x,y);else s.base.hide();
                }
            }
            for(let i=0;i<2;i++){
                const item=active[i],x=i?312:78;
                this.counters[i].node.setPosition(x,400-h-383);
                if(!item){this.relics[i].hide();this.counters[i].string='';continue;}
                disc(g,x,348,21,'#154357');
                this.relics[i].put('daily_'+item.id,0,x,h-52,.84,.84);
            }
        }
        active.forEach((item:any,i:number)=>{
            this.counters[i].string=!item.implemented?'仅收藏':item.activeRemaining>0?'生效 '+Math.ceil(item.activeRemaining)+'s':item.remaining>0?Math.ceil(item.remaining)+'s':'';
        });
        this.handClock=now;this.quietHands=quiet;this.canCharge=false;
        for(const foe of this.enemies){
            if(foe.attackable&&foe.hp>0&&!foe.downed){this.canCharge=true;break;}
        }
        this.animateHands(now);
    }
}
