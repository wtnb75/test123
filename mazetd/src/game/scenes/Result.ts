import { Input, Scene } from 'phaser';
import { BG_COLOR, CANVAS_H, CANVAS_W, FADE_TIME, RESULT_INPUT_DELAY, WAVE_MAX } from '../logic/config';
import { RESULT_BUTTONS, resultActionAt, type ResultAction } from '../logic/menu';
import { computeScore } from '../logic/wave';
import type { ResultData } from './Game';
import { BOARD_COLOR } from './palette';

const FONT = 'sans-serif';
const BUTTON_LABELS: Readonly<Record<ResultAction, string>> = { retry: 'もう一度', title: 'タイトルへ' };

export class Result extends Scene {
    constructor() {
        super('Result');
    }

    create(data: ResultData) {
        const cx = CANVAS_W / 2;
        const cy = CANVAS_H / 2;
        const score = computeScore(data.kills, data.lives, data.cleared, data.bossKills);

        this.cameras.main.setBackgroundColor(BG_COLOR);
        this.cameras.main.fadeIn(FADE_TIME * 1000, 0, 0, 0);
        this.add
            .text(cx, cy - 160, data.cleared ? 'クリア！' : 'ゲームオーバー', {
                fontFamily: FONT,
                fontSize: 64,
                color: data.cleared ? '#ffe082' : '#ff5252',
                fontStyle: 'bold'
            })
            .setOrigin(0.5);
        const lines = [`スコア ${score}`, `撃破数 ${data.kills}`, `到達ウェーブ ${data.wave}/${WAVE_MAX}`];
        lines.forEach((line, i) => {
            this.add.text(cx, cy - 40 + i * 56, line, { fontFamily: FONT, fontSize: i === 0 ? 40 : 30, color: '#ffffff' }).setOrigin(0.5);
        });
        for (const action of Object.keys(RESULT_BUTTONS) as ResultAction[]) {
            const b = RESULT_BUTTONS[action];
            const color = action === 'retry' ? BOARD_COLOR.buttonSelected : BOARD_COLOR.button;
            this.add.graphics().fillStyle(color).fillRoundedRect(b.x, b.y, b.w, b.h, 12);
            this.add.text(cx, b.y + b.h / 2, BUTTON_LABELS[action], { fontFamily: FONT, fontSize: 32, color: '#ffffff' }).setOrigin(0.5);
        }

        const onPointerDown = (pointer: Input.Pointer) => {
            const action = resultActionAt(pointer.x, pointer.y);
            if (!action) return;
            this.input.off('pointerdown', onPointerDown);
            this.scene.start(action === 'retry' ? 'Game' : 'Title', { mapId: data.mapId });
        };
        // Ignore taps right after the switch so a burst of taps during the wave doesn't act instantly.
        this.time.delayedCall(RESULT_INPUT_DELAY * 1000, () => this.input.on('pointerdown', onPointerDown));
        this.events.once('shutdown', () => this.input.off('pointerdown', onPointerDown));

        // Dev-only QA hook (not in the production bundle).
        if (import.meta.env.DEV) (window as unknown as { __qa: unknown }).__qa = { scene: 'Result' };
    }
}
