import { resultInputReady } from 'input';
import { Scene } from 'phaser';
import type { GameConfig, KogoEntry } from '../logic/types';
import {
    RESULT_REVIEW_BUTTON_Y,
    RESULT_WIDE_BUTTON_WIDTH_RATIO,
    resultLayout,
    resultReviewLabel,
    resultTexts,
    uniqueEntries,
    type RetryGameData,
} from '../logic/retry';
import { SCREEN_HEIGHT_MIN_PX, centeredOffsetY } from '../logic/screen';
import { bestBoard, recordAccuracy } from '../logic/best';
import { applyScreenSize } from './screenSize';
import { RotateGuard } from './rotateGuard';

/** The best-accuracy row (docs/spec.md "Result Scene"): between the stats block and the review button. */
export const BEST_ROW_Y = 440;
/** Best accuracy row font: 24 logical px is 13.8 px on the smallest screen (375 x 550, scale 0.573). */
export const BEST_ROW_FONT_PX = 24;

interface ResultData {
    correctCount?: number;
    totalCount?: number;
    wrongEntries?: KogoEntry[];
    correctEntries?: KogoEntry[];
    maxStreak?: number;
    config?: GameConfig;
    isRetry?: boolean;
}

export class Result extends Scene {
    private correctCount = 0;
    private totalCount = 0;
    private wrongEntries: KogoEntry[] = [];
    private correctEntries: KogoEntry[] = [];
    private maxStreak = 0;
    private config!: GameConfig;
    private isRetry = false;
    private rotateGuard!: RotateGuard;
    /** Milliseconds since Result started, summed from the frame deltas. */
    private shownMs = 0;

    constructor() {
        super('Result');
    }

    init(data: ResultData) {
        this.correctCount = data.correctCount ?? 0;
        this.totalCount = data.totalCount ?? 0;
        this.wrongEntries = data.wrongEntries ?? [];
        this.correctEntries = data.correctEntries ?? [];
        this.maxStreak = data.maxStreak ?? 0;
        this.config = data.config ?? { langMode: { tile: 'kogo', slot: 'jp' }, difficulty: 'normal', questionCount: 20 };
        this.isRetry = data.isRetry ?? false;
    }

    create() {
        this.shownMs = 0;
        applyScreenSize(this);
        const { width, height: screenHeight } = this.cameras.main;
        // The layout is for 540 x 960; a taller screen gets the spare height split above and below
        const height = SCREEN_HEIGHT_MIN_PX;
        this.cameras.main.setScroll(0, -centeredOffsetY(screenHeight, height));
        this.cameras.main.setBackgroundColor('#2b2d42');

        const missedEntries = uniqueEntries(this.wrongEntries);
        const layout = resultLayout(missedEntries.length);
        const texts = resultTexts(this.isRetry, missedEntries.length);

        this.add.text(width / 2, height * 0.1, texts.heading, {
            color: '#f1faee',
            fontFamily: 'sans-serif',
            fontSize: '40px',
            fontStyle: 'bold',
        }).setOrigin(0.5);

        const incorrectCount = this.totalCount - this.correctCount;
        const pct = this.totalCount > 0
            ? ((this.correctCount / this.totalCount) * 100).toFixed(1)
            : '0.0';

        this.add.text(width / 2, height * 0.3, [
            `出題数:   ${this.totalCount}問`,
            `正答数:   ${this.correctCount}問`,
            `不正答数: ${incorrectCount}問`,
            `正答率:  ${pct} %`,
            `最大連続正解: ${this.maxStreak}問`,
        ].join('\n'), {
            color: '#edf2f4',
            fontFamily: 'sans-serif',
            fontSize: '24px',
            lineSpacing: 16,
        }).setOrigin(0.5);

        // A retry round leaves the best alone (docs/spec/retry-missed.md): it does not record or show it.
        if (!this.isRetry) {
            const best = recordAccuracy(bestBoard, this.config.difficulty, this.correctCount, this.totalCount);
            this.add.text(width / 2, BEST_ROW_Y, best.text, {
                color: best.isNew ? '#ffd166' : '#edf2f4',
                fontFamily: 'sans-serif',
                fontSize: `${BEST_ROW_FONT_PX}px`,
                fontStyle: best.isNew ? 'bold' : 'normal',
            }).setOrigin(0.5);
        }

        const reviewLabel = resultReviewLabel(missedEntries.length, uniqueEntries(this.correctEntries).length);
        const reviewBtn = this.add.rectangle(width / 2, RESULT_REVIEW_BUTTON_Y, width * RESULT_WIDE_BUTTON_WIDTH_RATIO, 64, 0x778da9)
            .setInteractive({ useHandCursor: true });
        this.add.text(width / 2, RESULT_REVIEW_BUTTON_Y, reviewLabel, {
            color: '#f1faee',
            fontFamily: 'sans-serif',
            fontSize: '20px',
        }).setOrigin(0.5);
        reviewBtn.on('pointerdown', () => {
            if (!resultInputReady(this.shownMs)) return;
            this.scene.start('Review', {
                wrongEntries: this.wrongEntries,
                correctEntries: this.correctEntries,
                config: this.config,
                isRetry: this.isRetry,
            });
        });

        if (layout.showRetry) {
            const retryWidth = width * RESULT_WIDE_BUTTON_WIDTH_RATIO;
            const retryRoundBtn = this.add.rectangle(width / 2, layout.retryY, retryWidth, layout.retryHeight, 0xffd166)
                .setInteractive({ useHandCursor: true });
            this.add.text(width / 2, layout.retryY, texts.retryLabel, {
                color: '#14213d',
                fontFamily: 'sans-serif',
                fontSize: '22px',
                fontStyle: 'bold',
                align: 'center',
                wordWrap: { width: retryWidth - 24, useAdvancedWrap: true },
            }).setOrigin(0.5);
            retryRoundBtn.on('pointerdown', () => {
                if (!resultInputReady(this.shownMs)) return;
                const data: RetryGameData = { ...this.config, retryEntries: missedEntries };
                this.scene.start('Game', data);
            });
        }

        const nextButtonY = layout.bottomRowY;

        const retryBtn = this.add.rectangle(width / 2 - width * 0.26, nextButtonY, width * 0.44, 60, 0x8ac926)
            .setInteractive({ useHandCursor: true });
        this.add.text(width / 2 - width * 0.26, nextButtonY, texts.restartLabel, {
            color: '#14213d',
            fontFamily: 'sans-serif',
            fontSize: '22px',
            fontStyle: 'bold',
        }).setOrigin(0.5);
        retryBtn.on('pointerdown', () => {
            if (!resultInputReady(this.shownMs)) return;
            this.scene.start('Game', this.config);
        });

        const titleBtn = this.add.rectangle(width / 2 + width * 0.26, nextButtonY, width * 0.44, 60, 0x415a77)
            .setInteractive({ useHandCursor: true });
        this.add.text(width / 2 + width * 0.26, nextButtonY, 'タイトルへ', {
            color: '#f1faee',
            fontFamily: 'sans-serif',
            fontSize: '22px',
        }).setOrigin(0.5);
        titleBtn.on('pointerdown', () => {
            if (!resultInputReady(this.shownMs)) return;
            this.scene.start('Title');
        });
        this.rotateGuard = new RotateGuard(this);
        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Result' },
                rotateActive: { get: () => this.rotateGuard.active },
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
