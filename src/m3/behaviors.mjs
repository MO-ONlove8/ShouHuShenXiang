// D245–263, D320, D339. The ActorSystem owns these fields and snapshots them.
// Clocks: actor.clock excludes freeze. World time drives shift, exposure and recoil.
// Navigation: ordinary → dash warning → dash travel → ordinary. Pet claim and
// accepted displacement cancel travel. Weavers reconnect only to forward points.
// Armor: hot → neutral → cold → neutral, same lengths each cycle.
// Healer: awaiting eligible target → casting → cooldown/exhausted. Only S5 heals.
const range=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const active=e=>e.alive&&!e.downed;
const due=(time,now)=>time<=now+1e-10;

// FR-289. Wide hops cover a longer diagonal at the same forward cadence.
// Pet pursuit still uses the ordinary speed. Older rules have a single speed.
const hopSpeed=spec=>spec.hop_speed??spec.speed;

// Choose legal landings once, outside the shared card/ability streams.
// Birth order is stable across restores and runs with different session IDs.
function hopRoute(system,e,spec,SeededRng){
    const {min_x,max_x,wall_y}=system.config.world;
    const {zigzag_forward:forward,zigzag_side:side,hop_max_streak:limit,hop_ground_ratio:rest}=spec;
    if(!(forward>0&&side>0&&side*2<=max_x-min_x&&rest>0&&rest<1&&
        Number.isSafeInteger(limit)&&limit>0&&spec.speed>0&&
        Number.isFinite(hopSpeed(spec))&&hopSpeed(spec)>0))throw RangeError('Invalid hop settings');
    const seed=(system.hopSeed^0x484f5053^Math.imul(e.birthOrder+1,0x9e3779b1))>>>0;
    const rng=new SeededRng({seed});
    e.path=[];e.waypoint=0;e.hop=null;
    let {x,y}=e.position,last=0,streak=0;
    while(y>wall_y){
        const dy=Math.min(y-wall_y,forward),dx=side*dy/forward;
        let dir=rng.next()<.5?-1:1;
        if(streak>=limit&&dir===last)dir=-last;
        if(x+dir*dx<min_x||x+dir*dx>max_x)dir=-dir;
        streak=dir===last?streak+1:1;
        last=dir;x+=dir*dx;y-=dy;
        e.path.push({x,y});
    }
}

// S7 prepare → S1 lift → S1 land. Freeze holds the action clock and movement.
// Claim/displacement cancels the hop, not the precomputed remaining route.
function prepareHop(system,e,spec){
    if(e.hop||e.ownerPetId!==null||!system._wallDistance(e))return;
    const p=e.position;
    while(e.waypoint<e.path.length&&e.path[e.waypoint].y>=p.y)e.waypoint++;
    const dest=e.path[e.waypoint]??{x:p.x,y:system.config.world.wall_y};
    // Break a long reconnect into smaller collinear hops. Never skip travel.
    // An off-grid spawn can place a full hop a few ulps above one.
    const stride=Math.hypot(spec.zigzag_side,spec.zigzag_forward);
    const spans=Math.max(range(dest,p)/stride,(p.y-dest.y)/spec.zigzag_forward);
    const count=Math.max(1,Math.ceil(spans-1e-10));
    const goal=count<=1?dest:{x:p.x+(dest.x-p.x)/count,y:p.y+(dest.y-p.y)/count};
    // A push can leave a nearly vertical return. Limit forward progress so
    // the extra speed reserved for wide hops never erases the push.
    const length=range(p,goal),duration=spans*stride/(count*hopSpeed(spec));
    const rest=duration*spec.hop_ground_ratio;
    e.hop={grounded:true,phase:0,side:Math.sign(goal.x-p.x),goal,length,rest,
        airSpeed:length/(duration-rest),until:e.clock+rest};
    system._motionRevision++;
}

/** Derive progress from collision coordinates so slowing and freezing cannot drift. */
export function syncHop(e){
    const h=e.hop;
    const left=h.grounded?(h.until-e.clock)/h.rest:range(e.position,h.goal)/h.length;
    h.phase=Math.max(0,Math.min(1,1-left));
}

/** Configure per-spawn markers. All balance numbers come from m3_campaign.json. */
export function setupBehavior(system,e,spec,SeededRng){
    if(spec.dash_range)e.dashReady=spec.dash_cooldown??0;
    if(spec.armor_duration){
        e.armorFlip=false;
        e.turning=false;
        e.armorAt=spec.armor_duration;
    }
    if(spec.expose_duration)e.returning=system._wallDistance(e)>spec.wall_stop;
    if(spec.heal_start){
        e.healAt=spec.heal_start;
        e.healsLeft=spec.heal_uses;
    }
    if(spec.zigzag_forward)hopRoute(system,e,spec,SeededRng);
}

/** S1. Explicit state boundaries precede same-tick hits and enemy attacks. */
export function boundary(system,e,spec,now,events){
    if(!spec.shift_time&&!spec.armor_duration&&!spec.expose_duration&&!e.path&&!e.dash)return;
    const phase=value=>{
        system._motionRevision++;
        events.push(system._event('enemy-phase',{enemyId:e.id,phase:value},now));
    };
    if(spec.shift_time&&!e.shifted&&due(e.bornAt+spec.shift_time,now)){
        e.shifted=true;
        phase('flame');
    }
    if(spec.armor_duration&&due(e.armorAt,e.clock)){
        e.turning=!e.turning;
        if(e.turning)e.windup=null;
        else e.armorFlip=!e.armorFlip;
        e.armorAt+=e.turning?spec.armor_turn:spec.armor_duration;
        phase(e.turning?'turn':e.armorFlip?'cold':'hot');
    }
    if(spec.expose_duration){
        const d=system._wallDistance(e);
        if(!e.returning&&d>spec.wall_range){
            e.windup=null;
            e.returning=true;
            phase('return');
        }else if(e.returning&&d<=spec.wall_stop){
            e.returning=false;
            phase('ready');
        }
    }
    if(e.hop){
        if(e.position.y<=e.hop.goal.y){
            e.hop=null;
            if(e.path[e.waypoint]?.y>=e.position.y)e.waypoint++;
            phase('land');
        }else if(e.hop.grounded&&due(e.hop.until,e.clock)){
            e.hop.grounded=false;e.hop.phase=0;
            phase('hop');
        }
    }
    if(e.dash?.warning&&due(e.dash.until,e.clock)){
        e.dash.warning=false;
        phase('dash');
    }
    if(e.dash&&!e.dash.warning&&e.position.y<=e.dash.end){
        e.dash=null;
        phase('walk');
    }
}

/** Queue exact boundaries so no movement segment spans an AI transition. */
export function planBehavior(system,e,spec,now,controlState,add){
    const at=clock=>add(system._clockTime(e,clock,now,controlState));
    if(e.hop?.grounded)at(e.hop.until);
    if(e.armorAt)at(e.armorAt);
    if(e.windup&&spec.armor_final&&!due(e.windup.due-spec.armor_final,e.clock))at(e.windup.due-spec.armor_final);
    if(e.dash?.warning)at(e.dash.until);
    if(e.dashReady!=null&&!due(e.dashReady,e.clock))at(e.dashReady);
    if(e.recoilUntil>now)add(e.recoilUntil);
    if(e.exposedUntil>now)add(e.exposedUntil);
    if(spec.shift_time&&!e.shifted){
        const end=e.bornAt+spec.shift_time,warning=end-spec.shift_warning;
        add(warning>now?warning:end);
    }
    if(e.healCast)at(e.healCast.until);
    else if(e.healsLeft&&!due(e.healAt,e.clock))at(e.healAt);
}

export function hasArmor(e,spec){
    return Boolean(e?.turning||(e?.windup&&spec.armor_final&&due(e.windup.due-spec.armor_final,e.clock)));
}

/** One independent copy of resistances per hit, never mutate table values. */
export function describeBehavior(target,actor,spec,enemies,now){
    if(!actor)return target;
    if(spec.freeze_factor)target.freezeFactor=spec.freeze_factor;
    if(hasArmor(actor,spec))target.superArmor=true;
    if(actor.shifted)target.resistances={...enemies[spec.shift_target].resistances};
    else if(spec.shift_time&&now>=actor.bornAt+spec.shift_time-spec.shift_warning)target.shiftWarning=true;
    if(spec.armor_duration){
        const r=target.resistances;
        r.fire=actor.turning?spec.armor_normal:actor.armorFlip?spec.armor_low:spec.armor_high;
        r.ice=actor.turning?spec.armor_normal:actor.armorFlip?spec.armor_high:spec.armor_low;
    }
    if(actor.exposedUntil>now){
        for(const key of Object.keys(target.resistances))target.resistances[key]=spec.expose_resist;
    }
    return target;
}

/** Return a piecewise linear interval or let the normal pursuit solver handle it. */
export function movement(system,e,spec,now,speed,slow){
    let goal;
    if(e.dash){
        goal={x:e.position.x,y:e.dash.end};
        speed=spec.dash_speed*(1-slow);
    }else if(e.path){
        if(!e.hop||e.hop.grounded)return {velocity:{x:0,y:0},target:null,until:Infinity};
        goal=e.hop.goal;
        speed=(e.hop.airSpeed??hopSpeed(spec)/(1-spec.hop_ground_ratio))*(1-slow);
    }else if(spec.dash_once&&e.dashReady!=null&&system._wallDistance(e)>spec.dash_max){
        goal={x:e.position.x,y:system.config.world.wall_y+spec.dash_max};
    }
    if(!goal||goal.y>=e.position.y||speed===0)return null;
    const length=range(goal,e.position);
    return {velocity:{x:(goal.x-e.position.x)*speed/length,y:(goal.y-e.position.y)*speed/length},
        target:null,until:now+length/speed,goal};
}

/** New S7 action starts. Healing has priority over a normal windup. */
export function startBehavior(system,e,spec,now,controlState){
    if(e.windup||e.dash||e.healCast||system._forcedMotion(e,now)||now<system._control(e.id,controlState).freezeUntil)return;
    if(e.path)prepareHop(system,e,spec);
    if(e.dashReady!=null&&due(e.dashReady,e.clock)&&e.ownerPetId===null){
        const d=system._wallDistance(e);
        if(d>spec.dash_min&&d<=(spec.dash_max??Infinity)){
            e.dash={warning:true,until:e.clock+spec.dash_windup,end:Math.max(system.config.world.wall_y,e.position.y-spec.dash_range)};
            e.dashReady=spec.dash_once?null:e.clock+spec.dash_cooldown;
            system._motionRevision++;
        }
    }
    if(!e.healsLeft||!due(e.healAt,e.clock))return;
    const targets=system.lastTargets.filter(t=>active(t)&&!t.boss&&t.type!=='healer'&&
        t.hp<t.maxHp&&(t.healed??0)<spec.heal_limit&&range(e.position,t.position)<=spec.heal_range);
    if(!targets.length)return;
    targets.sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp||
        range(e.position,a.position)-range(e.position,b.position)||a.birthOrder-b.birthOrder);
    e.healCast={until:e.clock+spec.heal_windup,targets:targets.slice(0,spec.heal_targets).map(t=>[t.originalId,t.lifeSegmentId])};
    e.healsLeft--;e.healAt=e.clock+spec.heal_cooldown;
    system._motionRevision++;
}

/** S5 after player actions. The ledger checks HP and global receiver cap per slot. */
export function finishHealing(system,now,controlState,heal){
    const events=[];
    for(const e of system._orderedEnemies()){
        if(!e.alive||!e.healCast||!due(e.healCast.until,e.clock)||now<system._control(e.id,controlState).freezeUntil)continue;
        const spec=system.config.enemies[e.type];
        const cast=e.healCast;
        e.healCast=null;
        system._motionRevision++;
        for(const [id,life] of cast.targets){
            const t=system._target(id);
            if(!t||!active(t)||t.lifeSegmentId!==life||range(e.position,t.position)>spec.heal_range)continue;
            const amount=heal(id,life,spec.heal_amount,spec.heal_limit);
            if(amount>0)events.push(system._event('heal',{enemyId:e.id,targetId:id,amount},now));
        }
    }
    return events;
}

/** Called only when wall/bounds checks have proved an actual displacement. */
export function interrupt(e,spec,now,pull,vector){
    if(e.hop)e.hop=null;
    if(e.dash)e.dash=null;
    if(e.healCast)e.healCast=null;
    if(spec.interruptible)e.windup=null;
    if(!pull&&vector.y>0&&spec.recoil_bonus&&due(e.recoilReady??0,now)){
        e.recoilUntil=now+spec.recoil_duration;
        e.recoilReady=now+spec.recoil_cooldown;
    }
}
