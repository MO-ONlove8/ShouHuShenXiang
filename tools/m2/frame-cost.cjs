// M4-11. Optimize the client projection and predictors, leaving the replay oracle unchanged.
const assert=require('node:assert/strict');
module.exports=function frameCost(file,source){
    function swap(from,to){
        assert.equal(source.split(from).length,2,file+' missing or ambiguous: '+from);
        source=source.replace(from,()=>to);
    }
    if(file==='core/abilities.mjs'){
        // beforeEvent already advanced these clocks. Only an off-time preview needs a clone.
        swap('const preview = ReadinessSlot.restore(clock.snapshot()).advanceTo(now);',
             'const preview = clock.now===now ? clock : ReadinessSlot.restore(clock.snapshot()).advanceTo(now);');
    }
    if(file==='core/elements.mjs'){
        swap('  hasMotionState(id) {','  get motionEpoch(){return this.#revision;}\n  hasMotionState(id) {');
        swap(`    const times = [...this.#records.values()].flatMap((record) => ['attachment', ...STATUS_KINDS, 'freezeProtection'].flatMap((kind) => record[kind] ? [record[kind].expiresAt] : []));
    return times.length ? Math.min(...times) : null;`,`    let next=null;
    for(const record of this.#records.values()){
      for(const kind of expiryKinds){
        const entry=record[kind];
        if(entry && (next===null || entry.expiresAt<next))next=entry.expiresAt;
      }
    }
    return next;`);
        source+="\nconst expiryKinds=['attachment', ...STATUS_KINDS, 'freezeProtection'];\n";
    }
    if(file==='core/combat.mjs'){
        // Control samples depend on the exact combat clock and ElementState revision.
        // P10 also uses current coordinates. Never reuse a reader in or across a zone.
        swap('  #controls() {',`  #motionSample;
  #controls() {
    const state=this.elements,epoch=state.motionEpoch,time=this.#now;
    const sample=this.#motionSample;
    if(this.#ground?.zone)this.#motionSample=undefined;
    else if(sample && sample.time===time && sample.state===state && sample.epoch===epoch)return sample.read;`);
        swap('    return read;','    if(!this.#ground?.zone)this.#motionSample={time,state,epoch,read};\n    return read;');
        // Sweep and motion queries only read ledger fields. Keep full combat rows for
        // healing and enemy skills, which also inspect the type and boss flags.
        swap('  #paths(to,plan) {\n    const targets = this.activeTargets;',
             '  #paths(to,plan) {\n    const targets = this.session.activeTargets;');
        swap('actorNext = this.actors.nextEventTime(now, {targets: this.activeTargets,',
             'actorNext = this.actors.nextEventTime(now, {targets: this.session.activeTargets,');
        swap('const events = this.actors.collectEvents(this.now, {targets: this.activeTargets,',
             `const targets=(phase==='enemy-start'||phase==='heal')?this.activeTargets:this.session.activeTargets;
    const events = this.actors.collectEvents(this.now, {targets,`);
    }
    if(file==='core/actors.mjs'){
        swap('    if (controlState !== undefined) this.lastControl = controlState;',`    if (controlState !== undefined) this.lastControl = controlState;
    const reader=typeof controlState==='function' && controlState[neutralMotion] ? controlState : null;
    if(reader && reader===this._sampledReader && this.enemies===this._sampledEnemies &&
        this.enemies.size===this._sampledSize && this._motionRevision===this._sampledRevision)
      return {targets:this.lastTargets,controlState:this.lastControl};
    this._sampledReader=null;`);
        swap('    return {targets: this.lastTargets, controlState: this.lastControl};',`    this._sampledReader=reader;
    this._sampledEnemies=this.enemies;
    this._sampledSize=this.enemies.size;
    this._sampledRevision=this._motionRevision;
    return {targets: this.lastTargets, controlState: this.lastControl};`);
        swap('  _forcedMotion(actor, now) {','  _forcedMotion(actor, now) {\n    if(!actor.displacements.length)return null;');
        // The former spread generates expensive own-property helpers on ES2017.
        swap('return {...zero, velocity: {x: 0, y: -speed}, target:',
             'return {velocity: {x: 0, y: -speed}, until: Infinity, target:');
        // Filter out stationary dead actors in movement maps. Full endpoints are
        // still projected for public prediction, saving and actual advancement.
        swap(`    const stationary={velocity:{x:0,y:0},until:Infinity,target:null,radius:null};
    for (const enemy of this.enemies.values()) map.set(enemy.id, enemy.alive ? this._motion(enemy, now, controlState) : stationary);`,
             '    for (const enemy of this.enemies.values()) if(enemy.alive)map.set(enemy.id,this._motion(enemy,now,controlState));');
        swap('      const motion = motions.get(actor.id), v = motion.velocity;',`      const motion=motions.get(actor.id);
      if(!motion){updates.set(actor.id,this._clamp(actor.position));continue;}
      const v=motion.velocity;`);
        swap('      const motion = motions.get(actor.id);\n      add(motion.until);',
             '      const motion = motions.get(actor.id);\n      if(!motion)continue;\n      add(motion.until);');
    }
    return source;
};
