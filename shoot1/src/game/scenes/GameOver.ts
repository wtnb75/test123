import { resultInputReady } from 'input';
import * as Phaser from 'phaser';
const { Scene } = Phaser;
import { BestStore } from 'best-store';
import { GAME_WIDTH, GAME_HEIGHT } from '../core/constants';
import { bestRowText, NEW_RECORD_TEXT, recordRun } from '../core/highScore';
import { RotateGuard } from './rotateGuard';

/** One store for the whole page, so the in-memory fallback survives Scene changes. */
export const bestStore = new BestStore('shoot1');

export class GameOver extends Scene {
    private rotateGuard!: RotateGuard;
    private leaving = false;
    /** Milliseconds since GameOver started, summed from the frame deltas. */
    private shownMs = 0;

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

        // The rotate notice is above everything and takes input while it shows (docs/spec.md 画面の大きさと回転の案内).
        this.rotateGuard = new RotateGuard(this);
        this.leaving = false;
        this.shownMs = 0;
        const retry = () => {
            if (this.rotateGuard.active || this.leaving || !resultInputReady(this.shownMs)) return;
            this.leaving = true;
            this.scene.start('Game');
        };

        // キーボード
        const keyR = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.R);
        keyR.on('down', retry);

        // タッチ / クリック
        this.input.on('pointerdown', retry);
        this.events.once('shutdown', () => {
            keyR.off('down', retry);
            this.input.off('pointerdown', retry);
        });

        if (import.meta.env.DEV) {
            // QA only (scripts/qa): whether the rotate notice is up and which Scene this is.
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => this },
                guard: { get: () => this.rotateGuard.active }
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
            this.events.once('shutdown', () => {
                delete (window as unknown as Record<string, unknown>).__qa;
            });
        }
    }

    update(_time: number, delta: number) {
        this.shownMs += delta;
    }
}
