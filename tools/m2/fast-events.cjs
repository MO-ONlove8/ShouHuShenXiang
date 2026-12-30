// M4-10: client-only path prediction. Apply after target-views, e.g. fastEvents(file, source).
// Rule inputs, the independent replay implementation and public prediction rows stay unchanged.
const assert=require('node:assert/strict');

module.exports=function fastEvents(file,source){
    function swap(before,after){
        assert.equal(source.split(before).length,2,file+' missing or ambiguous: '+before);
        source=source.replace(before,()=>after);
    }
    if(file==='core/elements.mjs'){
        swap('  motionAt(originalId, at = this.#now) {',`  hasMotionState(id) {
    const record=this.#records.get(id);
    return !!(record?.freeze || record?.slow);
  }
  motionAt(originalId, at = this.#now) {`);
    }
    if(file==='core/projectiles.mjs'){
        // Keep the full history for ids, get(), historical boundaries and saves. A hit can
        // redirect at the same timestamp. Retire references only after time passes it.
        swap('  #items = new Map();','  #items = new Map();\n  #pending = new Set();');
        const insert='this.#items.set(item.id, item);';
        assert.equal(source.split(insert).length,3);
        source=source.replaceAll(insert,insert+' this.#pending.add(item);');
        swap('field.#items.set(data.id, clone(data));',`const item=clone(data);
      field.#items.set(data.id,item);
      if(item.endedAt===null || item.endedAt>=field.#now) field.#pending.add(item);`);
        swap('return [...this.#items.values()].some(item => item.endedAt === null);',
             'for(const item of this.#pending) if(item.endedAt===null)return true; return false;');
        swap("return [...this.#items.values()].some(item => item.endReason === 'boundary' && item.endedAt === at);",
             "for(const item of at===this.#now?this.#pending:this.#items.values()) if(item.endReason==='boundary' && item.endedAt===at)return true; return false;");
        swap('this.#items.forEach(p=>{if(p.endedAt===null)out.push(clone(p));});',
             'this.#pending.forEach(p=>{if(p.endedAt===null)out.push(clone(p));});');
        swap('for (const item of this.#items.values()) {\n      if (item.endedAt !== null || item.bornAt > at) continue;',
             `for (const item of this.#pending) {
      if(item.endedAt!==null && item.endedAt<at){this.#pending.delete(item);continue;}
      if (item.endedAt !== null || item.bornAt > at) continue;`);
        swap('for (const item of this.#items.values()) {','for (const item of this.#pending) {');
    }
    if(file==='core/synergies.mjs'){
        // The contact interval must begin strictly before both lifetimes end.
        for(const kind of ['fire_dragon','vortex']){
            const check="item.kind === '"+kind+"' && item.";
            swap(check, "item.kind === '"+kind+"' && item.endAt > from && item.");
        }
    }
    if(file==='core/actors.mjs'){
        source="export const neutralMotion=Symbol('neutralMotion');\n"+source;
        // Never skip an initial observation or the transition back to neutral.
        swap('      const observed = this._control(enemy.id), previous = this.observedControls.get(enemy.id);',`      const previous=this.observedControls.get(enemy.id);
      if (!enemy.alive && previous?.freezeUntil===0 && previous.slow===0 &&
          typeof this.lastControl==='function' && this.lastControl[neutralMotion]?.(enemy.id)) continue;
      const observed=this._control(enemy.id);`);
        swap('    const current = new Map(targets.map(target => [idOf(target), target]));',`    const current = new Map();
    for(const target of targets) current.set(idOf(target),target);`);
        swap('      const target = current.get(enemy.id);',`      if (!enemy.alive) continue;
      const target = current.get(enemy.id);`);
        // _clamp returns plain x/y pairs. Ledger coordinates must remain detached.
        swap('if (target && enemy.alive) target.position = copy(enemy.position);',
             `if (target && enemy.alive) {
        const p=enemy.position, keys=Object.keys(p);
        target.position=keys.length===2 && keys[0]==='x' && keys[1]==='y' &&
          typeof p.x==='number' && typeof p.y==='number' ? {x:p.x,y:p.y} : copy(p);
      }`);
        swap('    for (const enemy of this.enemies.values()) map.set(enemy.id, this._motion(enemy, now, controlState));',`    const stationary={velocity:{x:0,y:0},until:Infinity,target:null,radius:null};
    for (const enemy of this.enemies.values()) map.set(enemy.id, enemy.alive ? this._motion(enemy, now, controlState) : stationary);`);
        // Use insertion order when already sorted. Re-read object identity for restores/replacements.
        for(const [name,field] of [['Enemies','enemies'],['Pets','pets']]){
            swap(`  _ordered${name}() { return [...this.${field}.values()].sort((a, b) => a.birthOrder - b.birthOrder); }`,`  _ordered${name}() {
    const rows=Array.from(this.${field}.values());
    for(let i=1;i<rows.length;i++) if(rows[i-1].birthOrder>rows[i].birthOrder){
      rows.sort((a,b)=>a.birthOrder-b.birthOrder);break;
    }
    return rows;
  }`);
        }
        // Planning has already synchronized targets and computed the velocities for this
        // timestamp. Keep them only within this synchronous plan, never across an event.
        swap('    return this._orderedEnemies().some(enemy => enemy.alive',`    const pets=this._orderedPets().filter(p=>this._petValid(p,now));
    if(!pets.length)return false;
    return this._orderedEnemies().some(enemy => enemy.alive`);
        swap('this._orderedPets().some(pet => this._petValid(pet, now) &&','pets.some(pet =>');
        swap('    const enemies = this._orderedEnemies().filter(enemy => enemy.alive && enemy.ownerPetId',`    const pets=this._orderedPets().filter(p=>this._petValid(p,now));
    if(!pets.length)return events;
    const enemies = this._orderedEnemies().filter(enemy => enemy.alive && enemy.ownerPetId`);
        swap('const available = this._orderedPets().filter(pet => this._petValid(pet, now)\n        &&','const available = pets.filter(pet =>');
        swap('nextEventTime(now = this.now, options = {}) {','nextEventTime(now = this.now, options = {}, plan) {');
        swap('const times = [], motions = this._motions(now, context.controlState);',
             'const times = [], motions = this._motions(now, context.controlState);\n    if(plan && now===this.now)plan.motions=motions;');
        swap('motions = this._motions(this.now, context.controlState);','motions = context.motions ?? this._motions(this.now, context.controlState);');
        // CombatRuntime consumes the mutated actors, not the optional detached position list.
        swap('  advanceTo(now, options = {}) {','  advanceTo(now, options = {}, project = true) {');
        swap('    return this.positions();','    if(project)return this.positions();');
        // The runtime needs the endpoints by id. Expose the same ephemeral Map internally,
        // avoiding the map -> array of rows -> array of pairs -> map round trip.
        swap(`    const updates = view._endpoints(to, {controlState: options.controlState ?? this.lastControl});
    return [...this.enemies.keys()].map(id => ({id, position: updates.get(id)}));`,
            `    return view._endpoints(to, {controlState: options.controlState ?? this.lastControl});`);
        swap('  predictPositions(to, options = {}) {',`  predictPositions(to, options = {}) {
    const updates=this._predictionEndpoints(to,options);
    return [...this.enemies.keys()].map(id => ({id, position: updates.get(id)}));
  }
  _predictionEndpoints(to, options) {`);
    }
    if(file==='core/combat.mjs'){
        swap("import { ActorSystem } from './actors.mjs';","import { ActorSystem, neutralMotion } from './actors.mjs';");
        swap('this.actors.advanceTo(time, {targets, controlState: this.#controls()});',
             'this.actors.advanceTo(time, {targets, controlState: this.#controls()}, false);');
        swap('const actorNext = this.actors.nextEventTime(now, {targets: this.activeTargets, controlState: this.#controls()});',
             'const plan={},actorNext = this.actors.nextEventTime(now, {targets: this.activeTargets, controlState: this.#controls()}, plan);');
        swap('targets: this.#paths(horizon)','targets: this.#paths(horizon,plan)');
        swap('  #paths(to) {','  #paths(to,plan) {');
        swap('    const cache = new Map();\n    return id => {','    const cache = new Map();\n    const read = id => {');
        swap('      cache.set(id, value);\n      return value;\n    };',`      cache.set(id, value);
      return value;
    };
    read[neutralMotion]=id=>!this.#ground?.zone && !this.elements.hasMotionState(id);
    return read;`);
        // This getter returned detached records. Neither projectile query mutates the
        // coordinates, nor does it keep those records across a movement or an event.
        // Keep full rows while computing motion, then project only the sweep/lock fields.
        // Endpoints for pets were never part of predictPositions, hence the has() check.
        swap(`    const predicted = new Map(this.actors.predictPositions(to, {targets, controlState: this.#controls()}).map(row => [row.id, row.position]));
    return targets.map(target => ({...target, start: copy(target.position), end: copy(predicted.get(target.originalId) ?? target.position)}));`,
            `    const actors=this.actors,predicted=plan?.motions ? actors._endpoints(to,plan)
      : actors._predictionEndpoints(to,{targets,controlState:this.#controls()});
    for(let i=0;i<targets.length;i++){
      const t=targets[i],id=t.originalId;
      const end=actors.enemies.has(id)?predicted.get(id):undefined;
      targets[i]={originalId:id,lifeSegmentId:t.lifeSegmentId,birthOrder:t.birthOrder,
        alive:t.alive,attackable:t.attackable,inBattlefield:t.inBattlefield,downed:t.downed,
        start:t.position,end:end??t.position};
    }
    return targets;`);
    }
    return source;
};
