import { resultInputReady } from 'input';
import { Input, Scene } from 'phaser';
import { verticalOffset } from '../logic/layout';
import { runFrom, stageRules, type Run } from '../logic/stage';
import { addButton, addLabel, applyLayout, drawBackdrop, fadeInScene } from './ui';

/** Vertical positions of the clear screen (docs/spec/stages.md "clear screen"). */
const POSITIONS = {
    landscape: { title: 150, label: 270, score: 370, target: 500, button: 620 },
    portrait: { title: 250, label: 400, score: 520, target: 680, button: 850 },
} as const;

/** Between two stages: a tap, a click, Enter or Space goes on to the next one. */
export class StageClear extends Scene {
    private run!: Run;
    /** Milliseconds since this screen came up, summed from the frame deltas. */
    private shownMs = 0;
    /** Set once the next stage is on its way, so it starts only once. */
    private leaving = false;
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
        this.shownMs = 0;
        this.leaving = false;
        this.pressed.clear();
        fadeInScene(this);
        drawBackdrop(this, layout);
        addLabel(this, cx, pos.title + dy, `STAGE ${this.run.stage - 1} CLEAR!`, 64);
        addLabel(this, cx, pos.label + dy, 'SCORE', 36, '#e8f5e9');
        addLabel(this, cx, pos.score + dy, String(this.run.score), 100, '#ffee58');
        addLabel(this, cx, pos.target + dy, `STAGE ${this.run.stage} TARGET ${stageRules(this.run.stage).targetScore}`, 40);
        // the whole screen takes the tap, so the button itself does nothing more
        addButton(this, cx, pos.button + dy, '▶ NEXT', () => {});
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

    update(_time: number, delta: number) {
        this.shownMs += delta;
    }

    private onDown(p: Input.Pointer) {
        if (resultInputReady(this.shownMs) && (p.wasTouch || p.button === 0)) this.pressed.add(p.id);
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
        if (this.leaving || !resultInputReady(this.shownMs)) return;
        this.leaving = true;
        this.scene.start('Game', this.run);
    }
}
