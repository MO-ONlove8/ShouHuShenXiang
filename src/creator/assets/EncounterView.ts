import { Color, Graphics, Label, Node } from 'cc';
import { layer, Piece, StageArt } from './StageArt';
import { box, label, panel, Preferences } from './StageHud';
import { enemyGuide } from './EnemyGuide';
import { guideWords as words } from './EncounterWords';

const cream='#fff7df',gold='#fada94',ink='#123e49',deep='#092b39';
const color=(hex:string)=>new Color().fromHEX(hex);
// Same bounds for painting and touch. Stay between the wallet and the summon button.
const dockLeft=104,dockRight=288,dockWidth=dockRight-dockLeft;
function disc(g:Graphics,x:number,y:number,r:number,fill:string):void{
    g.fillColor=color(fill);g.circle(x,-y,r);g.fill();
}
// Each entry fits two lines, including in large type. Prefer a clause break.
function wrap(value:string,width:number):string{
    if(value.length<=width)return value;
    let n=Math.ceil(value.length/2),best=Infinity;
    for(let i=value.length-width;i<=width;i++){
        if(/[，。、？！：；0-9.%]/.test(value[i]))continue;
        const cost=Math.abs(value.length-2*i)+(/[，。、？！：；]/.test(value[i-1])?0:8);
        if(cost<best){n=i;best=cost;}
    }
    return value.slice(0,n)+'\n'+value.slice(n);
}

/** Static HUD and read-only pages share a small pool. Battle owns the clock,
 * input capture and acknowledgement. The view never issues game commands. */
export class EncounterView {
    private readonly root:Node;
    private readonly g:Graphics;
    private readonly portrait:Piece;
    private readonly labels:Label[]=[];
    private used=0;
    private current='';
    private focus='';
    private h=0;
    private large=false;
    private contrast=false;
    private iconY=0;
    private inset=0;
    private wave='';
    private bannerY=0;
    private bannerH=0;
    private top=0;
    private pageId='';
    get opened():boolean{return !!this.pageId;}
    get selected():string{return this.pageId;}

    constructor(parent:Node,art:StageArt){
        this.root=layer(parent,'EncounterGuide');
        this.g=panel(this.root,'GuideBacking');
        this.portrait=new Piece(this.root,art,'EnemyPortrait');
        this.hide();
    }
    hide():void{
        this.root.active=false;
        this.pageId=this.focus=this.current='';
    }
    private begin():void{
        this.root.active=true;
        this.g.clear();this.used=0;
        for(const l of this.labels)l.node.active=false;
    }
    private line(x:number,y:number,size:number,content:string,fill:string):void{
        const i=this.used++;
        const l=this.labels[i]??(this.labels[i]=label(this.root,'GuideText'+i,x,y,size));
        l.node.active=true;
        l.node.setPosition(x,-y);
        l.enableOutline=false;
        l.horizontalAlign=Label.HorizontalAlign.CENTER;
        l.fontSize=size*2;l.lineHeight=(size+4)*2;
        l.color=color(fill);l.string=content;
    }
    /** Repaint only on a new portrait, hint or layout. No motion is required. */
    hud(h:number,iconY:number,current:string,focus:string,p:Preferences,inset:number,wave:string):void{
        if(!focus){this.hide();return;}
        if(this.focus===focus&&this.current===current&&this.h===h&&this.iconY===iconY&&
            this.inset===inset&&this.wave===wave&&this.large===p.large&&this.contrast===p.contrast)return;
        this.inset=inset;this.wave=wave;
        this.h=h;this.iconY=iconY;this.focus=focus;this.current=current;
        this.large=p.large;this.contrast=p.contrast;
        this.begin();
        const g=this.g,base=p.contrast?'#101a2e':ink;
        disc(g,360,iconY+2,21,deep);
        disc(g,360,iconY,21,gold);
        disc(g,360,iconY,19,base);
        this.portrait.put('guide_'+focus,0,360,iconY,.51,.51);
        // Open book in the same corner where owned-card portraits show rank.
        disc(g,373,iconY+13,10,deep);
        g.fillColor=color(gold);
        for(const side of [-1,1]){
            const spine=373+side*.6,edge=373+side*6.5;
            g.moveTo(spine,-iconY-10);g.lineTo(edge,-iconY-8);
            g.lineTo(edge,-iconY-16);g.lineTo(spine,-iconY-18);
            g.close();g.fill();
        }
        if(!current)return;
        // Keep the species and advice below the enemy foot line (h-300).
        // The wave shares the transparent clock column, outside the pause hit box.
        const entry=enemyGuide[current],cy=this.bannerY=h-271;
        this.bannerH=48;
        const y=cy-21,baseSize=p.large?16:14;
        box(g,dockLeft,y,dockWidth,42,9,gold);
        box(g,dockLeft+1.5,y+1.5,dockWidth-3,39,8,base);
        this.line(159,cy-9,baseSize,words.first(entry.name),gold);
        this.line(249,cy-9,p.large?14:13,words.inspect,'#a4f3e6');
        this.line(196,cy+9,Math.min(baseSize,Math.floor(174/entry.hint.length)),entry.hint,cream);
        this.line(29,91+inset,p.large?14:13,wave,cream);
        const waveLabel=this.labels[this.used-1];
        waveLabel.outlineColor=color(deep);waveLabel.outlineWidth=3;
        waveLabel.enableOutline=true;
    }
    /** The 48-unit portrait target ends exactly where the first card begins. */
    hit(x:number,y:number):string{
        if(!this.focus||this.opened)return '';
        if(x>=336&&x<384&&y>=this.iconY-24&&y<this.iconY+24)return this.focus;
        return x>=dockLeft&&x<=dockRight&&Math.abs(y-this.bannerY)<=this.bannerH/2?this.current:'';
    }
    show(h:number,id:string,list:readonly string[],p:Preferences):void{
        const index=list.indexOf(id);
        if(index<0)return;
        this.pageId=id;this.focus=this.current='';
        this.begin();
        const g=this.g,entry=enemyGuide[id],large=p.large;
        const base=p.contrast?'#101a2e':ink,body=p.contrast?'#101a2e':'#194249';
        const t=this.top=Math.round((h-454)/2);
        g.fillColor=new Color(4,26,33,164);
        g.rect(0,-h,390,h);g.fill();
        box(g,30,t+4,330,454,22,deep);
        box(g,30,t,330,454,22,gold);
        box(g,32,t+2,326,450,20,base);
        this.line(195,t+28,large?22:20,words.title,cream);
        disc(g,332,t+28,17,deep);
        this.line(332,t+27,24,'×',gold);
        box(g,49,t+52,292,1,0,'#69908a');
        disc(g,117,t+100,39,gold);
        disc(g,117,t+100,37,deep);
        this.portrait.put('guide_'+id,0,117,t+100,1,1);
        this.line(245,t+86,large?23:21,entry.name,gold);
        this.line(245,t+115,large?17:15,entry.kind,'#a4f3e6');
        box(g,47,t+148,296,172,14,p.contrast?'#ffffff':cream);
        box(g,65,t+233,260,1,0,'#dfcd9d');
        const section=(y:number,title:string,value:string,tint:string)=>{
            this.line(195,t+y,large?17:15,title,tint);
            this.line(195,t+y+36,large?18:16,wrap(value,14),body);
        };
        section(166,words.trait,entry.detail,'#894218');
        section(251,words.counter,entry.tip,'#146361');
        const button=(x:number,title:string,enabled:boolean)=>{
            box(g,x,t+331,98,46,13,enabled?gold:deep);
            if(enabled)box(g,x+1.5,t+332.5,95,43,11,base);
            this.line(x+49,t+354,large?17:15,title,enabled?gold:'#a8b7b8');
        };
        button(47,words.previous,index>0);
        button(245,words.next,index<list.length-1);
        this.line(195,t+354,large?17:15,words.page(index,list.length),cream);
        box(g,80,t+391,230,48,15,'#a15c28');
        box(g,80,t+388,230,48,15,'#ffd066');
        this.line(195,t+412,large?20:18,words.resume,'#693718');
    }
    /** Swallow empty areas. Only the scrim, close and resume dismiss the page. */
    action(x:number,y:number):'close'|1|-1|0{
        const dy=y-this.top;
        if(x<30||x>=360||dy<0||dy>454||(x>=308&&dy<=52))return 'close';
        if(x>=80&&x<=310&&dy>=388&&dy<=439)return 'close';
        if(dy>=331&&dy<=377){
            if(x>=47&&x<=145)return -1;
            if(x>=245&&x<=343)return 1;
        }
        return 0;
    }
}
