import {Node,Color,Label,Graphics,UITransform} from 'cc';
import {Piece,layer,StageArt} from './StageArt';
import {box,label,panel,plate} from './StageHud';
import {gods,names} from './PlayHud';
import {HomeSkirmish} from './HomeSkirmish';
import {homeWords as t,deityDetails} from './HomeWords';
import {text} from './Copy';
import {stageInfo} from './CombatCore';
import type {LocalGame} from './LocalGame';
import type {ChoiceVideo} from './ChoiceVideo';
const ink='#11172f',gold='#ffe395',white='#fff9e9',mint='#afefe3',brown='#652d11';
const element=['#14755b','#674296','#116898','#a93820','#265092'];
const wash=['#c9efda','#e7d7ff','#c4eafb','#ffd4ad','#d4ddff'];

// Mirrored spear tips frame a short title without another texture or font.
function inlay(g:Graphics,x:number,y:number,half:number,len:number,color=gold):void{
    g.fillColor=new Color().fromHEX(color);
    for(const side of [-1,1]){
        const start=x+side*half,end=start+side*len;
        g.moveTo(start,-y);g.lineTo(start+side*len*.27,-y+2);
        g.lineTo(end,-y);g.lineTo(start+side*len*.27,-y-2);g.close();g.fill();
        const point=end+side*4;
        g.moveTo(point,-y+3.6);g.lineTo(point-2,-y);
        g.lineTo(point,-y-3.6);g.lineTo(point+2,-y);g.close();g.fill();
    }
}
type Action=()=>void;
type Target={x:number;y:number;w:number;h:number;action:Action};
type Modal=''|'energy'|'energyTest'|'records'|'chest'|'help'|'sidebar'|'deity';
type Sidebar=ReturnType<LocalGame['sidebar']>;

/** A presentation-only cold start layer. Entering never invokes the lobby's fight action. */
export class TitleScreen {
    readonly node:Node;
    readonly width=232;
    readonly height=68;
    y=0;
    private art:Piece;
    private sky:Piece;
    private floor:Piece;
    private button:Node;
    private edges:Graphics;
    constructor(parent:Node,private atlas:StageArt){
        this.node=layer(parent,'TitleScreen');
        this.edges=panel(this.node,'Matte');
        this.sky=new Piece(this.node,atlas,'Sky');
        this.floor=new Piece(this.node,atlas,'Floor');
        this.art=new Piece(this.node,atlas,'Cover');
        this.button=layer(this.node,'EnterGame');
        const seal=panel(this.button,'Gold');
        plate(seal,-116,-34,232,68,'primary',17);
        inlay(seal,0,-2,64,28,'#a7581f');
        label(this.button,'Caption',0,-2,26,text.enterGame,brown,'#ffefaa');
    }
    layout(h:number,width:number,height:number,inset:number):void{
        // The parent uses the same centre as the 390-wide lobby. Limit cropping on tablets.
        this.node.setPosition(-195,h/2);
        const {title,titleSky,titleFloor}=this.atlas.sheets;
        const w=Math.max(390,Math.min(418,h*.49)),x=195-w/2,sx=w/title.w;
        // Stretch only the sky above the crest and the path below the hero's boots.
        const top=(h-height)/2;
        const crest=Math.max(h*.036,inset-6,(h*.84-title.h*sx)*.59);
        const foot=Math.min(h*.84,crest+title.h*sx);
        this.edges.clear();
        box(this.edges,195-width/2,(h-height)/2,width,height,0,'#0e142e');
        this.sky.put('titleSky',0,x,top,sx,(crest-top+1)/titleSky.h);
        this.art.put('title',0,x,crest,sx,(foot-crest)/title.h);
        this.floor.put('titleFloor',0,x,foot-1,sx,(height+top-foot+1)/titleFloor.h);
        this.y=Math.round(h*.86);
        this.button.setPosition(195,-this.y);
    }
    hit(x:number,y:number):boolean{
        return Math.abs(x-195)<=this.width/2&&Math.abs(y-this.y)<=this.height/2;
    }
    press(value:boolean):void{
        const k=value ? .96 : 1;
        this.button.setScale(k,k,1);
    }
    close():void{
        this.node.active=false;
        this.node.destroy();
        this.atlas.releaseTitle();
    }
}

// D334/337. Gameplay state belongs to LocalGame; this page owns only navigation and focus.
export class Landing {
    private page?:Node;
    private g!:Graphics;
    private ring!:Graphics;
    private controls:Target[]=[];
    private focus=-1;
    private training=false;
    private modal:Modal='';
    private deityIndex=0;
    private portraitButton?:Target;
    private historyPage=0;
    private recordButton?:Target;
    private sidebarButton?:Target;
    private sidebar:Sidebar=null;
    private nextSidebarCheck=0;
    private sidebarRequest=0;
    private jumping=false;
    private jumpFailed=false;
    private large=false;
    private energyRequested=false;
    private h=844;
    private resourceY=44;
    private time=0;
    private demo?:HomeSkirmish;
    private demoTime=0;
    private quiet=false;
    private countdown?:Label;
    private notice?:Label;
    private startButton?:Target;
    private message='';
    private until=0;
    private frame:any;
    constructor(private parent:Node,private art:StageArt,private game:LocalGame,
        private send:(op:string,payload?:any)=>any,private video:ChoiceVideo){}
    hide():void{
        this.clear();this.demoTime=0;this.training=false;this.modal='';this.message='';this.focus=-1;
    }
    private clear():void{
        if(this.page){this.page.active=false;this.page.destroy();this.page=undefined;}
        this.controls=[];this.startButton=undefined;this.recordButton=undefined;this.sidebarButton=undefined;
        this.portraitButton=undefined;
        this.notice=undefined;this.demo=undefined;this.countdown=undefined;
    }
    show(frame:any,h:number,quiet:boolean,headerOffset=0,large=false):void{
        this.quiet=quiet;this.large=large;
        // Share the in-stage safe top with PlayHud. Leave space for the whole 48-unit tap area.
        this.resourceY=Math.max(44,headerOffset+28);
        if(this.message===t.pending&&!this.game.waiting)this.message='';
        this.frame=frame;this.h=h;this.render();
    }
    animate(dt:number,quiet:boolean):void{
        this.time+=dt;
        // checkScene and onShow can arrive after the first lobby frame.
        if(!this.game.profile.maintenance&&!this.training&&(!this.modal||this.modal==='sidebar')&&this.time>=this.nextSidebarCheck){
            this.nextSidebarCheck=this.time+.1;
            const current=this.game.sidebar();
            if(this.sidebar?.state!==current?.state||this.sidebar?.amount!==current?.amount)this.render();
        }
        if(this.message&&this.time>=this.until){
            this.message='';
            if(this.notice&&!this.modal)this.notice.string=this.homeMessage();else this.render();
        }
        if(this.demo&&!this.modal&&(!quiet||this.quiet!==quiet)){
            this.quiet=quiet;
            if(!quiet)this.demoTime+=Math.max(0,Math.min(dt,.1));
            this.demo.draw(this.demoTime,quiet);
        }
        if(this.countdown)this.countdown.string=this.nextPoint();
    }
    private nextPoint():string{
        const d=this.game.profile.remaining(this.game.now());
        return d?t.nextPoint(Math.floor(d/60)+':'+String(d%60).padStart(2,'0')):'';
    }
    /** Hit-test the visible start action only, e.g. on touch down and release. */
    onStartButton(x:number,y:number):boolean{
        const b=this.startButton;
        return !!b&&!this.modal&&!this.training&&Math.abs(b.x-x)<=b.w/2&&Math.abs(b.y-y)<=b.h/2;
    }
    /** Capture the displayed action on touch down. A new offer cannot reuse that gesture. */
    sidebarHit(x:number,y:number):Target|undefined{
        if(this.modal==='sidebar')return this.controls.find(c=>Math.abs(c.x-x)<=c.w/2&&Math.abs(c.y-y)<=c.h/2);
        const b=this.sidebarButton;
        if(!this.modal&&b&&Math.abs(b.x-x)<=b.w/2&&Math.abs(b.y-y)<=b.h/2)return b;
    }
    /** A normal foreground return ends a jump but never confirms a reward. */
    returned():void{
        this.sidebarRequest++;
        this.jumping=false;
    }
    tap(x:number,y:number):void{
        const target=this.controls.find(c=>Math.abs(c.x-x)<=c.w/2&&Math.abs(c.y-y)<=c.h/2);
        if(target){this.focus=-1;this.highlight();target.action();}
    }
    back():void{if(this.modal==='energyTest')this.open('energy');else if(this.modal)this.open('');else this.tab(false);}
    activate():void{this.controls[this.focus<0?0:this.focus]?.action();}
    moveFocus(d:number):void{
        const n=this.controls.length;if(!n)return;
        this.focus=this.focus<0?(d<0?n-1:0):(this.focus+n+d)%n;
        this.highlight();
    }
    private highlight():void{
        this.ring.clear();
        const t=this.controls[this.focus];if(!t)return;
        this.ring.strokeColor=new Color(42,177,252);this.ring.lineWidth=3;
        this.ring.roundRect(t.x-t.w/2,-t.y-t.h/2,t.w,t.h,9);this.ring.stroke();
    }
    private open(m:Modal):void{
        const restore=this.modal==='records'&&!m;
        const restoreSidebar=this.modal==='sidebar'&&!m;
        const restorePortrait=this.modal==='deity'&&!m;
        if(m==='sidebar'||restoreSidebar){this.returned();this.jumpFailed=false;}
        if(m==='records')this.historyPage=0;
        this.modal=m;this.focus=-1;this.message='';
        this.energyRequested=m==='energy'&&!!this.video.pending('energy');
        this.render();
        if(restore&&this.recordButton){this.focus=this.controls.indexOf(this.recordButton);this.highlight();}
        if(restoreSidebar&&this.sidebarButton){this.focus=this.controls.indexOf(this.sidebarButton);this.highlight();}
        if(restorePortrait&&this.portraitButton){this.focus=this.controls.indexOf(this.portraitButton);this.highlight();}
    }
    private tab(training:boolean):void{this.training=training;this.open('');}
    accountSwitched():void{
        this.message='已切换账号，已载入当前账号进度';
        this.until=this.time+4;
    }
    loading(state:'pending'|'failed'|'clear'):void{
        this.message=state==='pending'?t.preparing:state==='failed'?t.retryArena:'';
        this.until=state==='pending'?Infinity:this.time+4;
        if(this.notice)this.notice.string=this.homeMessage();
    }
    private homeMessage():string{
        const p=this.game.profile;
        return this.game.warning||(this.game.waiting?t.pending:'')||this.message||(p.pendingCount?t.unopened(p.pendingCount):
            (this.game.online?t.online:t.offline)+' · '+t.prefNext(names[gods.indexOf(p.preference)]));
    }
    private notify(s:string):void{this.message=s;this.until=this.time+2;this.render();}
    private target(x:number,y:number,w:number,h:number,action:Action):void{this.controls.push({x,y,w,h,action});}
    private image(key:string,x:number,y:number,scale=1,sy=scale):Piece{
        const p=new Piece(this.page!,this.art,key);p.put(key,0,x,y,scale,sy);return p;
    }
    private text(x:number,y:number,size:number,s:string,fill=white,line=ink):Label{
        const l=label(this.page!,'Caption',x,y,size,s,fill,line);
        if(fill===line)l.enableOutline=false;
        return l;
    }
    private btn(x:number,y:number,w:number,s:string,run:Action,primary=true,selected=false):void{
        const sidebar=this.modal==='sidebar';
        plate(this.g,x-w/2,y-21,w,43,primary?'primary':selected?'selected':'soft',10);
        const size=this.large?(sidebar?19:w<80?16:17):15;
        this.text(x,y-1,size,s,primary||selected?brown:white,primary||selected?'#ffeca6':ink);
        this.target(x,y,w,sidebar?56:45,run);
    }
    private closeSeal(x:number,y:number):void{
        plate(this.g,x-16,y-16,32,32,'soft',15);
        this.text(x,y-1,23,'×',gold);
    }
    private countCapsule(x:number,y:number,w:number):void{
        box(this.g,x,y-17,w,34,17,'#080c1fdb');
        box(this.g,x,y-18,w,33,16,'#d3ab69');
        box(this.g,x+1.3,y-16.7,w-2.6,30.4,15,'#121e38');
        box(this.g,x+4,y-15,w-8,12,6,'#2a3e5b');
    }
    private home(info:ReturnType<typeof stageInfo>):void{
        const h=this.h,p=this.game.profile,r=this.game.engine.data.profileRules;
        const y=h-154,team=y-107;
        const chapter=Math.max(h*.135,this.resourceY+50);
        // Keep the distant shrine visible between the navigation and the five defenders.
        box(this.g,0,h-222,390,142,0,'#09132c48');
        box(this.g,0,h-191,390,111,0,'#080f256d');
        plate(this.g,122,chapter-19,146,38,'soft',13);
        this.text(175,chapter-1,info.stage>99999?14:this.large?21:18,t.stage(info.stage));
        this.image('record',240,chapter,.76).node.name=t.records;
        if(p.pendingCount)this.text(253,chapter-11,14,'●','#ff683c','#fff1ad');
        const by=chapter+48;
        box(this.g,86,by-21,218,42,19,'#111733b8');
        inlay(this.g,195,by,63,32);
        this.text(195,by+1,25,info.name,'#57301c');
        this.text(195,by-1,25,info.name,'#fff1bc');
        const finalBoss=info.bosses[info.bosses.length-1];
        this.demo=new HomeSkirmish(this.page!,this.art,h,!!this.frame.shop.pending,finalBoss,chapter-h*.135);
        this.demo.draw(this.demoTime,this.quiet||!!this.modal);
        if(this.game.viewOnly){
            plate(this.g,81,y-22,218,44,'dim');
            this.text(190,y-2,19,'当前只读',mint);
        }else{
            plate(this.g,82,y-30,216,60,'primary',16);
            this.text(153,y-2,this.large?28:25,p.cleared?t.replay:t.fight,brown,'#ffefad');
            box(this.g,204,y-18,72,33,16,'#b36224');
            box(this.g,205,y-17,70,31,15,'#502e27');
            this.image('item_012',220,y-3,.72);
            this.text(253,y-2,this.large?22:20,String(r.entry_cost));
            this.target(190,y,217,60,()=>p.energy<r.entry_cost?this.open('energy'):this.send('start'));
            this.startButton=this.controls[this.controls.length-1];
        }
        if(this.sidebar){
            this.image('item_012',41,y-10,.85);
            box(this.g,7,y+8,68,26,11,'#111a33cf');
            this.text(41,y+21,this.large?18:14,t.sidebar);
            if(this.sidebar.state==='ready')this.text(64,y-22,this.large?18:14,'+'+this.sidebar.amount,gold);
            this.target(41,y,70,66,()=>this.open('sidebar'));
            this.sidebarButton=this.controls[this.controls.length-1];
        }
        box(this.g,308,y+9,68,24,10,'#111a33c9');
        this.image(p.cleared&&!p.chest?'opened':'item_004',342,y-11,.86);
        if(!p.cleared)this.image('padlock',360,y-2,1.28);
        const chestLabel=p.chest?(this.game.viewOnly?'未领取':t.claim):p.cleared?t.claimed:t.ready;
        this.text(342,y+21,14,chestLabel,p.chest?gold:white);
        this.target(195,chapter,138,44,()=>this.open('records'));
        this.recordButton=this.controls[this.controls.length-1];
        for(const step of [-1,1]){
            const x=195+step*111,stage=info.stage+step,enabled=!this.game.viewOnly&&stage>=1&&stage<=p.passed+1;
            plate(this.g,x-19,chapter-19,38,38,enabled?'soft':'dim',16);
            this.text(x,chapter-3,29,step<0?t.prev:t.nextStage,enabled?gold:'#9dacc2');
            if(enabled&&!this.game.waiting)this.target(x,chapter,48,46,()=>this.send('selectStage',{stage}));
        }
        this.target(342,y,85,73,()=>this.open('chest'));
        const pending=this.frame.shop.pending;
        if(pending&&!this.game.viewOnly){
            this.g=panel(this.page!,'Pending');
            const cy=team-76;
            this.btn(195,cy,204,t.later,()=>this.send('openShop'));
        }
        this.notice=this.text(195,h-103,this.large?15:14,this.homeMessage(),white);
    }
    private growth():void{
        const p=this.game.profile,{playerConfig,config}=this.game.engine.data;
        const c=playerConfig.critical,bp=(n:number)=>Math.min(c.training_cap_bp,c.base_bp+c.training_step_bp*n);
        const percent=(n:number)=>(bp(n)/100).toFixed(2)+'%';
        const shift=this.resourceY-44;
        const gap=(this.h-232-shift)/5;
        plate(this.g,8,70+shift,374,this.h-157-shift,'panel',17);
        this.text(80,95+shift,this.large?22:20,t.growth,gold);
        this.image('item_003',166,95+shift,.57);
        this.text(247,95+shift,this.large?15:14,t.cost(config.training.cost));
        this.image('record',347,95+shift,.76);
        const hint=!this.game.viewOnly&&p.balance<config.training.cost
            ?(p.pendingCount?t.claimToTrain:t.earnToTrain):t.next;
        this.text(195,120+shift,this.large?15:14,this.game.warning||this.message||t.inspectHint(hint),this.message?gold:mint);
        for(let i=0;i<5;i++){
            const key=gods[i],y=184+shift+i*gap,n=p.counts[key],fav=p.preference===key;
            const atk=config.rules.base_attack+n*config.training.attack_step;
            const ht=Math.min(100,gap-7),dy=Math.min(23,ht*.265);
            if(fav)box(this.g,14,y-ht/2-2,362,ht+4,14,'#ffe188');
            plate(this.g,16,y-ht/2,358,ht,'paper',12);
            const width=Math.min(53,ht*.72),scale=width/88;
            box(this.g,50-width*.47,y-width*.47,width*.94,width*.94,width*.47,wash[i]);
            box(this.g,18,y-ht*.29,3,ht*.58,1.5,element[i]);
            if(this.art.sheets['hero_'+key])this.image('hero_'+key,50,y,scale);
            this.target(50,y,56,56,()=>{this.deityIndex=i;this.open('deity');});
            if(this.deityIndex===i)this.portraitButton=this.controls[this.controls.length-1];
            inlay(this.g,138,y-dy,23,14,element[i]);
            this.text(138,y-dy,this.large?18:16,names[i],element[i],element[i]);
            this.text(138,y,this.large?15:14,t.strength(atk,atk+config.training.attack_step),ink,ink);
            const capped=bp(n)===c.training_cap_bp;
            this.text(137,y+dy,capped?11.5:this.large?13:12.5,capped?t.full:t.crit(percent(n),percent(n+1)),'#39465e','#39465e');
            if(this.game.viewOnly){
                if(fav)this.text(235,y,14,t.preferred,ink,ink);
                this.text(320,y,14,'只读',ink,ink);
                continue;
            }
            this.btn(235,y,70,fav?t.preferred:t.favor,()=>{
                this.feedback(this.send('favor',{god:key}),t.prefNext(names[i]));
            },false,fav);
            this.btn(320,y,78,t.training,()=>{
                const result=this.send('train',{god:key});
                this.feedback(result,names[i]+' · '+t.trained);
            },p.balance>=config.training.cost);
        }
        const lens=panel(this.page!,'Inspect');
        for(let i=0;i<gods.length;i++){
            const y=201+shift+i*gap;
            // Filled rings and a solid handle stay legible on the smallest canvas.
            box(lens,59,y-9,18,18,9,'#13243f');
            lens.fillColor=new Color().fromHEX('#ffeca6');
            lens.moveTo(68,-y-1.2);lens.lineTo(69.8,-y+.6);
            lens.lineTo(74,-y-3.9);lens.lineTo(72.2,-y-5.7);lens.close();lens.fill();
            lens.circle(66.5,-y+1.5,4.9);lens.fill();
            lens.fillColor=new Color().fromHEX('#13243f');
            lens.circle(66.5,-y+1.5,2.6);lens.fill();
        }
        this.target(347,96+shift,48,46,()=>this.open('help'));
    }

    private skillGlyph(index:number,x:number,y:number):void{
        const g=this.g;
        g.strokeColor=new Color().fromHEX('#ffefa7');g.lineWidth=2.25;
        if(index===0){
            g.moveTo(x-6,-y-6);g.lineTo(x+6,-y+6);
            g.moveTo(x,-y+6);g.lineTo(x+6,-y+6);g.lineTo(x+6,-y);
            g.moveTo(x-6,-y-1);g.lineTo(x-6,-y-6);g.lineTo(x-1,-y-6);
        }else if(index===1){
            g.moveTo(x,-y+7);g.lineTo(x+2,-y+2);g.lineTo(x+7,-y);g.lineTo(x+2,-y-2);
            g.lineTo(x,-y-7);g.lineTo(x-2,-y-2);g.lineTo(x-7,-y);g.lineTo(x-2,-y+2);g.close();
        }else{
            g.roundRect(x-4,-y-4,9,11,1.5);
            g.moveTo(x-7,-y+4);g.lineTo(x-7,-y-7);g.lineTo(x+2,-y-7);
            g.circle(x+.5,-y+1.5,1);
        }
        g.stroke();
    }
    // Training details never issue a game command. Background targets have
    // already been dropped by dialog(), including in read-only sessions.
    private deity(y:number):void{
        const i=this.deityIndex,key=gods[i],top=y-292;
        const {config,playerConfig}=this.game.engine.data;
        const n=this.game.profile.counts[key],c=playerConfig.critical;
        const atk=config.rules.base_attack+n*config.training.attack_step;
        const crit=Math.min(c.training_cap_bp,c.base_bp+n*c.training_step_bp);
        const info=deityDetails(key,playerConfig);
        const close=()=>this.open('');
        plate(this.g,13,top,364,584,'panel',18);
        inlay(this.g,195,top+28,55,34);
        this.text(195,top+28,this.large?23:21,t.deityTitle,gold);
        this.closeSeal(348,top+29);this.target(348,top+29,50,50,close);

        const hero='hero_'+key;
        box(this.g,38,top+56,112,112,56,'#eac179');
        box(this.g,40,top+58,108,108,54,ink);
        box(this.g,43,top+61,102,102,51,wash[i]);
        if(this.art.sheets[hero])this.image(hero,94,top+110,1.2);
        else this.text(94,top+111,23,names[i],ink,ink);
        this.text(258,top+73,this.large?29:27,names[i],gold);
        this.text(258,top+103,this.large?17:16,info.role,mint);
        box(this.g,162,top+120,192,44,10,'#0b1930');
        box(this.g,257,top+126,1,32,.5,'#456080');
        this.text(210,top+132,this.large?14:13,t.attack,'#c7d9ec');
        this.text(305,top+132,this.large?14:13,t.critical,'#c7d9ec');
        this.text(210,top+152,this.large?18:17,Number.isFinite(atk)?String(atk):t.unknown,gold);
        this.text(305,top+152,this.large?18:17,Number.isFinite(crit)?(crit/100).toFixed(2)+'%':t.unknown,gold);

        info.skills.forEach((skill,j)=>{
            const row=top+179+104*j;
            plate(this.g,27,row,336,96,'paper',12);
            box(this.g,39,row+10,88,26,8,element[i]);
            this.skillGlyph(j,52,row+23);
            this.text(91,row+23,this.large?14:13,t.skillTypes[j],white,white);
            this.text(183,row+23,this.large?18:17,skill.name,ink,ink);
            this.text(298,row+23,this.large?14:13,skill.timing,'#664325','#664325');
            box(this.g,42,row+42,306,1,0,'#d8bc8e');
            skill.lines.forEach((line,k)=>{
                const body=this.text(43,row+57+21*k,this.large?16:15,line,'#28334b','#28334b');
                body.node.getComponent(UITransform)!.setAnchorPoint(0,.5);
                body.horizontalAlign=Label.HorizontalAlign.LEFT;
            });
        });
        this.text(195,y+211,this.large?15:14,t.skillHint,mint);
        plate(this.g,117,y+230,156,46,'primary',12);
        this.text(195,y+252,this.large?19:17,t.back,brown,'#ffeca6');
        this.target(195,y+253,156,50,close);
    }

    private feedback(response:any,message:string):void{
        this.notify(response?.queued?t.pending:response?.accepted?message:response?.reason||t.unavailable);
    }
    private take(stage?:number):void{
        const result=stage===undefined?this.send('claimAll'):this.send('claimChest',{stage});
        if(this.modal==='chest'&&result?.accepted&&!result.queued)this.open('');
        this.feedback(result,t.book(result?.amount??(stage?this.game.profile.value(stage):0)));
    }
    private records(y:number):void{
        const p=this.game.profile,rows=5,pages=Math.max(1,Math.ceil(p.passed/rows));
        this.historyPage=Math.min(this.historyPage,pages-1);
        plate(this.g,19,y-237,352,474,'panel',18);
        inlay(this.g,195,y-205,59,34);
        this.text(195,y-205,this.large?24:22,t.records,gold);
        this.closeSeal(338,y-205);this.target(338,y-205,48,48,()=>this.open(''));
        this.text(195,y-171,this.large?16:14,this.game.warning||(this.game.waiting?t.pending:'')||this.message||t.resources+' '+p.balance,mint);
        if(!p.passed){
            this.image('item_004',195,y-52,.9);
            this.text(195,y+1,18,t.noRecords);
            this.text(195,y+36,15,t.recordHint,mint);
        }
        for(let i=0;i<rows;i++){
            const stage=p.passed-this.historyPage*rows-i;
            if(stage<1)break;
            const at=y-127+i*53,pending=p.chestState(stage)==='pending';
            plate(this.g,33,at-24,324,48,pending?'paper':'soft',9);
            this.text(76,at,stage>999?12:14,t.stage(stage),pending?ink:white,ink);
            this.text(148,at,14,stageInfo(stage).name,pending?ink:white,ink);
            this.image(pending?'item_004':'opened',199,at,.54);
            this.text(244,at,15,'+'+p.value(stage),pending?brown:mint,pending?brown:ink);
            if(pending&&this.game.viewOnly)this.text(311,at,14,'未领取',brown,brown);
            else if(pending&&this.game.waiting)this.text(311,at,14,'…',brown,brown);else if(pending)this.btn(311,at,70,t.take,()=>this.take(stage));
            else this.text(311,at,14,t.claimed,mint);
        }
        if(pages>1){
            const turn=(step:number)=>{this.historyPage+=step;this.message='';this.focus=-1;this.render();};
            if(this.historyPage>0)this.btn(87,y+139,96,t.prevPage,()=>turn(-1),false);
            this.text(195,y+139,15,t.page(this.historyPage+1,pages));
            if(this.historyPage+1<pages)this.btn(303,y+139,96,t.nextPage,()=>turn(1),false);
        }
        if(this.game.waiting||this.game.viewOnly)return;
        if(p.pendingCount)this.btn(149,y+197,194,t.claimAll+t.shopCount(p.pendingCount),()=>this.take(),false);
        else if(p.passed)this.text(149,y+197,16,t.allClaimed,mint);
        this.btn(294,y+197,78,t.back,()=>this.open(''),false);
    }
    private maintenance():void{
        const y=this.h/2,p=this.game.profile;
        this.modal='';this.training=false;this.focus=-1;
        box(this.g,0,0,390,this.h,0,'#070c25ca');
        plate(this.g,27,y-151,336,302,'panel',18);
        this.image('idol',195,y-176,1.05);
        inlay(this.g,195,y-108,83,33);
        this.text(195,y-108,23,t.handover,gold);
        this.text(195,y-63,16,t.opens(this.game.engine.data.profileRules.maintenance_until_hour));
        this.text(195,y-24,16,p.inherited?t.carried(p.inherited):t.reset,mint);
        this.text(195,y+19,15,t.recovery);
        if(this.frame.shop.pending&&!this.game.viewOnly)this.btn(195,y+84,207,t.later,()=>this.send('openShop'));
        this.ring=panel(this.page!,'Focus');
    }
    private sidebarDialog(y:number,{state,amount}:NonNullable<Sidebar>):void{
        const size=this.large?19:15;
        this.text(195,y-108,this.large?26:21,t.sidebarTitle,gold);
        this.image('item_012',137,y-60,.85);
        this.text(217,y-60,this.large?25:20,t.sidebarReward(amount));
        const action=state==='go'||state==='ready';
        if(state==='go'){
            this.text(195,y-19,size,this.jumpFailed?t.sidebarFailed:t.sidebarStep,this.jumpFailed?gold:white);
            this.text(195,y+8,size,t.sidebarReturn);
        }else{
            const status={ready:t.sidebarReady,full:t.sidebarFull,claimed:t.sidebarClaimed,blocked:t.sidebarBlocked};
            this.text(195,y-4,size,status[state]);
        }
        this.text(195,y+(action?38:48),size,t.sidebarReset(this.game.engine.data.dailyItems.reset_hour),mint);
        if(state==='ready')this.btn(195,y+83,222,t.sidebarTake(amount),()=>this.send('claimSidebar'));
        else if(state==='go'){
            if(this.jumping)this.text(195,y+83,size,t.sidebarOpening,gold);
            else this.btn(195,y+83,222,t.sidebarGo,()=>{
                this.jumping=true;this.jumpFailed=false;
                const request=++this.sidebarRequest;
                this.render();
                this.game.openSidebar(()=>{
                    if(request!==this.sidebarRequest||this.modal!=='sidebar'||!this.page)return;
                    this.jumping=false;this.jumpFailed=true;this.render();
                });
            });
        }
    }
    private dialog(stageName:string):void{
        const y=this.h/2,p=this.game.profile,r=this.game.engine.data.profileRules;
        this.controls=[];this.g=panel(this.page!,'Dialog');
        box(this.g,0,0,390,this.h,0,'#070c25bf');
        if(this.modal==='records'){this.records(y);return;}
        if(this.modal==='deity'){this.deity(y);return;}
        plate(this.g,24,y-145,342,292,'panel',18);
        inlay(this.g,195,y-83,7,94,'#bf955b');
        box(this.g,192.5,y-85.5,5,5,2.5,gold);
        const close=()=>this.open(this.modal==='energyTest'?'energy':'');
        if(this.modal==='sidebar'&&this.sidebar){
            this.sidebarDialog(y,this.sidebar);
        }else if(this.modal==='energyTest'&&!this.video.native){
            this.text(195,y-107,21,t.energyTest(r.ad_energy),gold);
            this.btn(195,y-30,248,t.done,()=>{
                const reply=this.send('energyAd');
                this.open('');
                if(!reply?.accepted)this.notify(t.energyFull);
            });
            this.btn(195,y+25,248,t.fail,()=>{this.open('energy');this.notify(t.videoFailed);},false);
            this.btn(195,y+80,248,t.cancel,close,false);
        }else if(this.modal==='energy'){
            const pending=this.video.pending('energy'),enabled=!this.game.viewOnly&&this.video.enabled('energy');
            const feedback=this.energyRequested?this.video.feedback('energy'):'';
            this.text(195,y-107,21,enabled||pending?t.energy:t.energyInfo,gold);
            this.image('item_012',140,y-54,.72);
            this.text(212,y-54,this.large?24:22,p.energy+' / '+r.energy_limit);
            this.text(195,y-23,15,t.energyHint(r.recovery_ms/60000,r.natural_limit));
            if(p.energy<r.natural_limit)this.countdown=this.text(195,y+9,16,this.nextPoint(),mint);
            else this.text(195,y+9,15,t.energyReady,mint);
            if(pending){
                this.text(195,y+75,16,pending==='pending'?t.videoLoading:t.videoWait,gold);
                if(pending==='pending')return;
            }else if(!enabled)this.text(195,y+75,16,p.energy<r.entry_cost?t.missing:t.entryCost(r.entry_cost),gold);
            else if(p.energy+r.ad_energy<=r.energy_limit)
                this.btn(195,y+75,248,this.video.native?t.energyAd(r.ad_energy):t.energyTest(r.ad_energy),()=>{
                    if(this.video.native){
                        this.energyRequested=true;
                        this.send('energyAd');
                    }else this.open('energyTest');
                });
            else this.text(195,y+70,16,t.energyFull,mint);
            if(!pending){
                const result=this.message||(feedback==='success'?t.energyAdded(r.ad_energy):
                    feedback==='failed'?t.videoFailed:feedback==='cancel'?t.videoCancel:'');
                if(result)this.text(195,y+118,14,result,gold);
            }
        }else if(this.modal==='help'){
            this.text(195,y-104,21,t.details,gold);
            this.image('item_003',195,y-51,.98);
            [t.cost(this.game.engine.data.config.training.cost),t.rules,t.trainHelp,t.bonus].forEach((s,i)=>this.text(195,y-8+33*i,15,s));
        }else{
            this.text(195,y-107,21,t.stage(p.stage)+' · '+t.ready,gold);
            this.image(p.cleared&&!p.chest?'opened':'item_004',195,y-49,.92);
            this.text(195,y-4,17,stageName+' · '+(p.chest?t.before:p.cleared?t.after:t.empty));
            this.text(195,y+28,16,this.message||t.book(p.value(p.stage)),mint);
            if(this.game.viewOnly)this.text(195,y+75,15,'当前只读',mint);
            else if(this.game.waiting)this.text(195,y+75,15,t.pending);else if(p.chest)this.btn(195,y+75,210,t.claim,()=>this.take(p.stage));
            else if(!p.cleared)this.text(195,y+75,15,t.recordHint);
        }
        const side=this.modal==='sidebar'?56:50;
        this.closeSeal(335,y-114);
        this.target(335,y-114,side,side,close);
        this.btn(195,y+186,120,t.back,close,false);
    }
    private render():void{
        this.clear();
        const h=this.h,p=this.game.profile,r=this.game.engine.data.profileRules;
        const info=stageInfo(p.stage);
        this.page=layer(this.parent,'Landing');
        this.image('home'+(info.realmIndex||''),0,0,1,h/844);
        this.g=panel(this.page,'Controls');
        if(p.maintenance){this.maintenance();return;}
        const previous=this.sidebar;
        this.sidebar=this.training?null:this.game.sidebar();
        if(this.modal==='sidebar'&&this.sidebar?.state!==previous?.state){
            this.returned();this.jumpFailed=false;this.focus=-1;
            if(!this.sidebar)this.modal='';
        }
        if(this.training)this.growth();else this.home(info);
        const row=this.resourceY;
        this.countCapsule(19,row,135);
        this.image('item_012',39,row-1,.87);
        const canAdd=!this.game.viewOnly&&this.video.enabled('energy')&&p.energy+r.ad_energy<=r.energy_limit;
        this.text(canAdd?91:99,row,this.large?18:17,p.energy+' / '+r.energy_limit);
        if(canAdd)this.text(135,row,23,'+',gold);
        this.target(86,row,136,48,()=>this.open('energy'));
        this.countCapsule(162,row,105);
        this.image('item_003',180,row-1,.86);
        this.text(225,row,p.balance>99999?14:this.large?18:17,String(p.balance));
        this.target(215,row,106,48,()=>this.open('help'));
        box(this.g,0,h-80,390,80,0,'#0c132af7');
        box(this.g,0,h-80,390,1.5,0,'#dfb565');
        box(this.g,193,h-66,1.5,42,.7,'#a68a5a');
        for(let i=0;i<2;i++){
            const x=97.5+i*195,active=!!i===this.training;
            if(active){
                plate(this.g,x-89,h-73,178,57,'soft',13);
                box(this.g,x-43,h-74,86,2,1,gold);
                inlay(this.g,x,h-23,4,25);
            }
            this.image(i?'bloom':'cross',x-44,h-46,active?1:.85);
            this.text(x+20,h-46,this.large?20:18,i?t.growth:t.tab,active?gold:'#d5e4ee');
            this.target(x,h-42,190,72,()=>this.tab(!!i));
        }
        if(this.modal)this.dialog(info.name);
        this.ring=panel(this.page,'Focus');this.highlight();
    }
}
