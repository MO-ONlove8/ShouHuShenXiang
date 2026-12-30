// PROTOTYPE - NOT FOR PRODUCTION
// Pure TS so the exact compiled module can be tested without a platform SDK.
type Snapshot = { turn: number; party: { id: string; hp: number }[]; total: string };
type EnemyTable = { enemies?: Record<string, { hp?: number }> };
declare const BigInt: (value: string) => bigint;
declare const structuredClone: (source: Snapshot) => Snapshot;

const ids = ['marcher', 'tide_film', 'runner', 'thrower', 'bulwark', 'tempest'];

/** Example: inspectCompatibility(asset.json) after loading actor_combat. */
export function inspectCompatibility(input: unknown) {
    const enemies = (input as EnemyTable | null)?.enemies;
    const valid = !!enemies && Object.keys(enemies).length === ids.length &&
        ids.every(id => !!enemies[id] && Number.isSafeInteger(enemies[id].hp) && (enemies[id].hp || 0) > 0);
    let total = '';
    try {
        // Avoid BigInt literals, which can break parsing before a feature check.
        if (typeof BigInt === 'function') {
            const amount = BigInt('9007199254740993') * BigInt('125');
            const fraction = amount % BigInt('100');
            if (typeof fraction === 'bigint' && String(fraction) === '25') {
                total = String(amount / BigInt('100'));
            }
        }
    } catch { total = ''; }
    const exact = total === '11258999068426241';
    const hp = valid ? enemies!.marcher.hp! : 0;
    const source: Snapshot = {turn: 120, party: [{id: 'marcher', hp}], total};
    // Fallback is scoped only to this finite, fixed-shape DTO.
    let copy: Snapshot | undefined;
    let method = 'fields';
    if (typeof structuredClone === 'function') {
        try {
            copy = structuredClone(source);
            method = 'structuredClone';
        } catch { /* Try a schema-specific copy below. */ }
    }
    if (!copy) {
        copy = { turn: source.turn, total: source.total,
            party: source.party.map(row => ({id: row.id, hp: row.hp})) };
    }
    const matched = copy.turn === source.turn && copy.total === source.total &&
        copy.party.length === 1 && copy.party[0].id === source.party[0].id &&
        copy.party[0].hp === hp;
    copy.party[0].hp -= 1;
    source.party.push({id: 'after', hp: 1});
    const isolated = matched && source.party[0].hp === hp && copy.party.length === 1;
    return { pass: valid && exact && isolated, exact, total, method, isolated, valid,
        ids: valid ? ids.slice() : [], hp: valid ? ids.map(id => enemies![id].hp) : [] };
}
