import { Color, Graphics, Label, Node, UIOpacity, UITransform } from 'cc';
import { DamageMotion, Readout } from './DamageMotion';

const IVORY = new Color(255, 249, 236);
const AMBER = new Color(255, 190, 61);
const YELLOW = new Color(255, 241, 75);
const INK = new Color(58, 27, 30);
const BLACK = new Color(15, 16, 28);
const FLAME = new Color(240, 85, 11);
const WHITE = new Color(255, 255, 255);
const BURST = [-8,2, -4,3, -5,7, -1,5, 3,9, 4,4, 8,5, 6,1, 8,-2,
    4,-3, 4,-7, 0,-5, -4,-9, -4,-4, -8,-4, -6,-1];
const BOLT = [0,5, 3,5, 1,1, 3,1, -2,-5, -1,-1, -3,-1];

function polygon(g: Graphics, points: number[], size: number, color: Color): void {
    g.fillColor = color;
    g.moveTo(points[0] * size, points[1] * size);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i] * size, points[i + 1] * size);
    g.close();
    g.fill();
}

function child(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    return node;
}

function createView(parent: Node) {
    const root = child(parent, 'Damage');
    const opacity = root.addComponent(UIOpacity);
    const icon = child(root, 'Lightning').addComponent(Graphics);
    const label = child(root, 'Amount').addComponent(Label);
    label.fontFamily = 'Arial';
    label.isBold = true;
    label.isItalic = true;
    label.enableWrapText = false;
    label.enableOutline = true;
    // Rasterize at twice the design size, then scale down for sharp digits on phones.
    label.outlineWidth = 4;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    root.active = false;
    return { root, opacity, icon, label };
}

/** D346. Display-only, main thread. No listeners, timers, RNG or access to battle state. */
export class Damage {
    private inset = 0;
    private readonly motion = new DamageMotion();
    private readonly views: ReturnType<typeof createView>[];
    private height = 0;
    private contrast = false;
    private large = false;
    private reduced = false;

    /** Example: const damage = new Damage(hudLayer); */
    constructor(parent: Node) {
        this.views = this.motion.slots.map(() => createView(parent));
        this.configure(844, false, false, false);
    }

    /** Example: damage.configure(logicalHeight, bigText, reducedMotion, highContrast); */
    configure(height: number, large: boolean, reduced: boolean, contrast: boolean, inset = 0): void {
        const drawIcon = this.height === 0 || contrast !== this.contrast;
        if (!drawIcon && inset === this.inset && this.height === height && this.large === large && this.reduced === reduced) return;
        this.inset = inset;
        this.motion.configure(height, large, reduced, inset);
        this.height = height;
        this.contrast = contrast;
        this.large = large;
        this.reduced = reduced;
        for (let i = 0; i < this.views.length; ++i) {
            const {icon, root} = this.views[i];
            if (drawIcon) {
                icon.clear();
                polygon(icon, BURST, 1, contrast ? BLACK : INK);
                polygon(icon, BURST, 0.76, contrast ? YELLOW : AMBER);
                polygon(icon, BURST, 0.56, contrast ? BLACK : FLAME);
                polygon(icon, BOLT, 1, WHITE);
            }
            const slot = this.motion.slots[i];
            if (slot.active) this.present(i, slot);
            else root.active = false;
        }
    }

    /** Example: damage.reserveLeader(phase.healthBarY) before emitting hits. */
    reserveLeader(y: number,x=195): void { this.motion.barY = y; this.motion.barX = x; }

    /** Example: damage.show(screenX, screenY, hit.amount, hit.critical); */
    show(x: number, y: number, value: number, critical: boolean): void {
        const index = this.motion.show(x, y, value, critical);
        if (index >= 0) this.present(index, this.motion.slots[index]);
    }

    /** Example: damage.update(battleDeltaSeconds); */
    update(dt: number): void {
        this.motion.update(dt);
        for (let i = 0; i < this.views.length; ++i) {
            const slot = this.motion.slots[i];
            if (slot.active) this.position(i, slot);
            else if (this.views[i].root.active) this.views[i].root.active = false;
        }
    }

    /** Example: damage.clear(); // seek or restart. */
    clear(): void {
        this.motion.clear();
        for (const view of this.views) view.root.active = false;
    }

    /** Example: damage.dispose(); // scene teardown. */
    dispose(): void {
        this.clear();
        for (const view of this.views) if (view.root.isValid) view.root.destroy();
        this.views.length = 0;
    }

    private present(index: number, slot: Readout): void {
        const {root, icon, label} = this.views[index];
        label.fontSize = Math.round(slot.font * 2);
        label.lineHeight = label.fontSize + 6;
        label.color = slot.critical ? (this.contrast ? YELLOW : AMBER) : (this.contrast ? WHITE : IVORY);
        label.outlineColor = this.contrast ? BLACK : INK;
        label.string = slot.text;
        label.node.setScale(0.5, 0.5, 1);
        label.node.setPosition(slot.iconSpace * 0.5, 0, 0);
        icon.node.active = slot.critical;
        icon.node.setPosition(-slot.digitsWidth * 0.5 - 1, 0, 0);
        this.position(index, slot);
        root.active = true;
    }

    private position(index: number, slot: Readout): void {
        const {root, icon, opacity} = this.views[index];
        root.setPosition(slot.x - 195, this.height / 2 - slot.y, 0);
        root.setScale(slot.scale, slot.scale, 1);
        opacity.opacity = Math.round(255 * slot.alpha);
        if (slot.critical) {
            // Graphics can retain its own vertex alpha. Close the badge with the number.
            const size = (this.large ? 1.25 : 1) * (this.reduced ? 1 : Math.min(1, slot.alpha * 2));
            icon.node.setScale(size, size, 1);
        }
    }
}
