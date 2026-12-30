import { _decorator, Component, game, Game, input, Input } from 'cc';
import { Battle } from './Battle';

const { ccclass } = _decorator;

/** Scene entry point on Battle.scene's Canvas. Cocos main thread only. */
@ccclass('BattleEntry')
export class BattleEntry extends Component {
    private battle: Battle | null = null;
    private ready = false;
    private hidden = false;
    private skipFrame = true;

    // Continue tracking visibility while disabled so a foreground signal isn't lost.
    protected onLoad(): void {
        game.on(Game.EVENT_HIDE, this.hide, this);
        game.on(Game.EVENT_SHOW, this.show, this);
    }

    protected onEnable(): void {
        this.skipFrame = true;
        this.battle?.suspend(this.hidden);
    }

    protected onDisable(): void {
        this.battle?.suspend(true);
    }

    protected start(): void {
        const session = new Battle(this.node);
        this.battle = session;
        session.suspend(this.hidden);
        session.start().then(() => {
            if (this.battle === session) this.ready = true;
        }).catch(error => {
            if (this.battle !== session) return;
            console.error('[BattleEntry] Scene loading failed', error);
            input.once(Input.EventType.TOUCH_END,this.retry,this);
            input.once(Input.EventType.KEY_DOWN,this.retry,this);
        });
    }

    protected update(dt: number): void {
        if (!this.ready || this.hidden) return;
        // Loading time and the first interval after resume never advance combat.
        if (this.skipFrame) {
            this.skipFrame = false;
            return;
        }
        this.battle?.update(dt);
    }

    protected onDestroy(): void {
        game.off(Game.EVENT_HIDE, this.hide, this);
        game.off(Game.EVENT_SHOW, this.show, this);
        this.release();
    }

    private retry(): void {
        this.release();
        this.start();
    }

    private release(): void {
        input.off(Input.EventType.TOUCH_END,this.retry,this);
        input.off(Input.EventType.KEY_DOWN,this.retry,this);
        const session = this.battle;
        this.ready = false;
        this.battle = null;
        session?.dispose();
    }

    private hide(): void {
        this.hidden = true;
        this.battle?.suspend(true);
    }

    private show(): void {
        this.hidden = false;
        this.battle?.suspend(!this.enabledInHierarchy);
        this.skipFrame = true;
    }
}
