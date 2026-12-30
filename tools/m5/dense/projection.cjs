// M5-06 local client pass. No cache between calls, no change to authority or snapshots.
// Applied after the fixed M4 projections. Keep every fallback ranking and boss transition.
const assert=require('node:assert/strict');
// Share the same guard between the client build and the isolated scene timing experiment.
function guard(pet){
  return 'var locked=this.enemies.get('+pet+'.targetId);'+
    'if(locked&&locked.alive&&locked.lifeSegmentId==='+pet+'.targetLifeSegmentId'+
    '&&!this.config.enemies[locked.type].boss&&this._validEnemy(locked.id))return locked;';
}
module.exports=function denseProjection(file,source){
  if(file!=='core/actors.mjs')return source;
  const needle='    const legal = this._orderedEnemies().filter(enemy => this._validEnemy(enemy.id));';
  assert.equal(source.split(needle).length,2,'Pet target selection has changed. Recheck the lock rules.');
  return source.replace(needle,()=>{
    return [
      '    '+guard('pet'),
      '    const legal = this._orderedEnemies().filter(enemy => enemy.alive && this._validEnemy(enemy.id));'
    ].join('\n');
  });
};
// Instrument only a verified local copy of the precompiled Cocos scene. The surrounding
// bytes, compiler, scripts, images, timers and sampling overhead stay identical for A/B.
module.exports.localScene=function(source){
  const head='._petTarget=function(e,r){var a,t=this;void 0===r&&(r=this.now);';
  const lookup='var i=this._orderedEnemies().filter((function(e){return t._validEnemy(e.id)}))';
  assert.equal(source.split(head+lookup).length,2,'Unexpected baseline');
  return source.replace(head+lookup,()=>head+guard('e')+lookup.replace('return t.', 'return e.alive&&t.'));
};
