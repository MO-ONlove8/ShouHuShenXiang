import { Color, Graphics, Label, Node } from 'cc';
import { layer, Piece, StageArt } from './StageArt';
import { box, label, panel } from './StageHud';
import { text } from './Copy';
import { battleHeaderOffset } from './BattleHeader';
import { panelText } from './PanelText';
import type { ChoiceVideo } from './ChoiceVideo';

export const gods=['wind','thunder','water','fire','ice'];
export const names=['风神','雷神','水神','火神','冰神'];
const gold='#ffdc86', ink='#15373f', brown='#6d3a16';
const px=(i:number)=>37.5+52.5*(i%7);
const py=(i:number,h:number)=>h-176+54*Math.floor(i/7);
// D345. Selection and display share the body centre. Ignore cosmetic flinch/bob.
export function enemyX(u:any):number{return 28+3.14*u.position.x;}
export function enemyY(u:any,h:number):number{
    const rise=u.type==='tempest'?43:u.boss?57:20;
    return h-300-u.position.y*(h-420)/100-rise;
}
export function enemyRadius(u:any):number{return u.boss?42:24;}
const mint=new Color(118,255,211,195);
export const seatAt=(x:number,y:number,h:number)=>{
    const col=Math.floor((x-11)/52.5),row=Math.floor((y-h+211)/54);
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
function button(g:Graphics,x:number,y:number,w:number,h:number,enabled=true){
    box(g,x,y+4,w,h,12,enabled?'#82481c':ink);
    box(g,x,y,w,h,12,enabled?'#e68b29':'#578083');
    box(g,x+1,y+1,w-2,h-7,11,enabled?'#ffc550':'#85abaa');
    box(g,x+2,y+2,w-4,h/2-2,10,enabled?'#ffdc7e':'#a2c7bc');
}

export class PlayHud {
    readonly discharge:Node;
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
    private slots:{base:Piece;unit:Piece;tier:Label;star:Piece}[]=[];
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
    private born=new Map<string,number>();
    constructor(private root:Node,private art:StageArt,private catalogue:readonly {id:string;unit_type:string}[],
        private video:ChoiceVideo){
        const word=(x:number,y:number,size:number,title='')=>label(root,'HUD',x,y,size,title);
        const image=(name:string)=>new Piece(root,art,name);
        this.base=layer(root,'Lower');
        this.bg=panel(this.base,'Board');
        new Piece(this.base,art,'Fort').put('rampart',0,195,179,.99,.84);
        this.discharge=layer(this.base,'Discharge');
        this.mud=panel(root,'GroundSlow');
        new Piece(this.base,art,'Soul').put('item_007',0,26,113);
        new Piece(this.base,art,'Shield').put('shield',0,29,158,.82,.82);
        this.bars=panel(this.base,'Status');
        this.summon=new Piece(this.base,art,'Add');
        new Piece(this.base,art,'Cards').put('idol',0,195,354,1.19,1.19);
        this.coin=word(68,0,16);
        this.wall=word(257,0,14);
        this.shield=label(root,'WallShield',0,0,13,'','#9af5ff');
        this.counter=word(224,0,15);
        this.price=label(root,'Price',356,0,18,'',brown,'#ffe4a3');
        this.title=word(195,0,18,text.title);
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
            const stars=seats.map(()=>image('Tier'));
            seats.forEach((base,col)=>this.slots.push({
                base,unit:units[col],star:stars[col],tier:word(px(row*7+col)+6,0,12)
            }));
        }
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
        this.shield.node.setPosition(56,400-h-137);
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
        box(g,0,192,390,218,0,'#284853');box(g,4,195,382,158,0,'#385b61');
        box(g,0,307,390,98,0,'#88bbae');box(g,0,309,390,96,0,'#10323f');
        box(g,13,101,89,24,12,ink);box(g,21,150,211,16,8,ink);
        const pauseY=32+this.topInset-h+400;
        for(const x of [22,31]){box(g,x-1,pauseY,8,21,3,ink);box(g,x,pauseY+1,6,19,2,'#fff8d8');}
        for(const [l,x,y] of [[this.coin,65,113],[this.wall,259,158],[this.counter,224,321],[this.hint,195,88]] as const)l.node.setPosition(x,400-h-y);
        this.slots.forEach((s,i)=>s.tier.node.setPosition(px(i)+6,-py(i,h)-10));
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
            p.put('portrait_'+gods[i],0,360,y-3,.65,.65);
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
            const iy=nearTop?Math.max(95+this.topInset,y-12):hero&&y>=this.h-157&&y<this.h-103?this.h-222:y-56;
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
        if(unit)this.ghost.put(unit.god,0,x,y-6,1,1,0,.82);
        else this.ghost.hide();
    }
    cast(id:string,time:number):void{this.born.set(id,time);}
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
    show(f:any,sel:any,cap:number,tier:number,firstStage=f.stage===1):void {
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
        const sig=[f.wall.hp,f.xp,f.pendingChoices,f.coins,buttonText,r.capacity,sel?.id,...f.progression.acquired,...active.map((a:any)=>a.id),...r.units.map((u:any)=>u.id)].join('/');
        if(this.signature!==sig){
            this.signature=sig;
            const g=this.bars;g.clear();
            box(g,39,153,190*Math.max(.001,f.wall.hp/f.wall.maxHp),10,5,f.wall.hp>f.wall.maxHp*.3?'#8fdf51':'#ff754b');
            button(g,295,117,86,45,expand||(!full&&f.coins>=r.nextCost));
            this.price.string=buttonText;this.price.node.setPosition(full?338:355,400-h-138);
            if(full)this.summon.hide();else this.summon.put('summon',0,319,138,.87,.87);
            if(f.pendingChoices)disc(g,224,321,11,'#c87623');
            box(g,149,392,92,4,2,'#42636b');
            const xp=(f.xp-f.xpPrevious)/Math.max(1,f.xpTarget-f.xpPrevious);
            if(xp>0)box(g,149,392,92*Math.min(1,xp),4,2,gold);
            this.owned(f.progression.acquired);
            for(let i=0;i<14;i++){
                const x=px(i),y=py(i,h),s=this.slots[i],u=r.units.find((v:any)=>v.slot===i);
                disc(g,x,400-h+y,21,i>=r.capacity?'#21424c':'#2c535e');
                const match=matches(sel,u,tier);
                rim(g,x,400-h+y,21,sel&&sel.id===u?.id?gold:match?'#70ffbd':i<r.capacity?'#afbea0':'#38565e');
                if(match)rim(g,x,400-h+y,24,'#ffe492');
                if(u){
                    s.base.put('seat',0,x,y+2);s.star.put('star',0,x-7,y+10,.21,.21);
                    s.tier.string=String(u.tier);
                }else{
                    s.star.hide();s.unit.hide();s.tier.string='';
                    if(i>=r.capacity)s.base.put('padlock',0,x,y);else s.base.hide();
                }
            }
            if(sel)rim(g,px(sel.slot),400-h+py(sel.slot,h)-5,23,gold);
            for(let i=0;i<2;i++){
                const item=active[i],x=i?312:78;
                this.counters[i].node.setPosition(x,400-h-383);
                if(!item){this.relics[i].hide();this.counters[i].string='';continue;}
                disc(g,x,348,26,'#1c7778');rim(g,x,348,26,'#8cdbb6');
                this.relics[i].put('daily_'+item.id,0,x,h-52,.88,.88);
            }
        }
        active.forEach((item:any,i:number)=>{
            this.counters[i].string=!item.implemented?'仅收藏':item.activeRemaining>0?'生效 '+Math.ceil(item.activeRemaining)+'s':item.remaining>0?Math.ceil(item.remaining)+'s':'';
        });
        for(const u of r.units){
            const age=now-(this.born.get(u.id)??-1),scale=u.slot<7?.84:.76;
            this.slots[u.slot].unit.put(u.god,age<.43?1+age*39:0,px(u.slot),py(u.slot,h)-2,scale,scale);
        }
    }
}
