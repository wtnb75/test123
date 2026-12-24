import * as Phaser from 'phaser';
const { Scene } = Phaser;
import { BestStore } from 'best-store';
import { GAME_WIDTH, GAME_HEIGHT } from '../core/constants';
import { bestRowText, NEW_RECORD_TEXT, recordRun } from '../core/highScore';

/** One store for the whole page, so the in-memory fallback survives Scene changes. */
export const bestStore = new BestStore('shoot1');

export class GameOver extends Scene {
    constructor() {
        super('GameOver');
    }

    create(data: { score: number }) {
        const score = data?.score ?? 0;
        const result = recordRun(bestStore, score);
        const cx = GAME_WIDTH / 2;
        const cy = GAME_HEIGHT / 2;

        this.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.7);

        this.add.text(cx, cy - 90, 'GAME OVER', {
            fontFamily: 'monospace',
            fontSize: 48,
            color: '#ff4444'
        }).setOrigin(0.5);

        this.add.text(cx, cy - 10, `SCORE: ${score}`, {
            fontFamily: 'monospace',
            fontSize: 32,
            color: '#ffffff'
        }).setOrigin(0.5);

        if (result.best !== null) {
            this.add.text(cx, cy + 45, bestRowText(result.best), {
                fontFamily: 'monospace',
                fontSize: 28,
                color: '#ffe680'
            }).setOrigin(0.5);
        }

        if (result.isNew) {
            this.add.text(cx, cy + 90, NEW_RECORD_TEXT, {
                fontFamily: 'monospace',
                fontSize: 24,
                color: '#ff9f43'
            }).setOrigin(0.5);
        }

        this.add.text(cx, cy + 140, 'Press R or Tap to Retry', {
            fontFamily: 'monospace',
            fontSize: 22,
            color: '#aaaaaa'
        }).setOrigin(0.5);

        // キーボード
        const keyR = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.R);
        keyR.once('down', () => this.scene.start('Game'));

        // タッチ / クリック
        this.input.once('pointerdown', () => this.scene.start('Game'));
    }
}
