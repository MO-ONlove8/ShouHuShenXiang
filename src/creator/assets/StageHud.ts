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
export function panel(parent:Node,name:string):Graphics {
    return layer(parent,name).addComponent(Graphics);
}
export const options=['large','quiet','contrast','audio'] as const;
export interface Preferences {large:boolean;quiet:boolean;contrast:boolean;audio:boolean}
