// M5-06 · apply after frame-cost.cjs, only on the client.
// design/combat-execution-rules.md G1–G2 and design/quick-specs/m506-integrated.md.
const assert=require('node:assert/strict');

module.exports=function activeActors(file,source){
    function swap(before,after,count=1){
        assert.equal(source.split(before).length-1,count,file+' drift: '+before);
        source=source.replaceAll(before,()=>after);
    }

    if(file==='adapter/engine.mjs'){
        // Release the previous battle's health and effect histories on successful exit.
        const home='this.runId=null;this.generation++;this.market?.returnHome();';
        swap(home,'this.projection=new BattleProjection();'+home);
    }
    if(file==='core/combat.mjs'){
        // Speculation reads a plan. A real step shares its corrected endpoints with
        // actors.advanceTo. The field consumes the paths before resolving any hits.
        swap(`  #paths(to,plan) {
    const targets = this.session.activeTargets;
    const actors=this.actors,predicted=plan?.motions ? actors._endpoints(to,plan)
      : actors._predictionEndpoints(to,{targets,controlState:this.#controls()});`,
             `  #paths(to,plan,step) {
    const targets = step ? step.targets.slice() : this.session.activeTargets;
    const actors=this.actors,predicted=plan?.motions ? actors._endpoints(to,plan,true)
      : actors._predictionEndpoints(to,step ?? {targets,controlState:this.#controls()});
    if(step)step.endpoints=predicted;`);
        // Inert actors skipped by speculative paths still have their clamped positions.
        swap('const end=actors.enemies.has(id)?predicted.get(id):undefined;',`const actor=actors.enemies.get(id);
      const end=actor?(predicted.get(id)??actors._clamp(actor.position)):undefined;`);
        swap(`    if (this.field.hasActive) {
      const paths = this.#paths(time);
      this.field.advanceTo(time, {targets: paths});
    } else this.field.advanceTo(time, {targets: []});
    const targets = this.activeTargets;
    this.actors.advanceTo(time, {targets, controlState: this.#controls()}, false);`,
             `    const targets=this.activeTargets, step={targets,controlState:this.#controls()};
    if (this.field.hasActive) {
      const paths = this.#paths(time,undefined,step);
      this.field.advanceTo(time, {targets: paths});
    } else this.field.advanceTo(time, {targets: []});
    this.actors.advanceTo(time,step,false,step.endpoints);`);
    }
    if(file!=='core/actors.mjs')return source;

    // Only memoize membership for game-owned maps. Replacement under the same id
    // invalidates references even if the actor count and motion revision agree.
    source+=`
const memberships=new WeakMap();
class EnemyIndex extends Map {
  set(id,actor){memberships.delete(this);return super.set(id,actor);}
  delete(id){memberships.delete(this);return super.delete(id);}
  clear(){memberships.delete(this);super.clear();}
}
`;
    swap('this.enemies = new Map();','this.enemies = new EnemyIndex();');
    swap('system.enemies = new Map(state.enemies.map','system.enemies = new EnemyIndex(state.enemies.map');
    for(const change of ['enemy.alive=true;','enemy.alive = false;'])
        swap(change,'memberships.delete(this.enemies); '+change);
    swap('  _orderedEnemies() {',`  _living(){
    const map=this.enemies,rows=memberships.get(map);
    if(rows)return rows;
    const active=[];
    let sorted=true;
    for(const enemy of map.values())if(enemy.alive){
      if(active.length&&active[active.length-1].birthOrder>enemy.birthOrder)sorted=false;
      active.push(enemy);
    }
    const result={active,ordered:sorted?active:active.slice().sort((a,b)=>a.birthOrder-b.birthOrder)};
    if(map instanceof EnemyIndex)memberships.set(map,result);
    return result;
  }
  _orderedEnemies() {`);

    // A valid non-boss lock wins immediately. Preserve the original boss switching,
    // windup, distance and birth order rules for every other case.
    swap('    const legal = this._orderedEnemies().filter(enemy => this._validEnemy(enemy.id));',
         `    var locked=this.enemies.get(pet.targetId);
    if(locked&&locked.alive&&locked.lifeSegmentId===pet.targetLifeSegmentId&&!this.config.enemies[locked.type].boss&&this._validEnemy(locked.id))return locked;
    const legal = this._living().ordered.filter(enemy => this._validEnemy(enemy.id));`);

    // Death during _sync invalidates the next lookup, leaving this iteration intact.
    // Keep the full _claim pass that releases dead enemies' pet ownership.
    swap('for (const enemy of this.enemies.values()) {\n      if (!enemy.alive) continue;\n      const target = current.get(enemy.id);',
         'for (const enemy of this._living().active) {\n      const target = current.get(enemy.id);');
    swap('for (const enemy of this._orderedEnemies()) {\n      if (!enemy.alive) continue;',
         'for (const enemy of this._living().ordered) {',3);
    swap('this._orderedEnemies().some(enemy => enemy.alive &&','this._living().ordered.some(enemy =>');
    swap('this._orderedEnemies().filter(enemy => enemy.alive &&','this._living().ordered.filter(enemy =>');
    swap('for (const enemy of this.enemies.values()) if(enemy.alive)map.set','for (const enemy of this._living().active)map.set');
    swap('for (const enemy of this.enemies.values()) {\n      if (!enemy.alive) continue;\n      const spec = this.config.enemies[enemy.type], control',
         'for (const enemy of this._living().active) {\n      const spec = this.config.enemies[enemy.type], control');
    swap('for (const enemy of this.enemies.values()) if (enemy.alive && this._petValid','for (const enemy of this._living().active) if (this._petValid');
    swap('for (const enemy of this.enemies.values()) {\n      if (!enemy.alive || enemy.ownerPetId !== null',
         'for (const enemy of this._living().active) {\n      if (enemy.ownerPetId !== null');

    // Prediction is read-only. Detach the enemy map only if a death must be
    // masked before _sync. The detached map has no shared membership index.
    swap(`    const liveIds = new Set(view.lastTargets.filter(live).map(idOf));
    view.enemies = new Map();
    for (const [id, enemy] of this.enemies) {
      view.enemies.set(id, enemy.alive && !liveIds.has(id) ? {...enemy, alive: false} : enemy);
    }`,
         `    const liveIds=new Set();
    for(const target of view.lastTargets)if(live(target))liveIds.add(idOf(target));
    view.enemies=this.enemies;
    for(const enemy of this._living().active){
      if(liveIds.has(enemy.id))continue;
      if(view.enemies===this.enemies)view.enemies=new Map(this.enemies);
      view.enemies.set(enemy.id,{...enemy,alive:false});
    }`);
    // Public predictions and real movement include downed and dead actors.
    swap('_endpoints(now, context) {','_endpoints(now, context,pathsOnly=false) {');
    const loop='for (const actor of [...this.enemies.values(), ...this.pets.values()]) {\n      ';
    swap(loop+'const motion=motions.get(actor.id);',
         'for(const group of [pathsOnly?this._living().active:this.enemies,this.pets])for(const actor of group.values()){\n      const motion=motions.get(actor.id);');
    swap(loop+'const motion = motions.get(actor.id);',
         'for(const group of [this._living().active,this.pets])for(const actor of group.values()){\n      const motion = motions.get(actor.id);');
    swap('  advanceTo(now, options = {}, project = true) {',
         '  advanceTo(now, options = {}, project = true, endpoints) {');
    swap('    const dt = now - this.now, updates = this._endpoints(now, context);',
         '    const dt = now - this.now, updates = endpoints ?? this._endpoints(now, context);');
    // Keep ordered span arithmetic for ongoing and historical freezes.
    swap(`        const action = this._clockAfter(enemy, now, this._control(enemy.id, context.controlState));
        enemy.clock = action.clock; enemy.freezeSpans = action.spans;`,
         `        const control=this._control(enemy.id,context.controlState);
        if(!enemy.freezeSpans.length && Math.min(now,control.freezeUntil)<=this.now){
          enemy.clock=now-enemy.bornAt;
        }else{
          const action=this._clockAfter(enemy,now,control);
          enemy.clock=action.clock; enemy.freezeSpans=action.spans;
        }`);
    return source;
};
