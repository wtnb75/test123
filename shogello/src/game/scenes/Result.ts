import { Scale, Scene } from 'phaser';
import { resultLayout } from '../logic/layout';
import { resultTexts } from '../logic/messages';
import type { GameState } from '../logic/rules';
import { FONT_RESULT_INFO, FONT_RESULT_WINNER } from '../params';
import { addButton, addLabel, applyScreenSize, COLOR, onKeyDown, RotateGuard, SceneExit, screenSizeChanged } from './ui';

export interface ResultData {
    /** The finished game (its `outcome` is set). */
    state: GameState;
}

export class Result extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private data0!: ResultData;

    constructor() {
        super('Result');
    }

    init(data: ResultData) {
        this.data0 = data;
    }

    create() {
        const { width, height } = applyScreenSize(this);
        const layout = resultLayout(height);
        const texts = resultTexts(this.data0.state);
        const cx = width / 2;
        addLabel(this, cx, layout.winnerY, texts.winner, FONT_RESULT_WINNER, COLOR.accent);
        addLabel(this, cx, layout.reasonY, texts.reason, FONT_RESULT_INFO);
        addLabel(this, cx, layout.countsY, texts.counts, FONT_RESULT_INFO);
        addLabel(this, cx, layout.pliesY, texts.plies, FONT_RESULT_INFO);
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        const accepting = () => !this.guard.active;
        addButton(this, layout.again, 'もう一度', () => this.again(), accepting);
        addButton(this, layout.title, 'タイトルへ', () => this.toTitle(), accepting);
        onKeyDown(this, (key) => {
            if (key === 'Enter') this.again();
            else if (key === 'Escape') this.toTitle();
        });
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Result' },
                winner: { get: () => this.data0.state.outcome?.winner },
                guard: { get: () => this.guard.active },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private onResize() {
        // Rebuild at the new logical size, keeping the same result.
        if (screenSizeChanged(this)) this.exit.to('Result', this.data0);
    }

    private again() {
        if (!this.guard.active) this.exit.to('Game');
    }

    private toTitle() {
        if (!this.guard.active) this.exit.to('Title');
    }
}
