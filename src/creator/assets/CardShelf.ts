import {Color, Graphics, Label, Node} from 'cc';
import {Piece, StageArt, layer} from './StageArt';
import {box, label, panel, plate, Preferences} from './StageHud';
import {Offer, panelText as t, shelfCopy} from './PanelText';
import {gods, names} from './PlayHud';

const cream='#fff7df', gold='#ffe195';
const color=(hex:string)=>new Color().fromHEX(hex);

/** D351. Read-only owned-card overlay. The outer controller owns input and
 * the combat clock. Coordinates match the top-left origin of PlayPanels. */
export class CardShelf {
    private root:Node;
    private g:Graphics;
    private icons:Piece[]=[];
    private labels:Label[]=[];
    private used=0;
    constructor(parent:Node,art:StageArt){
        this.root=layer(parent,'OwnedCards');
        this.g=panel(this.root,'CardBacking');
        this.icons.push(new Piece(this.root,art,'Owner'));
        this.icons.push(new Piece(this.root,art,'Star'));
        this.hide();
    }
    private line(x:number,y:number,size:number,content:string,fill:string):void {
        const i=this.used++;
        const l=this.labels[i]??(this.labels[i]=label(this.root,'Summary'+i,x,y,size));
        l.node.active=true;
        l.node.setPosition(x,-y);
        l.enableOutline=false;
        l.horizontalAlign=Label.HorizontalAlign.CENTER;
        l.fontSize=size*2;l.lineHeight=(size+3)*2;
        l.color=color(fill);
        l.string=content;
    }
    /** Example: shelf.show(height, 'ice', confirmedIceCards, preferences). */
    show(h:number,god:string,cards:Offer[],prefs:Preferences,portraitY?:number):void {
        if(!cards.length){this.hide();return;}
        this.root.active=true;
        this.used=0;
        const g=this.g;
        g.clear();
        const rows=Math.ceil(cards.length/3);
        const gap=7,cardH=prefs.large?143:135;
        const height=82+rows*cardH+(rows-1)*gap;
        const top=Math.max(67,(h-212-height)/2);
        const team=god==='team',name=team?t.team:names[gods.indexOf(god)];
        const tint=prefs.contrast?'#101a2e':'#263D5D';
        // Shade the entire board evenly. Highlight only the selected owner.
        g.fillColor=new Color(9,10,33,prefs.contrast?132:94);
        g.rect(0,-h,390,h);g.fill();
        if(portraitY!==undefined){
            g.strokeColor=color(gold);g.lineWidth=2.5;
            g.circle(360,-portraitY,22);g.stroke();
            g.fillColor=color(gold);
            g.moveTo(335,-portraitY);g.lineTo(340,5-portraitY);g.lineTo(340,-5-portraitY);g.close();g.fill();
        }
        plate(g,8,top,322,height,'panel',16);
        const scale=team?.58:.84;
        this.icons[0].put(team?'idol':'mini_'+god,0,101,top+25,scale,scale);
        this.icons[1].put('item_007',0,237,top+25,.65,.65);
        this.line(169,top+25,prefs.large?21:19,t.shelfTitle(name),gold);
        for(let i=0;i<cards.length;i++){
            const row=Math.floor(i/3),n=Math.min(3,cards.length-row*3);
            const w=n===1?148:n===2?132:96;
            const cx=169+(i%3-(n-1)/2)*(w+gap);
            const x=cx-w/2,y=top+49+row*(cardH+gap);
            const [title,body]=shelfCopy(cards[i]);
            plate(g,x,y,w,cardH,'paper',11);
            box(g,x+2.5,y+2.5,w-5,39,8,cards[i].kind==='core'?'#782834':tint);
            this.line(cx,y+22,prefs.large?14:13,title,cream);
            this.line(cx,y+(cardH+42)/2,prefs.large?14:13,body,prefs.contrast?'#121a23':'#26334B');
        }
        this.line(169,top+height-16,prefs.large?14:13,t.shelfHelp,gold);
        for(let i=this.used;i<this.labels.length;i++)this.labels[i].node.active=false;
    }
    /** Example: shelf.hide() on exit or command transition. */
    hide():void{this.root.active=false;}
}
