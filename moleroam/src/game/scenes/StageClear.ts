import { Input, Scene } from 'phaser';
import { PARAMS } from '../params';
import { verticalOffset } from '../logic/layout';
import { runFrom, stageRules, type Run } from '../logic/stage';
import { addButton, addLabel, applyLayout, drawBackdrop, fadeInScene } from './ui';

/** Vertical positions of the clear screen (docs/spec/stages.md "クリア画面"). */
const POSITIONS = {
    landscape: { title: 150, label: 270, score: 370, target: 500, button: 620 },
    portrait: { title: 250, label: 400, score: 520, target: 680, button: 850 },
} as const;

/** Between two stages: a tap, a click, Enter or Space goes on to the next one. */
export class StageClear extends Scene {
    private run!: Run;
    private ready = false;
    /** Pointers pressed on this screen: a finger still held from the Game does not move on when it lifts. */
    private readonly pressed = new Set<number>();

    constructor() {
        super('StageClear');
    }

    init(data: Partial<Run>) {
        this.run = runFrom(data);
    }

    create() {
        const layout = applyLayout(this);
        const pos = layout.viewH > layout.viewW ? POSITIONS.portrait : POSITIONS.landscape;
        const cx = layout.viewW / 2;
        const dy = verticalOffset(layout);
        this.ready = false;
        this.pressed.clear();
        this.time.delayedCall(PARAMS.inputGuardMs, () => (this.ready = true));
        fadeInScene(this);
        drawBackdrop(this, layout);
        addLabel(this, cx, pos.title + dy, `ステージ ${this.run.stage - 1} クリア！`, 64);
        addLabel(this, cx, pos.label + dy, '合計スコア', 36, '#e8f5e9');
        addLabel(this, cx, pos.score + dy, String(this.run.score), 100, '#ffee58');
        addLabel(this, cx, pos.target + dy, `ステージ ${this.run.stage} の目標 ${stageRules(this.run.stage).targetScore}`, 40);
        // the whole screen takes the tap, so the button itself does nothing more
        addButton(this, cx, pos.button + dy, '次のステージへ', () => {});
        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointerup', this.onUp, this);
        this.input.keyboard?.on('keydown-ENTER', this.onKey, this);
        this.input.keyboard?.on('keydown-SPACE', this.onKey, this);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onDown, this);
            this.input.off('pointerup', this.onUp, this);
            this.input.keyboard?.off('keydown-ENTER', this.onKey, this);
            this.input.keyboard?.off('keydown-SPACE', this.onKey, this);
        });
    }

    private onDown(p: Input.Pointer) {
        if (this.ready && (p.wasTouch || p.button === 0)) this.pressed.add(p.id);
    }

    private onUp(p: Input.Pointer) {
        // the mouse buttons share one pointer id: only releasing the left one counts
        if (!p.wasTouch && p.button !== 0) return;
        if (this.pressed.delete(p.id)) this.proceed();
    }

    private onKey(event: KeyboardEvent) {
        if (!event.repeat) this.proceed();
    }

    private proceed() {
        if (!this.ready) return;
        this.ready = false;
        this.scene.start('Game', this.run);
    }
}
