// D256–263, D320. Connect the existing CombatLedger lifecycle to the T1 scheduler.
// Keep its one original/reward identity and issue a new life segment in S1.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const behaviorPath = path.join(__dirname,'behaviors.cjs');
const behaviors = fs.existsSync(behaviorPath) ? require(behaviorPath) : null;

module.exports=function enemies(file,source) {
  const swap=(needle,replacement)=>{
    assert.equal(source.split(needle).length,2,file+' missing or ambiguous '+needle);
    source=source.replace(needle,()=>replacement);
  };
  if (file==='core/session.mjs') {
    swap('health: this.#config.enemies[row.type].health,',`curtainLayers: this.#config.enemies[row.type].curtainLayers,
        revival: this.#config.enemies[row.type].revival,
        health: this.#config.enemies[row.type].health,`);
    swap('    this.#trace.push({ action: \'hit\', at: this.now, ...result });',`    if (result.downed) {
      const waiting = this.#ledger.target(originalId);
      this.#schedule({id:'revive:'+originalId,time:waiting.reviveAt,stage:'S1',
        order:[waiting.birthOrder],action:'revive',data:{originalId}});
    }
    this.#trace.push({ action: 'hit', at: this.now, ...result });`);
    swap("    if (action === 'spawn') {",`    if (action === 'revive') {
      if (this.#ledger.revive(data.originalId,e.time)) {
        const target = this.#ledger.target(data.originalId);
        this.#combat.onRevive(target,e.time);
        this.#trace.push({action,originalId:data.originalId,lifeSegmentId:target.lifeSegmentId,at:e.time});
      }
    } else if (action === 'spawn') {`);
  }
  if (file==='core/combat.mjs') {
    swap('  onSpawn(target, type, now) {',`  onRevive(target, now) {
    this.actors.resumeLife(target, now);
    this.invalidateMotion();
    this.#ensureFrame(now);
  }
  onSpawn(target, type, now) {`);
  }
  if (file==='core/actors.mjs') {
    swap('  onEnemyDeath(id) {',`  resumeLife(target, now) {
    this._requireNow(now);
    const enemy=this.enemies.get(target.originalId);
    if (!enemy || enemy.alive || enemy.lifeSegmentId===target.lifeSegmentId)
      throw new Error('Unexpected revival');
    // Clock freezes on first death. Rebase the origin, preserving the remaining cooldown.
    enemy.alive=true; enemy.lifeSegmentId=target.lifeSegmentId;
    enemy.bornAt=now-enemy.clock; enemy.freezeSpans=[];
    enemy.position=copy(target.position);
    this.lastTargets=this.lastTargets.filter(t=>idOf(t)!==enemy.id);
    this.lastTargets.push(target);
    this.observedControls.delete(enemy.id);
    this._motionRevision++;
  }
  onEnemyDeath(id) {`);
    swap('enemy.alive = false; enemy.windup = null;',`enemy.alive = false; enemy.windup = null;
      if (this.config.enemies[enemy.type].revive_delay) {
        enemy.ownerPetId=null; enemy.chasing=true; enemy.displacements=[];
      }`);
  }
  if (!behaviors && !process.argv.includes('--partial')) throw Error('Missing M3 enemy behaviors');
  return behaviors ? behaviors(file,source) : source;
};
