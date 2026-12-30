// PROTOTYPE - NOT FOR PRODUCTION
import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleRenderer} from '../../prototypes/five-gods-v2/ui/renderer.mjs';

function render(type, phase) {
  const calls = [];
  const ctx = new Proxy({}, {get: (_, key) => (...args) => calls.push([key, ...args])});
  const renderer = Object.assign(Object.create(BattleRenderer.prototype), {w: 390, sx: 3.66, sy: 4, wallY: 408});
  const actor = Object.freeze({position: Object.freeze({x: 50, y: 0}), type, phase, boss: true, hp: 1, maxHp: 1});
  renderer.enemy(ctx, actor);
  renderer.enemyIndicators(ctx, actor);
  return calls;
}

test('tempest stays above its shadow during approach, volleys and gliding, without shifting HP', () => {
  const grounded = render('bulwark', null);
  const hasLeg = calls => calls.some(([op,x,y],i) => op === 'moveTo' && Math.abs(x) === 5 && y === 0
    && calls[i+1]?.[0] === 'lineTo' && calls[i+1][2] === 4);
  assert.ok(hasLeg(grounded));
  for (const phase of ['first-advance', 'remote', 'advance']) {
    const calls = render('tempest', phase);
    assert.equal(hasLeg(calls), false);
    const shadow = calls.findIndex(c => c[0] === 'ellipse');
    assert.deepEqual(calls[shadow], grounded.find(c => c[0] === 'ellipse'));
    assert.ok(calls.slice(shadow+1).some(([op,x,y]) => op === 'translate' && x === 0 && y < 0));
    assert.deepEqual(calls.filter(c => c[0] === 'fillRect'), grounded.filter(c => c[0] === 'fillRect'));
    assert.equal(calls.some(([op,dash]) => op === 'setLineDash' && dash.length > 0), phase === 'remote');
  }
});
