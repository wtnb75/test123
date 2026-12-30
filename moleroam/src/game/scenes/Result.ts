import { resultInputReady } from 'input';
import { BestStore } from 'best-store';
import { Scene } from 'phaser';
import { GAME_ID, recordScore } from '../logic/best';
import { verticalOffset } from '../logic/layout';
import { newRun, type ResultData } from '../logic/stage';
import { addButton, addLabel, applyLayout, drawBackdrop, fadeInScene } from './ui';

/** Vertical positions of the result screen (see docs/spec.md and docs/spec/portrait.md "layout"). */
const POSITIONS = {
    landscape: { title: 100, stage: 185, label: 250, score: 360, best: 465, retry: 550, toTitle: 665 },
    portrait: { title: 220, stage: 330, label: 420, score: 550, best: 665, retry: 760, toTitle: 890 },
} as const;

export class Result extends Scene {
    private result: ResultData = { stage: 1, score: 0, allClear: false };
    /** Milliseconds since this screen came up, summed from the frame deltas. */
    private shownMs = 0;
    // A field, not created in create(): without storage the best lives in this instance across retries.
    private readonly bestStore = new BestStore(GAME_ID);

    constructor() {
        super('Result');
    }

    init(data: Partial<ResultData>) {
        this.result = { stage: data.stage ?? 1, score: data.score ?? 0, allClear: data.allClear ?? false };
    }

    create() {
        const layout = applyLayout(this);
        const pos = layout.viewH > layout.viewW ? POSITIONS.portrait : POSITIONS.landscape;
        const cx = layout.viewW / 2;
        const dy = verticalOffset(layout);
        // Ignore buttons and keys right after arriving, so the last whack does not trigger a retry.
        this.shownMs = 0;
        fadeInScene(this);
        drawBackdrop(this, layout);
        addLabel(this, cx, pos.title + dy, this.result.allClear ? 'ALL CLEAR!' : 'TIME UP!', 64);
        addLabel(this, cx, pos.stage + dy, `STAGE ${this.result.stage}`, 36);
        addLabel(this, cx, pos.label + dy, 'SCORE', 36, '#e8f5e9');
        addLabel(this, cx, pos.score + dy, String(this.result.score), 140, '#ffee58');
        const best = recordScore(this.bestStore, this.result.score);
        addLabel(this, cx, pos.best + dy, best.text, 40, best.isNew ? '#ffb74d' : '#ffffff');
        addButton(this, cx, pos.retry + dy, 'RETRY', () => this.retry());
        addButton(this, cx, pos.toTitle + dy, 'TITLE', () => this.toTitle());
        this.input.keyboard?.on('keydown-ENTER', this.onRetryKey, this);
        this.input.keyboard?.on('keydown-SPACE', this.onRetryKey, this);
        this.input.keyboard?.on('keydown-ESC', this.onTitleKey, this);
        this.events.once('shutdown', () => {
            this.input.keyboard?.off('keydown-ENTER', this.onRetryKey, this);
            this.input.keyboard?.off('keydown-SPACE', this.onRetryKey, this);
            this.input.keyboard?.off('keydown-ESC', this.onTitleKey, this);
        });
    }

    update(_time: number, delta: number) {
        this.shownMs += delta;
    }

    private onRetryKey(event: KeyboardEvent) {
        if (!event.repeat) this.retry();
    }

    private onTitleKey(event: KeyboardEvent) {
        if (!event.repeat) this.toTitle();
    }

    private retry() {
        if (resultInputReady(this.shownMs)) this.scene.start('Game', newRun());
    }

    private toTitle() {
        if (resultInputReady(this.shownMs)) this.scene.start('Title');
    }
}
