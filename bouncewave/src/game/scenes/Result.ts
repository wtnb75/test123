import { onKeyPress, resultInputReady } from 'input';
import { Scene } from 'phaser';
import { SceneExit } from 'scene';
import { BUTTON_WIDTH, HUD_FONT_SIZE, TITLE_FONT_SIZE } from '../params';
import { formatBest, waveLabel, type Best } from '../logic/best';
import { fadeInScene } from './effects';
import { addButton, addLabel, bestStore, RotateGuard } from './ui';

export interface ResultData {
    score: number;
    wave: number;
}

export class Result extends Scene {
    private play: ResultData = { score: 0, wave: 1 };
    private best: Best | null = null;
    private isNew = false;
    private guard!: RotateGuard;
    /** Milliseconds since Result started, summed from the frame deltas. */
    private shownMs = 0;
    private exit!: SceneExit;

    constructor() {
        super('Result');
    }

    init(data: ResultData) {
        this.play = data;
        // record() returns null only for a non-finite score, which a play never produces; fall back to the saved best.
        const rec = bestStore.record(data.score, waveLabel(data.wave));
        this.best = rec ? rec.best : bestStore.load();
        this.isNew = rec?.isNew ?? false;
    }

    create() {
        const { width, height } = this.scale.gameSize;
        const cx = width / 2;
        this.shownMs = 0;
        fadeInScene(this);
        addLabel(this, cx, height * 0.16, 'GAME OVER', TITLE_FONT_SIZE);
        addLabel(this, cx, height * 0.3, `SCORE ${this.play.score}`, HUD_FONT_SIZE);
        addLabel(this, cx, height * 0.37, `WAVE ${this.play.wave}`, HUD_FONT_SIZE);
        addLabel(this, cx, height * 0.47, formatBest(this.best), HUD_FONT_SIZE, '#ffe680');
        if (this.isNew) addLabel(this, cx, height * 0.53, 'NEW BEST!', HUD_FONT_SIZE, '#ff9f43');

        const gap = 20;
        const dx = (BUTTON_WIDTH + gap) / 2;
        addButton(this, cx - dx, height * 0.8, 'RETRY', () => this.retry(), () => this.accepting());
        addButton(this, cx + dx, height * 0.8, 'TITLE', () => this.toTitle(), () => this.accepting());
        onKeyPress(this, ['ENTER', 'SPACE'], () => this.retry());
        onKeyPress(this, ['ESC'], () => this.toTitle());
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
    }

    update(_time: number, delta: number) {
        this.shownMs += delta;
    }

    /** Nothing acts while the rotate notice shows or just after Result started. */
    private accepting(): boolean {
        return !this.guard.active && resultInputReady(this.shownMs);
    }

    private retry() {
        if (this.accepting()) this.exit.to('Game', {});
    }

    private toTitle() {
        if (this.accepting()) this.exit.to('Title');
    }
}
