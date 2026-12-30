import {frontFrames} from './FrontFrames';
import {Node,Color} from 'cc';
import {layer,Piece,StageArt} from './StageArt';
import {gods} from './PlayHud';
import {panel} from './StageHud';

// FR-439. One decorative vignette sampled from local display time. No combat events or timers.
const cycle=5, first=.35;
const waves=[
    {enemy:'marcher',lane:-1,cast:[4,2,0]},
    {enemy:'tide_film',lane:1,cast:[2,3,1]},
    {enemy:'runner',lane:0,cast:[0,4,3]},
    {enemy:'marcher',lane:1,cast:[3,2,4]},
    {enemy:'runner',lane:-1,cast:[4,0,1]},
    {enemy:'tide_film',lane:0,cast:[2,0,3]}
];
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const u=clamp(v);return u*u*(3-2*u);};
const seat=(i:number)=>52+71.5*i;
const rad=180/Math.PI;
const mini=gods.map(god=>'mini_'+god);
const accents=['#93ffe2','#d9acff','#70e3ff','#ffad68','#c3ecff'];
const rise=(i:number)=>Math.abs(i-2)*2.2;

function terrace(parent:Node,y:number):void{
    const g=panel(parent,'Dais');
    // The five sockets are static and share a single draw layer.
    const base=(x:number,cy:number,w:number,h:number,tint:string)=>{
        g.fillColor=new Color().fromHEX(tint);
        g.ellipse(x,-cy,w,h);g.fill();
    };
    for(let i=0;i<5;i++){
        const x=seat(i),cy=y+24-rise(i);
        base(x,cy+6,34,10,'#0c1026cb');
        base(x,cy+4,33,10,'#8b6341');
        base(x,cy+2,33,10,'#293957');
        base(x,cy,33,9.4,'#f5d78d');
        base(x,cy,31,8.2,'#101c36');
        base(x,cy,27,6.5,accents[i]);
        base(x,cy,25.5,5.6,'#284866');
        g.fillColor=new Color().fromHEX('#ffe0a2');
        g.moveTo(x-5,-cy-9);g.lineTo(x,-cy-6);g.lineTo(x+5,-cy-9);
        g.lineTo(x,-cy-14);g.close();g.fill();
    }
}

export class HomeSkirmish {
    private boss:Piece;
    private readonly bossKey:string;
    private shade:Piece;
    private enemy:Piece;
    private heroes:Piece[]=[];
    private glow:Piece[]=[];
    private shots:Piece[]=[];
    private impacts:Piece[]=[];
    private ray:Piece;
    private puff:Piece;
    private motes:Piece[]=[];
    private lights:Piece[]=[];
    private readonly team:number;
    private readonly extra:number;
    constructor(parent:Node,art:StageArt,h:number,private pending:boolean,finalBoss:string,
        private readonly bannerShift=0){
        const root=layer(parent,'HomeSkirmish');
        const sprite=(name:string)=>new Piece(root,art,name);
        this.team=h-261;this.extra=h-694;
        this.bossKey='boss_'+finalBoss;
        for(let i=0;i<9;i++)this.lights.push(sprite('Lantern'));
        this.boss=sprite('Boss');
        this.shade=sprite('Footfall');
        this.enemy=sprite('Scout');
        terrace(root,this.team);
        for(const key of mini)this.heroes.push(sprite(key));
        this.ray=sprite('Arc');
        for(let i=0;i<3;i++){
            this.glow.push(sprite('Cast'));
            this.shots.push(sprite('Missile'));
            this.impacts.push(sprite('Contact'));
        }
        this.puff=sprite('Disperse');
        for(let i=0;i<6;i++)this.motes.push(sprite('Ember'));
    }

    draw(time:number,quiet:boolean):void{
        const wave=Math.floor(Math.max(0,time-first)/cycle);
        const t=time-first-wave*cycle;
        const {enemy,lane,cast}=waves[wave%waves.length];
        const side=this.pending?(wave%2?1:-1):lane;
        const compact=1-smooth(this.extra/150);
        const wing=.71+this.extra*.00115-.087*compact;
        this.boss.put(this.bossKey,0,195,230+this.extra*.34+this.bannerShift+(quiet?0:4*Math.sin(time*2)),wing,wing);
        for(let i=0;i<this.lights.length;i++){
            const light=this.lights[i];
            if(quiet){light.hide();continue;}
            const phase=(time*(.107+.01*(i%3))+.37*i)%1;
            const brightness=Math.sin(Math.PI*phase);
            const x=195+(i%2?1:-1)*(82+(i*47)%96)+Math.sin(time*.87+i*2)*9;
            const y=this.team-26-phase*(this.team-203-this.bannerShift);
            const size=(.135+.038*(i%3))*(.58+.42*brightness);
            light.put('item_007',0,x,y,size*.8,size,0,brightness*.86);
        }
        const playing=!quiet&&t>=0&&t<2.65;
        // A full volley would pass under the deferred-shop button. Use the outer caster there.
        const count=this.pending?1:3;
        const last=this.pending?1.08:1.30;
        // Align the stride with the stone terrace in the height-scaled home backdrop.
        const foot=(694+this.extra)*.50;
        const tx=195+side*(this.pending?132:81);
        const ty=foot-17;
        const age=t-last;
        const stride=clamp(t/1.08);
        const travel=30+this.extra*.076;
        const contact=playing&&t>=1.08;
        if(playing&&age<.19){
            const fade=smooth(t/.17)*(1-smooth(age/.175));
            const kick=contact?Math.sin(Math.PI*clamp((t-1.08)/.15)):0;
            const back=clamp(age/.19);
            const size=.56+.25*stride-.18*back;
            const x=tx-(this.pending?10:21)*side*(1-stride)+2*kick+side*7*back;
            const y=foot-travel*(1-stride);
            this.shade.put('shadow',0,x,y+1,size*.86,size*.86,0,fade*.73);
            const gait=frontFrames[enemy];
            // Integrate projected displacement / scale as the scout approaches.
            const path=Math.hypot(travel,(this.pending?10:21)*side);
            const distance=path*Math.log((.56+.25*stride)/.56)/.25;
            const pose=gait.start+Math.round(distance/gait.stride*gait.count)%gait.count;
            this.enemy.put(gait.sheet,pose,x,y-3*kick-12*back,size,size,-kick*8-side*back*24,fade);
        }else {this.enemy.hide();this.shade.hide();}

        for(let i=0;i<this.heroes.length;i++){
            const idle=quiet?0:Math.sin(time*2.5+i*1.4);
            this.heroes[i].put(mini[i],0,seat(i),this.team-4-rise(i)+idle*1.35,1.38,1.38);
        }
        let showArc=false;
        for(let i=0;i<3;i++){
            const shot=this.shots[i],glow=this.glow[i],hit=this.impacts[i];
            if(!playing||i>=count){shot.hide();glow.hide();hit.hide();continue;}
            const id=this.pending?(side<0?0:4):cast[i];
            const arrival=1.08+i*.11;
            const launch=id===1?arrival-.13:.52+i*.155;
            const dt=t-launch;
            const x=seat(id),dir=x<tx?1:-1,sx=x+dir*11,sy=this.team-33-rise(id);
            if(dt>=-.23&&dt<.28){
                const lift=smooth((dt+.16)/.16)*(1-smooth((dt-.025)/.24));
                const crouch=Math.sin(Math.PI*clamp((dt+.23)/.16));
                const castFrame=dt>=-.105&&dt<.16?1:0;
                this.heroes[id].put(mini[id],castFrame,x+dir*lift*2,this.team-4-rise(id)+2*crouch-5*lift,
                    1.38,1.38,dir*(crouch*4-lift*5));
            }
            if(dt>=-.18&&dt<.12){
                const pulse=clamp((dt+.18)/.18)*(1-clamp(dt/.12));
                const s=.19+.35*pulse;
                glow.put('spark'+id,clamp((dt+.18)/.3)*7,sx,sy,s,s,0,pulse);
            }else glow.hide();
            const after=t-arrival;
            if(dt>=0&&after<(id===1?.065:0)){
                // Aim at the position at contact, so the tip lands even while the scout is moving.
                const dx=tx-sx,dy=ty-sy;
                const u=clamp(dt/(arrival-launch));
                const angle=-Math.atan2(dx,-dy)*rad;
                if(id===1){
                    showArc=true;
                    this.ray.put('filament',dt*37%10,sx,sy,.77,u*Math.hypot(dx,dy)/320,angle,1-clamp(after/.065));
                    shot.put('chargeTip',dt*36,sx+dx*u,sy+dy*u,.63,.63,0,1-clamp(after/.065));
                }else{
                    shot.put('shot'+id,dt*24%4,sx+dx*u,sy+dy*u,.78,(.20+.41*smooth(dt/.12))*(1-.28*compact),angle);
                }
            }else shot.hide();
            if(after>=0&&after<.235){
                const s=.51+.14*i;
                hit.put(id===1?'chargeHit':'hit'+id,after*30,tx,ty,s,s,0,1-smooth(after/.235));
            }else hit.hide();
        }
        if(!showArc)this.ray.hide();
        if(playing&&age>=0&&age<.36)this.puff.put('down',age*22,tx,foot,.85,.85);
        else this.puff.hide();
        for(let i=0;i<this.motes.length;i++){
            const a=age-.035*i;
            const star=this.motes[i];
            if(!playing||a<0||a>=1.08){star.hide();continue;}
            const u=clamp(a/.57);
            const bounce=clamp((a-.57)/.26);
            const dx=(i%2?1:-1)*(9+i*4);
            const height=18+(i*7)%19;
            const y=ty+19*u-4*height*u*(1-u)-20*bounce*(1-bounce);
            const size=(i%2?.19:.29)*(1-.5*smooth((a-.73)/.35));
            star.put('star',0,tx+dx*(1-(1-u)**2),y,size*(.45+.55*Math.abs(Math.cos(a*9+i))),size,
                dx*9*a,1-smooth((a-.72)/.36));
        }
    }
}
