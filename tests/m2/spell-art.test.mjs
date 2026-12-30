import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const load = name => readFileSync(new URL('../../src/creator/assets/resources/'+name,import.meta.url));
const {strips} = JSON.parse(load('play_ui.json'));

test('D355–356: spell sheets are distinct from the tempest boss and all frames fit the texture',()=>{
    const sheets = ['peng','crystalWing','chargedWing','iceOrb','chargeTip','chargeHit','filament'];
    const fingerprints = new Set();
    for(const name of sheets){
        const png=load(name+'.png');
        const {cols,cw,ch,count}=strips[name];
        assert.equal(png.readUInt32BE(16),cols*cw,name);
        assert.equal(png.readUInt32BE(20),Math.ceil(count/cols)*ch,name);
        fingerprints.add(createHash('sha256').update(png).digest('hex'));
    }
    assert.equal(fingerprints.size,sheets.length);
});
test('D355–356: lightning starts at its base and the charged feathers overlay the same pose',()=>{
    const {filament,crystalWing,chargedWing,iceOrb}=strips;
    assert.equal(filament.ox,filament.w/2);
    assert.equal(filament.oy,filament.h);
    assert.equal(filament.h,320);
    assert.deepEqual(chargedWing,crystalWing);
    assert.equal(crystalWing.count,16);
    assert.deepEqual([crystalWing.w,crystalWing.h,crystalWing.ox,crystalWing.oy],[124,126,62,44]);
    assert.ok(crystalWing.cw*crystalWing.cols<=1024);
    assert.ok(crystalWing.ch*Math.ceil(crystalWing.count/crystalWing.cols)<=1024);
    assert.equal(iceOrb.count,16);
});

test('D356: ice sprite is bound to the battle demonstration in panel 11',()=>{
    const spec=JSON.parse(readFileSync(new URL('../../production/art/ice-phoenix-panel11-2026-12-15/flight.json',import.meta.url)));
    const bytes=readFileSync(new URL('../../'+spec.reference,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),spec.reference_sha256);
    assert.equal(spec.reference_sha256,'608ae2dcd2ddfb573435e0ec4e74d0eb94c044b9e16a7cb547f308d73d2eba01');
    assert.equal(spec.panel,11);
    assert.deepEqual(spec.root,[243,828]);
    assert.deepEqual(spec.anchor,[strips.crystalWing.ox,strips.crystalWing.oy]);
    assert.equal(spec.count,strips.crystalWing.count);
});
