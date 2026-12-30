import { Node, Label, Graphics, Color } from 'cc';
import { layer, Piece, StageArt } from './StageArt';


const color=(hex:string)=>new Color().fromHEX(hex);
export function label(parent:Node, name:string, x:number, y:number, size:number, content='', fill='#fffbea', stroke='#122e39'):Label {
    const n=layer(parent,name);
    n.setPosition(x,-y);
    const out=n.addComponent(Label);
    n.setScale(.5,.5,1);
    out.fontSize=size*2;
    out.lineHeight=Math.round(size*2.5);
    out.isBold=true;
    out.color=color(fill);
    out.enableOutline=true;
    out.outlineColor=color(stroke);
    out.outlineWidth=size>14?3.2:2.8;
    out.string=content;
    return out;
}
export function box(g:Graphics,x:number,y:number,w:number,h:number,r:number,hex:string):void {
    g.fillColor=color(hex);
    g.roundRect(x,-(y+h),w,h,r);
    g.fill();
}
// Top-left coordinates, matching box(). Paint only when the containing view changes.
type PlateKind='panel'|'primary'|'soft'|'paper'|'selected'|'dim'|'red';
const fills:Record<PlateKind,readonly string[]>={
    panel:['#070d23f7','#ecc17c','#172039','#172740fa','#293e60'],
    primary:['#6e3219','#ffe9a3','#b75c1e','#ffb739','#ffdf76'],
    soft:['#0a1229','#a8bdd2','#15233e','#253e5f','#375778'],
    paper:['#15142a','#efd294','#a37345','#f8e9c9','#fff6df'],
    selected:['#5f301d','#fff2ae','#dc8a2e','#ffdc89','#fff0c0'],
    dim:['#10162c','#768397','#142035','#344559','#41526b'],
    red:['#3d1426','#efbc86','#742237','#a43136','#c65148']
};

/** Shared frame for windows, cards and actions. For example plate(g,12,70,366,92,'paper'). */
export function plate(g:Graphics,x:number,y:number,w:number,h:number,kind:PlateKind='panel',radius=12):void{
    const r=Math.max(0,Math.min(radius,h*.42,w*.42)),p=fills[kind];
    if(w<12||h<12){box(g,x,y,w,h,r,p[3]);return;}
    const outer=kind==='panel', light=kind==='paper'||kind==='selected';
    const lip=outer?3:light?1.5:2.6;
    box(g,x,y+lip,w,h,r,p[0]);
    box(g,x,y,w,h,r,p[1]);
    box(g,x+1.35,y+1.35,w-2.7,h-2.7,Math.max(0,r-1),p[2]);
    box(g,x+2.4,y+2.4,w-4.8,h-5.8,Math.max(0,r-2),p[3]);
    const sheen=outer?Math.min(48,h*.28):h*.39;
    box(g,x+2.5,y+2.5,w-5,sheen,Math.min(Math.max(0,r-1),sheen*.45),p[4]);
    if(outer||light){
        box(g,x+2.5,y+2.5+sheen*.55,w-5,Math.max(1,h-6.5-sheen*.55),Math.max(0,r-2),p[3]);
    }
    if(outer&&w>150&&h>65){
        const a=x+w/2,b=y+1.2;
        box(g,a-35,b,70,1.4,.5,'#f5d48f');
        g.fillColor=color('#fbdb95');g.moveTo(a-8,-b);g.lineTo(a,-b+5);
        g.lineTo(a+8,-b);g.lineTo(a,-b-5);g.close();g.fill();
        g.fillColor=color('#36c9d2');g.circle(a,-b,2.4);g.fill();
    }
}
export function panel(parent:Node,name:string):Graphics {
    return layer(parent,name).addComponent(Graphics);
}
export const options=['large','quiet','contrast','audio'] as const;
export interface Preferences {large:boolean;quiet:boolean;contrast:boolean;audio:boolean}
