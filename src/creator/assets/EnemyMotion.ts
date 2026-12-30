import type { Front } from './FrontFrames';
import type { Poses } from './EnemyFrames';

// One visual track per original enemy. Read the battle clock only. Pose changes
// never enqueue hits, alter movement, or advance while the book is open.
type Unit={
    type:string;boss:boolean;downed?:boolean;frozen?:boolean;curtainLayers?:number;
    healing?:boolean;superArmor?:boolean;dashWarning?:boolean;dashing?:boolean;
    shifted?:boolean;iceArmor?:boolean;exposed?:boolean;accelerating?:boolean;
};
// FR-289. Read the live ground segment. The arc has no invulnerability or
// collision height. Its phase stops with the actor clock, including in midair.
type Hop={grounded:boolean;phase:number;side:number;length:number};
export class EnemyMotion {
    private transition='';
    private since=-10;
    private walk=0;
    private movedAt=-1;
    private boundSide=0;
    private landingSide=0;
    private was?:Unit;
    frame=0;
    sheet='';
    lift=0;
    lean=0;
    facing=1;
    shadow=1;
    private start(name:string,now:number){this.transition=name;this.since=now;}
    /** Read after update(unit, actions, front, ...): sheet and frame are a pair. */
    update(u:Unit,set:Poses,front:Front,now:number,distance:number,dx:number,dy:number,
           prep:number,age:number,hurt:number,quiet:boolean,returning?:boolean,hop?:Hop|null):void{
        const id=u.type,was=this.was,sp=set.special;
        const alt=u.shifted||u.iceArmor;
        const attack=(alt&&set.altAttack)||set.attack;
        if(was?.downed&&!u.downed)this.start('rise',now);
        else if(was?.dashing&&!u.dashing)this.start('plant',now);
        else if(was?.curtainLayers&&!u.curtainLayers)this.start('break',now);
        else if(was?.accelerating&&!u.accelerating)this.start('slow',now);
        else if(was?.frozen&&!u.frozen)this.start('thaw',now);
        else if(was&&was.iceArmor!==u.iceArmor)this.start('armor',now);
        if(dy>.001&&!u.frozen)this.start('push',now);
        // Same-tick redraws (summon, resize) must not drop a moving actor
        // back to a stationary reaction. Advance from projected displacement.
        if(dy<-.001||Math.abs(dx)>.001)this.movedAt=now;
        this.was=u;
        const time=now-this.since,change=this.transition;
        if(!u.frozen){
            if(hop)this.walk=0;
            else this.walk=(this.walk+distance/front.stride)%1;
            if(Math.abs(dx)>.001)this.boundSide=Math.sign(dx);
        }
        const start=alt&&front.alt!==undefined?front.alt:front.start;
        const step=start+Math.round(this.walk*front.count)%front.count;
        const previous=this.sheet;
        let frame:number;
        this.sheet=set.sheet;
        this.lift=0;
        this.lean=0;
        this.facing=1;
        this.shadow=1;
        if(id==='weaver'&&!u.downed&&prep<0&&(hop||this.movedAt===now||u.frozen&&previous===front.sheet)){
            // While drawn toward a pet the core follows its target directly.
            // Use distance for those short bounds, without modifying the path.
            const ground=hop?hop.grounded:false;
            const t=hop?hop.phase:this.walk;
            // Straight returns after knockback have no lateral component.
            // Retain the profile and leg cycle without inventing sideways motion.
            const side=hop?(hop.side||this.landingSide||this.boundSide||1):(this.boundSide||1);
            const arc=ground?0:4*t*(1-t);
            const amplitude=hop?Math.min(1,hop.length/3):.65;
            this.sheet=front.sheet;
            // D363. A new ground segment already names the NEXT landing.
            // Keep the incoming profile for contact, turn through the frontal
            // drawing, then load towards the selected side before takeoff.
            const pose=Math.min(7,Math.floor(t*8));
            if(!ground)this.landingSide=side;
            const face=ground&&pose<3?this.landingSide:ground&&pose===3?0:side;
            this.facing=face||1;
            this.frame=start+(!face?3:ground?pose:8+pose);
            this.lift=arc*amplitude*(quiet?5:15);
            // Pitch, tucked paws and ear follow-through are in the drawings.
            this.shadow=1-.36*arc*amplitude;
            return;
        }
        if(u.downed)frame=sp[1];
        else if(id==='magma_frost'&&u.superArmor)frame=sp[1];
        else if(u.frozen){
            if(id==='stubborn'||id==='frost_shell')frame=sp[id==='stubborn'?0:2];
            else if(!was||previous===front.sheet){
                // Keep the exact stride while world-time shifts its palette.
                this.sheet=front.sheet;frame=step;
            }else{
                frame=this.frame;
                if(id==='shifter'&&u.shifted&&!was.shifted){
                    const index=set.attack.indexOf(frame);
                    if(index>=0)frame=attack[index];
                }
            }
        }else if(u.dashWarning)frame=sp[0];
        else if(u.healing)frame=sp[0];
        else if(id==='siege'&&u.superArmor)frame=sp[1];
        else if(prep>=0)frame=id==='siege'&&prep>.3?sp[0]:attack[prep<.42?0:1];
        else if(this.movedAt===now||u.dashing||(u.accelerating&&age>=.29&&change!=='push')){
            this.sheet=front.sheet;frame=step;
            // A stationary recovery is spent once travel resumes. Otherwise a
            // display sample between physics ticks can flash the old pose.
            if(this.movedAt===now)this.transition='';
        }
        else if(age<.29)frame=attack[age<.13?2:3];
        else if(u.exposed)frame=sp[0];
        else if(id==='tide_thunder'&&returning===false)frame=sp[1];
        else if(change==='rise'&&time<.44)frame=sp[2];
        else if(change==='break'&&time<.24)frame=sp[0];
        else if(change==='plant'&&time<.2)frame=sp[2];
        else if(change==='armor'&&time<.38)frame=sp[u.iceArmor?2:0];
        else if(change==='thaw'&&time<.32&&id==='stubborn')frame=sp[time<.16?1:2];
        else if(change==='push'&&time<.22&&id==='steady')frame=sp[time<.1?1:0];
        else if(change==='push'&&time<.2&&id==='recoil')frame=sp[0];
        else if(change==='slow'&&time<.2)frame=sp[2];
        else if(id==='frost_shell'&&change==='push'&&time<.22)frame=sp[time<.1?0:1];
        else if(id==='thunder_mark'&&hurt<.13)frame=sp[0];
        else {this.sheet=front.sheet;frame=id==='weaver'?start+3:step;}
        this.frame=frame;
    }
}
