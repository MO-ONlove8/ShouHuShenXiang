// D346. Screen coordinates are logical pixels, positive Y down. No combat state.
const CAPACITY = 6;
const SIDE = 46;
const TOP = 82;
const BOTTOM = 315;
const WIDTH = 390;
const LIFT = 18;
const END = 0.50;

export class Readout {
    active = false;
    critical = false;
    text = '';
    age = 0;
    halfWidth = 0;
    halfHeight = 0;
    startY = 0;
    x = 0;
    y = 0;
    font = 0;
    digitsWidth = 0;
    iconSpace = 0;
    scale = 1;
    alpha = 1;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Sampling and packing separate from Cocos so replay and HUD previews use the same motion. */
export class DamageMotion {
    readonly slots = Array.from({length: CAPACITY}, () => new Readout());
    // Protect the leader's face, the health bar, and a half second of forward motion.
    barY = -1000;
    barX = 195;
    private height = 844;
    private inset = 0;
    private large = false;
    private reduced = false;
    private readonly columns = new Float64Array(CAPACITY * 2 + 1);
    private readonly rows = new Float64Array(CAPACITY * 2 + 1);

    configure(height: number, large: boolean, reduced: boolean, inset = 0): void {
        if (inset !== this.inset || height !== this.height || large !== this.large || reduced !== this.reduced) this.clear();
        this.height = height;
        this.inset = inset;
        this.large = large;
        this.reduced = reduced;
    }

    clear(): void {
        for (const s of this.slots) s.active = false;
    }

    // Never evict a critical for an ordinary hit. For equally important hits, prefer the newest.
    private select(critical: boolean): number {
        let best = -1;
        for (let i = 0; i < this.slots.length; ++i) {
            const s = this.slots[i];
            if (!s.active) return i;
            if (!critical && s.critical) continue;
            const old = this.slots[best];
            if (!old || (old.critical !== s.critical ? old.critical : old.age < s.age)) best = i;
        }
        return best;
    }

    show(x: number, y: number, value: number, critical: boolean): number {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(value) || value <= 0) return -1;
        const index = this.select(critical);
        if (index < 0) return -1;
        const text = String(value);
        const size = this.large ? 1.25 : 1;
        const peak = this.reduced ? 1 : critical ? 1.24 : 1.09;
        const font = (critical ? 18 : 14) * size;
        const digitsWidth = text.length * font * 0.57;
        const iconSpace = critical ? 17 * size : 0;
        // Reserve the complete swept rectangle, including the pop. This keeps successive
        // labels from colliding after placement, even if they were spawned in one frame.
        const halfWidth = (digitsWidth + 8 + iconSpace) * peak / 2;
        const halfHeight = (font + 4) * peak / 2;
        const left = SIDE + halfWidth, right = WIDTH - left;
        const lift = this.reduced ? 0 : LIFT;
        const top = TOP + this.inset + halfHeight + lift, bottom = this.height - BOTTOM - halfHeight;
        if (left > right || top > bottom) return -1;
        const originX = clamp(x, left, right), originY = clamp(y, top, bottom);
        const s = this.slots[index];
        const xs = this.columns, ys = this.rows;
        xs[0] = originX;
        ys[0] = originY;
        let count = 1;
        if (this.barY>0) {
            xs[1]=this.barX-44-halfWidth;
            ys[1]=this.barY-15-halfHeight;
            xs[2]=this.barX+44+halfWidth;
            ys[2]=this.barY+98+halfHeight+lift;
            count=3;
        }
        // Include diagonal neighbours for short screens and dense stacks.
        for (const other of this.slots) {
            if (other === s || !other.active) continue;
            const dx = other.halfWidth + halfWidth + 2;
            const dy = other.halfHeight + halfHeight + lift + 1;
            xs[count] = other.x - dx;
            ys[count++] = other.startY - dy;
            xs[count] = other.x + dx;
            ys[count++] = other.startY + dy;
        }
        let cost = Infinity;
        for (let i = 0; i < count && cost > 0; ++i) {
            const px = xs[i];
            if (px < left || px > right) continue;
            for (let j = 0; j < count && cost > 0; ++j) {
                const py = ys[j];
                if (py < top || py > bottom) continue;
                const dist = Math.abs(px - originX) * 1.25 + Math.abs(py - originY);
                if (dist >= cost) continue;
                if (Math.abs(px-this.barX) < 43+halfWidth && py+halfHeight>this.barY-14 &&
                    py-halfHeight-lift<this.barY+96) continue;
                let free = true;
                for (const other of this.slots) {
                    if (other !== s && other.active && Math.abs(other.x - px) < other.halfWidth + halfWidth + 1 &&
                        Math.abs(other.startY - py) < other.halfHeight + halfHeight + lift) {
                        free = false;
                        break;
                    }
                }
                if (free) { cost = dist; s.x = px; s.startY = py; }
            }
        }
        if (!Number.isFinite(cost)) return -1;
        s.age = 0;
        s.critical = critical;
        s.text = text;
        s.font = font;
        s.digitsWidth = digitsWidth;
        s.iconSpace = iconSpace;
        s.halfWidth = halfWidth;
        s.halfHeight = halfHeight;
        s.active = true;
        this.sample(s);
        return index;
    }

    update(dt: number): void {
        if (!(dt > 0)) return;
        for (const s of this.slots) {
            if (!s.active) continue;
            s.age += dt;
            if (s.age >= END - 1e-8) s.active = false;
            else this.sample(s);
        }
    }

    private sample(s: Readout): void {
        const t = s.age;
        s.alpha = Math.min(1, (END - t) / 0.11);
        if (this.reduced) {
            s.y = s.startY;
            s.scale = 1;
            return;
        }
        const peak = s.critical ? 1.24 : 1.09;
        s.scale = t < 0.07 ? peak - (peak - 0.84) * (1 - t / 0.07) ** 2 :
            1 + (peak - 1) * Math.max(0, (0.15 - t) / 0.08) ** 2;
        s.y = s.startY - LIFT * (1 - Math.max(0, 1 - t / 0.24) ** 3);
    }
}
