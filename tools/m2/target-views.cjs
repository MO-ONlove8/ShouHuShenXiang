// M4-08, see production/polish/m407-report-2026-12-19.md. Client-only lowering.
// No cache across events: movement, hit resolution and revival can share a timestamp.
const assert=require('node:assert/strict');

module.exports=function targetViews(file,source){
    function swap(needle,replacement){
        assert.equal(source.split(needle).length,2,file+' missing or ambiguous: '+needle);
        source=source.replace(needle,()=>replacement);
    }
    if(file==='core/abilities.mjs'){
        // Each of these four predicates already requires alive===true. An active-only
        // scan retains ledger order, including the original slot after a revival.
        for(const suffix of [
            'find(target => isAttackableTarget(target)',
            'filter(isAttackableTarget)',
            'find(isAttackableTarget)',
            'filter(candidate => isAttackableTarget(candidate)'
        ])swap('this.runtime.targets.'+suffix,'this.runtime.activeTargets.'+suffix);
    }
    if(file==='core/ledger.mjs'){
        // A fixed-shape literal avoids the ES2017 per-property spread helpers. Every
        // row is still a detached public snapshot with its own mutable subobjects.
        // Preserve the generic path on restored snapshots with extra fields.
        const keys='originalId birthOrder maxHp rewardGold curtainLayers damageImmune attachmentImmune revival revived reviveAt lifeNumber lifeSegmentId status hp position attackable inBattlefield breakerUsed'.split(' ');
        const fields=keys.map(key=>key+':'+(key==='position'?'{x:e.position.x,y:e.position.y}':
            key==='revival'?'e.revival&&{delay:e.revival.delay,hp:e.revival.hp}':'e.'+key));
        swap('  #state;',`  #state;
  #plainRows=true;`);
        swap('    ledger.#state = copy(snapshot);',`    ledger.#state = copy(snapshot);
    const shape='${keys.join(',')}';
    ledger.#plainRows=ledger.#state.enemies.every(e=>{
      const keys=Object.keys(e).join(',');
      return (keys===shape||keys===shape+',healed') && Object.keys(e.position).join(',')==='x,y'
        && (!e.revival||Object.keys(e.revival).join(',')==='delay,hp');
    });`);
        const rows='    const rows = activeOnly ? this.#state.enemies.filter';
        swap(rows,`    if(this.#plainRows){
      const enemies=this.#state.enemies;
      const out=[];
      for(let i=0;i<enemies.length;i++){
        const e=enemies[i],alive=e.status==='alive',downed=e.status==='pending_revive';
        if(activeOnly&&!alive&&!downed)continue;
        const row={${fields.join(',')}};
        if(Object.hasOwn(e,'healed'))row.healed=e.healed;
        row.alive=alive;
        row.downed=downed;
        out.push(row);
      }
      return out;
    }
${rows}`);
    }
    if(file==='core/combat.mjs'){
        // Session getters just created these rows exclusively for this invocation.
        // Enrich in place, retaining fresh resistances for per-actor armor changes.
        swap(`    return records.map(target => {
      const type = this.#enemyTypes.get(target.originalId);
      const described={...target, type: type ?? null, boss: this.#actorConfig.enemies[type]?.boss === true,
        ...(this.#battleConfig.enemies[type]?.resistances ? {resistances: {...this.#battleConfig.enemies[type].resistances}} : {})};
      return describeBehavior(described,this.actors.enemies.get(target.originalId),this.#actorConfig.enemies[type],this.#battleConfig.enemies,this.now);
    });`,`    const types=this.#enemyTypes,actors=this.actors.enemies,specs=this.#actorConfig.enemies;
    const enemies=this.#battleConfig.enemies,now=this.now;
    for(let i=0;i<records.length;i++){
      const target=records[i],type=types.get(target.originalId),spec=specs[type];
      target.type=type??null;
      target.boss=spec?.boss===true;
      const r=enemies[type]?.resistances;
      if(r)target.resistances={...r};
      records[i]=describeBehavior(target,actors.get(target.originalId),spec,enemies,now);
    }
    return records;`);
    }
    if(file==='core/projectiles.mjs'){
        const getter='  get instances() { return [...this.#items.values()].map(clone); }';
        swap(getter,`${getter}
  // Rendering only: projection consumes field.visibleInstances. Saves keep all instances.
  get visibleInstances() {
    const out=[];
    this.#items.forEach(p=>{if(p.endedAt===null)out.push(clone(p));});
    return out;
  }`);
    }
    if(file==='adapter/projection.mjs'){
        swap('const fields = battle.field.instances,','const fields = battle.field.visibleInstances,');
        swap('fields.filter(p => p.endedAt === null).map(','fields.map(');
    }
    return source;
};
