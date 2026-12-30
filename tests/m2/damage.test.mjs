import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DamageMotion} from '../../src/creator/assets/DamageMotion.ts';

test('equal amounts retain independent flags with no textual prefix or second multiplier', () => {
    const motion = new DamageMotion();
    const normal = motion.slots[motion.show(126, 210, 72, false)];
    const critical = motion.slots[motion.show(260, 210, 72, true)];
    assert.equal(normal.text, '72');
    assert.equal(critical.text, '72');
    assert.equal(normal.iconSpace, 0);
    assert.ok(critical.iconSpace > 0 && critical.font > normal.font);
});

test('critical pops higher, settles, holds and expires on battle time', () => {
    const motion = new DamageMotion();
    const normal = motion.slots[motion.show(126, 210, 72, false)];
    const critical = motion.slots[motion.show(260, 210, 72, true)];
    motion.update(0.07);
    assert.ok(Math.abs(critical.scale - 1.24) < 1e-6);
    assert.ok(normal.scale < critical.scale);
    motion.update(0.08);
    assert.equal(critical.scale, 1);
    motion.update(0.10);
    assert.equal(critical.y, 192);
    motion.update(0);
    assert.equal(critical.age, 0.25);
    motion.update(0.2);
    assert.ok(critical.alpha < 1 && critical.alpha > 0);
    motion.update(0.05);
    assert.ok(!normal.active && !critical.active);
});

test('dense same-target hits stay separated at maximum pop within the short-screen HUD', () => {
    for (const height of [640, 694, 844, 932]) {
        for (const x of [0, 167, 195, 390]) {
            const motion = new DamageMotion();
            motion.configure(height, true, false);
            for (let n = 0; n < 6; n++) assert.equal(motion.show(x, height / 2, 472, true), n);
            motion.update(0.07);
            for (const a of motion.slots) {
                assert.ok(a.x - a.halfWidth >= 46 - 1e-6 && a.x + a.halfWidth <= 344 + 1e-6);
                assert.ok(a.startY - a.halfHeight - 18 >= 82 - 1e-6 && a.startY + a.halfHeight <= height - 315 + 1e-6);
                for (const b of motion.slots) {
                    if (a !== b) assert.ok(Math.abs(a.x - b.x) >= a.halfWidth + b.halfWidth ||
                        Math.abs(a.y - b.y) >= a.halfHeight + b.halfHeight);
                }
            }
        }
    }
});

test('ordinary hits cannot evict critical readouts or inherit a recycled icon', () => {
    const motion = new DamageMotion();
    for (let n = 0; n < 6; n++) motion.show(195, 314, 34, true);
    assert.equal(motion.show(195, 314, 72, false), -1);
    assert.ok(motion.slots.every(s => s.active && s.critical));
    motion.clear();
    const next = motion.slots[motion.show(195, 314, 72, false)];
    assert.equal(next.iconSpace, 0);
    assert.equal(next.critical, false);
    assert.equal(motion.slots.filter(s => s.active).length, 1);
});

test('reduced motion preserves a static large icon and suppresses movement', () => {
    const motion = new DamageMotion();
    motion.configure(844, true, true);
    const hit = motion.slots[motion.show(140, 220, 9, true)];
    motion.update(0.07);
    motion.update(0.37);
    assert.equal(hit.scale, 1);
    assert.equal(hit.y, 220);
    assert.ok(hit.iconSpace > 0 && hit.font > 18);
    motion.configure(640, false, false);
    assert.equal(hit.active, false);
});

test('empty and invalid samples leave the HUD unchanged', () => {
    const motion = new DamageMotion();
    motion.show(75, 300, 0, true);
    motion.show(NaN, 30, 32, true);
    motion.show(65, 217, Infinity, false);
    assert.ok(motion.slots.every(s => !s.active));
});

test('large critical cannot cross the leader health bar during its entire flight',()=>{
    const motion=new DamageMotion();
    motion.configure(694,true,false);
    motion.barY=146;
    for(const critical of [true,false,true]){
        const slot=motion.slots[motion.show(195,146,126,critical)];
        assert.ok(slot);
        assert.ok(Math.abs(slot.x-195)>=slot.halfWidth+43 || slot.startY+slot.halfHeight<=132 ||
            slot.startY-18-slot.halfHeight>=242);
    }
});
