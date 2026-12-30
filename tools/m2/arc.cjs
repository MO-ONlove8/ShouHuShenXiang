// design/gdd/five-gods-v2.md · live basic lightning. The view animates the
// leader. Combat holds the selected point until the same S4 contact on both
// sides. A historical profile / saved shot without pulseS still uses pursuit.
const assert=require('node:assert/strict');

module.exports=function arc(file,source){
    function swap(before,after){
        assert.equal(source.split(before).length,2,file+' missing or ambiguous: '+before);
        source=source.replace(before,()=>after);
    }
    if(file==='core/abilities.mjs'){
        swap('_tracking(instance, target, origin, speed, kind) {',
             '_tracking(instance, target, origin, speed, kind, pulseS) {');
        swap('bornAt: instance.bornAt, origin, speed, targetId:',
             'bornAt: instance.bornAt, origin, speed, pulseS, targetId:');
        swap("this._tracking(instance, head, origin, spec.speed_u_s, 'thunder');",
             "this._tracking(instance, head, origin, spec.speed_u_s, 'thunder', spec.pulse_s);");
    }
    if(file==='core/projectiles.mjs'){
        // Retargeting retains id, bornAt and hit history. Anchor the next
        // interval to the previous confirmed tick, never to a render frame.
        swap('export class ProjectileField {',`const pulseAt = item => (item.lastContact?.time ?? item.bornAt) + item.pulseS;
export class ProjectileField {`);
        swap('    boundaryDistance(item.position, item.facing, this.#bounds);',`    if (input.pulseS !== undefined) {
      item.pulseS = finite(input.pulseS, 'pulseS', Number.MIN_VALUE);
      item.origin = {...item.position};
    }
    boundaryDistance(item.position, item.facing, this.#bounds);`);
        // Sample the target along the current motion interval. The regular
        // motion version, target life segment and damage checks still apply.
        const start="        const start = interpolate(point(target.start, 'target.start'), point(target.end, 'target.end'), fraction(begin));";
        swap(start,`        if (item.pulseS !== undefined) {
          const time = pulseAt(item);
          if (time < begin || time > finish) continue;
          const t = fraction(time), position = interpolate(target.start, target.end, t);
          const incoming = facing(subtract(position, item.lastContact?.point ?? item.origin), item.lastIncoming);
          contacts.push({projectileId: item.id, targetId: target.originalId, lifeSegmentId: target.lifeSegmentId,
            birthOrder: target.birthOrder, spawnOrder: item.spawnOrder, time, t, point: position, incoming});
          continue;
        }
`+start);
        const fraction='        const fraction = at === from ? 0 : (begin - from) / (at - from);';
        swap(fraction,`        if (item.pulseS !== undefined) {
          item.position = point(target.end, 'target.end');
          if (at === pulseAt(item)) item.arrival = {time: at, targetId: target.originalId,
            lifeSegmentId: target.lifeSegmentId, point: {...item.position}};
          continue;
        }
`+fraction);
        const guard="    if (item.mode === 'tracking' && !contact && item.arrival?.time !== at) return {accepted: false, reason: 'not_arrived'};";
        swap(guard,`    if (item.pulseS !== undefined && at !== pulseAt(item)) return {accepted: false, reason: 'not_arrived'};
`+guard);
        const restore='        facing(data.facing); facing(data.lastIncoming);';
        swap(restore,restore+`
        if (data.pulseS !== undefined) {
          finite(data.pulseS, 'saved pulseS', Number.MIN_VALUE);
          point(data.origin, 'saved origin');
        }`);
    }
    return source;
};
