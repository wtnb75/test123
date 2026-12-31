import { onKeyDown, resultInputReady } from 'input';
import { type GameObjects, Scale, Scene } from 'phaser';
import { SceneExit } from 'scene';
import { copyText } from '../logic/clipboard';
import { DEFAULT_KIFU_CONFIG, formatKifu } from '../logic/kifu';
import { rectCenter, resultLayout } from '../logic/layout';
import { CPU_LEVEL_KEY, parseLevel } from '../logic/level';
import { resultTexts } from '../logic/messages';
import type { GameMode } from '../logic/mode';
import type { Move } from '../logic/moves';
import type { GameState } from '../logic/rules';
import { FONT_BUTTON, FONT_RESULT_INFO, FONT_RESULT_WINNER } from '../params';
import { isKifuOverlayOpen, showKifuOverlay } from './kifuOverlay';
import { addButton, addLabel, applyScreenSize, COLOR, RotateGuard, screenSizeChanged } from './ui';

export interface ResultData {
    /** The finished game (its `outcome` is set). */
    state: GameState;
    /** Every move of the game, in order (what the record is written from). */
    record: Move[];
    /** Against the CPU, or two players on this device. */
    mode: GameMode;
}

const COPIED_TEXT = '棋譜をコピーした';
const COPIED_FLASH_MS = 150;

export class Result extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private data0!: ResultData;
    private copyStatus!: GameObjects.Text;
    private kifu = '';
    /** Milliseconds since Result started, summed from the frame deltas. */
    private shownMs = 0;
    /** False once the Scene has shut down: a copy that finishes later must not touch its objects. */
    private alive = false;

    constructor() {
        super('Result');
    }

    init(data: ResultData) {
        this.data0 = data;
    }

    create() {
        this.shownMs = 0;
        const { width, height } = applyScreenSize(this);
        const layout = resultLayout(height);
        const level = parseLevel(this.registry.get(CPU_LEVEL_KEY));
        const mode = this.data0.mode;
        const texts = resultTexts(this.data0.state, level, mode);
        const cx = width / 2;
        addLabel(this, cx, layout.winnerY, texts.winner, FONT_RESULT_WINNER, COLOR.accent);
        if (texts.level) addLabel(this, cx, layout.levelY, texts.level, FONT_RESULT_INFO);
        addLabel(this, cx, layout.reasonY, texts.reason, FONT_RESULT_INFO);
        addLabel(this, cx, layout.countsY, texts.counts, FONT_RESULT_INFO);
        addLabel(this, cx, layout.pliesY, texts.plies, FONT_RESULT_INFO);
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        this.kifu = formatKifu(this.data0.record, DEFAULT_KIFU_CONFIG, mode, this.data0.state.outcome?.reason === 'resign');
        this.copyStatus = addLabel(this, cx, layout.copyStatusY, '', FONT_BUTTON, COLOR.accent);
        const accepting = () => !this.guard.active && !isKifuOverlayOpen() && resultInputReady(this.shownMs);
        addButton(this, layout.review, '感想戦', () => this.review(), accepting);
        addButton(this, layout.copy, '棋譜をコピー', () => void this.copy(), accepting);
        addButton(this, layout.again, 'もう一度', () => this.again(), accepting);
        addButton(this, layout.title, 'タイトルへ', () => this.toTitle(), accepting);
        onKeyDown(this, (key) => {
            if (!accepting()) return;
            if (key === 'Enter') this.again();
            else if (key === 'Escape') this.toTitle();
            else if (key === 'c' || key === 'C') void this.copy();
        });
        this.alive = true;
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => {
            this.alive = false;
            this.scale.off(Scale.Events.RESIZE, this.onResize, this);
        });

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Result' },
                mode: { get: () => this.data0.mode },
                winner: { get: () => this.data0.state.outcome?.winner },
                level: { get: () => level },
                guard: { get: () => this.guard.active },
                kifu: { get: () => this.kifu },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                buttons: {
                    get: () => ({
                        review: rectCenter(layout.review),
                        copy: rectCenter(layout.copy),
                        again: rectCenter(layout.again),
                        title: rectCenter(layout.title),
                    }),
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    update(_time: number, delta: number) {
        this.shownMs += delta;
    }

    private onResize() {
        // Rebuild at the new logical size, keeping the same result.
        if (screenSizeChanged(this)) this.exit.to('Result', this.data0);
    }

    /** Copies the record; when the clipboard cannot be written, shows it as text to select instead. */
    private async copy() {
        if (this.guard.active) return;
        const ok = await copyText(this.kifu);
        if (!this.alive) return;
        if (ok) {
            this.copyStatus.setText(COPIED_TEXT);
            this.tweens.add({ targets: this.copyStatus, alpha: { from: 0.3, to: 1 }, duration: COPIED_FLASH_MS });
        } else {
            this.copyStatus.setText('');
            showKifuOverlay(this.kifu);
        }
    }

    private review() {
        if (!this.guard.active) {
            this.exit.to('Review', { finalState: this.data0.state, record: this.data0.record, mode: this.data0.mode });
        }
    }

    private again() {
        if (!this.guard.active) this.exit.to('Game');
    }

    private toTitle() {
        if (!this.guard.active) this.exit.to('Title');
    }
}
