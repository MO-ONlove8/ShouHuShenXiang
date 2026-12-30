// M2.6 local first-stage wallet. design/requirements.md FR-21–23, FR-456,
// D46, D295–299, D336–337. The caller owns persistence and battle identity.
interface ProfileRules {
    schema_version: number;
    initial_energy: number;  // Initial playtest allowance
    initial_balance: number; // One-time playtest training credit
    natural_limit: number;
    energy_limit: number;    // Total including ad grants
    recovery_ms: number;     // Wall time per point below natural_limit
    entry_cost: number;
    ad_energy: number;
    first_reward: number;    // Reserved in a claimable chest
    replay_reward: number;   // Credited immediately
    enemy_count: number;     // Original enemies, excluding revivals
    defeat_divisor: number;  // Qualified loss = floor(base × kills / count / divisor)
}

const gods = ['wind', 'thunder', 'water', 'fire', 'ice'];
type Grant = 'first' | 'replay' | 'defeat';
interface Receipt { kind: Grant; amount: number }
interface ResultFrame {
    runId: string;
    result?: {outcome: string};
    kills: number;
    defeatReward?: number;
    reopened?: boolean;
}
interface TrainingRules {
    rules: {base_attack: number};
    training: {cost: number; attack_step: number; gap_numerator: number; gap_denominator: number};
}
interface ProfileSave {
    version: number;
    energy: number;
    balance: number;
    preference: string;
    counts: Record<string,number>;
    cleared: boolean;
    chest: boolean;
    serial: number;
    recoveryAt: number;
    receipts: [string, Receipt][];
}

function natural(n: number): boolean {
    return Number.isSafeInteger(n) && n >= 0;
}

export class Progress {
    energy: number;
    balance: number;
    preference = 'wind';
    counts: Record<string, number> = {wind:0, thunder:0, water:0, fire:0, ice:0};
    cleared = false;
    chest = false;
    serial = 0;
    private readonly rules: ProfileRules;
    private recoveryAt: number;
    private readonly receipts = new Map<string, Receipt>();

    constructor(rules: ProfileRules, saved?: ProfileSave | null, now = Date.now()) {
        if (rules.schema_version !== 1 || !natural(rules.initial_balance) || !natural(rules.initial_energy)
            || ![rules.entry_cost,rules.ad_energy,rules.recovery_ms,rules.first_reward,rules.replay_reward,
                rules.natural_limit,rules.energy_limit,rules.enemy_count,rules.defeat_divisor].every(n=>natural(n) && n>0)
            || rules.initial_energy > rules.energy_limit || rules.natural_limit > rules.energy_limit
            || !natural(now)) throw new TypeError('Invalid profile rules or time');
        this.rules = {...rules};
        this.energy = rules.initial_energy;
        this.balance = rules.initial_balance;
        this.recoveryAt = now;
        if (saved == null) return;
        if (saved.version !== rules.schema_version || !natural(saved.balance)
            || !natural(saved.energy) || saved.energy > rules.energy_limit
            || !natural(saved.recoveryAt) || !natural(saved.serial) || !gods.includes(saved.preference)
            || typeof saved.cleared !== 'boolean' || typeof saved.chest !== 'boolean'
            || (saved.chest && !saved.cleared) || !Array.isArray(saved.receipts)
            || !saved.counts || Object.keys(saved.counts).length !== gods.length
            || !gods.every(id=>natural(saved.counts[id]))) throw new TypeError('Invalid profile save');
        for (const [id,receipt] of saved.receipts) {
            if (typeof id !== 'string' || !id || this.receipts.has(id) || !receipt
                || !['first','replay','defeat'].includes(receipt.kind)
                || !natural(receipt.amount)) throw new TypeError('Invalid result receipt');
            this.receipts.set(id,{...receipt});
        }
        this.serial = saved.serial;
        this.energy = saved.energy;
        this.balance = saved.balance;
        this.preference = saved.preference;
        this.counts = {...saved.counts};
        this.cleared = saved.cleared;
        this.chest = saved.chest;
        this.recoveryAt = saved.recoveryAt;
        this.tick(now);
    }

    /** Keep unfinished intervals while below the cap. Never bank time above it. */
    tick(now: number): boolean {
        const {natural_limit,recovery_ms} = this.rules;
        if (!natural(now)) throw new TypeError('Invalid recovery time');
        if (this.energy >= natural_limit || now < this.recoveryAt) return false;
        const points = Math.floor((now - this.recoveryAt) / recovery_ms);
        if (!points) return false;
        this.energy = Math.min(natural_limit,this.energy + points);
        this.recoveryAt = this.energy === natural_limit ? now : this.recoveryAt + points * recovery_ms;
        return true;
    }

    remaining(now: number): number {
        if (this.energy >= this.rules.natural_limit) return 0;
        const elapsed = Math.max(0,now - this.recoveryAt);
        return Math.ceil(Math.max(0,this.rules.recovery_ms - elapsed) / 1000);
    }

    spend(now: number): boolean {
        this.tick(now);
        if (this.energy < this.rules.entry_cost) return false;
        if (this.energy >= this.rules.natural_limit) this.recoveryAt = Math.max(this.recoveryAt,now);
        this.energy -= this.rules.entry_cost;
        return true;
    }

    /** Called only after a successful ad. The sample requires room for the whole grant. */
    topUp(now: number): boolean {
        this.tick(now);
        if (this.energy + this.rules.ad_energy > this.rules.energy_limit) return false;
        this.energy += this.rules.ad_energy;
        if (this.energy >= this.rules.natural_limit) this.recoveryAt = Math.max(this.recoveryAt,now);
        return true;
    }

    /** First clear: locked → waiting → claimed. Replays never reopen a chest. */
    settle(frame: ResultFrame): string {
        const id = frame.runId;
        if (typeof id !== 'string' || !id) return '';
        let receipt = this.receipts.get(id);
        if (!receipt) {
            if (frame.reopened) return '';
            const {first_reward,replay_reward,enemy_count,defeat_divisor} = this.rules;
            const base = this.cleared ? replay_reward : first_reward;
            if (frame.result?.outcome === 'victory') {
                receipt = {kind:this.cleared ? 'replay' : 'first',amount:base};
            } else if (frame.result?.outcome === 'defeat' && natural(frame.kills) && frame.kills <= enemy_count) {
                // The combat ledger qualifies the first two full waves, even when b changes.
                const qualified = (frame.defeatReward ?? 0) > 0;
                const amount = qualified ? Math.max(1,Math.floor(base * frame.kills / (enemy_count * defeat_divisor))) : 0;
                receipt = {kind:'defeat',amount};
            } else return '';
            if (receipt.kind === 'first') {
                this.cleared = true;
                this.chest = true;
            } else this.credit(receipt.amount);
            this.receipts.set(id,receipt);
        }
        if (receipt.kind === 'first') return '首通宝箱 ' + receipt.amount + (this.chest ? ' · 回首页领取' : ' · 已领取');
        return receipt.amount ? '培养资源 +' + receipt.amount : '前两波未清完 · 无培养奖励';
    }

    private credit(amount: number): void {
        if (!natural(this.balance + amount)) throw new RangeError('Training balance overflow');
        this.balance += amount;
    }

    claim(): boolean {
        if (!this.chest) return false;
        this.credit(this.rules.first_reward);
        this.chest = false;
        return true;
    }

    train(god: string, config: TrainingRules): string {
        if (!gods.includes(god)) return '请选择一位神灵';
        const {cost,attack_step,gap_numerator,gap_denominator} = config.training;
        if (this.balance < cost) return '培养资源不足';
        const next = {...this.counts,[god]:this.counts[god]+1};
        const attack = gods.map(id=>config.rules.base_attack + next[id]*attack_step);
        const high = Math.max(...attack) * gap_denominator, low = Math.min(...attack) * gap_numerator;
        if (!natural(high) || !natural(low)) return '培养数值超出范围';
        if (high > low) return '请先培养攻击最低的神灵';
        this.balance -= cost;
        this.counts = next;
        return '';
    }

    snapshot(): ProfileSave {
        return {version:this.rules.schema_version,energy:this.energy,balance:this.balance,
            preference:this.preference,counts:{...this.counts},cleared:this.cleared,chest:this.chest,
            serial:this.serial,recoveryAt:this.recoveryAt,
            receipts:Array.from(this.receipts,([id,r]):[string,Receipt]=>[id,{...r}])};
    }
}
