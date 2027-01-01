import { resultInputReady } from 'input';
import { Input, Scene } from 'phaser';
import { NEW_BEST_LABEL, bestBoard, formatBest } from '../logic/best';
import { BG_COLOR, CANVAS_W, FADE_TIME, WAVE_MAX } from '../logic/config';
import { RESULT_BUTTONS, resultActionAt, type ResultAction } from '../logic/menu';
import { computeScore } from '../logic/wave';
import type { ResultData } from './Game';
import { BOARD_COLOR, UI_COLOR } from './palette';
import { RotateGuard } from './rotateGuard';

const FONT = 'sans-serif';
const BUTTON_LABELS: Readonly<Record<ResultAction, string>> = { retry: 'RETRY', title: 'TITLE' };
/** Centres (y) of the Result texts; they stay clear of the buttons (y 660 and 800) at 375 x 550. */
const TITLE_Y = 290;
const ROW_Y = 386;
const ROW_STEP = 54;
const NEW_BEST_Y = 600;

export class Result extends Scene {
    private guard!: RotateGuard;
    /** Milliseconds since Result started, summed from the frame deltas. */
    private shownMs = 0;

    constructor() {
        super('Result');
    }

    create(data: ResultData) {
        const cx = CANVAS_W / 2;
        this.shownMs = 0;
        const score = computeScore(data.kills, data.lives, data.cleared, data.bossKills);
        // Record once when Result starts, for both a clear and a game over.
        const best = bestBoard.record(data.mapId, score);

        this.cameras.main.setBackgroundColor(BG_COLOR);
        this.cameras.main.fadeIn(FADE_TIME * 1000, 0, 0, 0);
        this.add
            .text(cx, TITLE_Y, data.cleared ? 'CLEAR!' : 'GAME OVER', {
                fontFamily: FONT,
                fontSize: 64,
                color: data.cleared ? '#ffe082' : '#ff5252',
                fontStyle: 'bold'
            })
            .setOrigin(0.5);
        const lines = [`SCORE ${score}`, `KILLS ${data.kills}`, `WAVE ${data.wave}/${WAVE_MAX}`, formatBest(best.best)];
        lines.forEach((line, i) => {
            this.add.text(cx, ROW_Y + i * ROW_STEP, line, { fontFamily: FONT, fontSize: i === 0 ? 40 : 30, color: '#ffffff' }).setOrigin(0.5);
        });
        if (best.isNew) {
            this.add.text(cx, NEW_BEST_Y, NEW_BEST_LABEL, { fontFamily: FONT, fontSize: 30, color: '#ffb74d' }).setOrigin(0.5);
        }
        for (const action of Object.keys(RESULT_BUTTONS) as ResultAction[]) {
            const b = RESULT_BUTTONS[action];
            const color = action === 'retry' ? BOARD_COLOR.buttonSelected : BOARD_COLOR.button;
            const border = action === 'retry' ? UI_COLOR.buttonSelectedBorder : BOARD_COLOR.buttonBorder;
            this.add
                .graphics()
                .fillStyle(color)
                .fillRoundedRect(b.x, b.y, b.w, b.h, 12)
                .lineStyle(2, border)
                .strokeRoundedRect(b.x, b.y, b.w, b.h, 12);
            this.add.text(cx, b.y + b.h / 2, BUTTON_LABELS[action], { fontFamily: FONT, fontSize: 32, color: '#ffffff' }).setOrigin(0.5);
        }

        this.guard = new RotateGuard(this);
        const onPointerDown = (pointer: Input.Pointer) => {
            // Ignore taps right after the switch so a burst of taps during the wave doesn't act instantly.
            if (this.guard.active || !resultInputReady(this.shownMs)) return;
            const action = resultActionAt(pointer.x, pointer.y);
            if (!action) return;
            this.input.off('pointerdown', onPointerDown);
            this.scene.start(action === 'retry' ? 'Game' : 'Title', { mapId: data.mapId });
        };
        this.input.on('pointerdown', onPointerDown);
        this.events.once('shutdown', () => this.input.off('pointerdown', onPointerDown));

        // Dev-only QA hook (not in the production bundle).
        if (import.meta.env.DEV) {
            const guardActive = () => this.guard.active;
            (window as unknown as { __qa: unknown }).__qa = {
                scene: 'Result',
                get guard() {
                    return guardActive();
                }
            };
        }
    }

    update(_time: number, delta: number) {
        this.shownMs += delta;
    }
}
