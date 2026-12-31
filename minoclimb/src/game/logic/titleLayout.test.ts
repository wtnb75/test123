import { describe, expect, it } from 'vitest';
import { HEIGHT, P, WIDTH } from '../params';
import {
    DEMO_WINDOW, DIFFICULTY_RECTS, onDifficultyIcon, onSecondaryButton, TITLE_LAYOUT, TITLE_SECONDARY_RECT,
} from './titleLayout';

/** The scale Phaser's FIT gives the 360 x 720 canvas in a window of `w` x `h` CSS px. */
const fitScale = (w: number, h: number): number => Math.min(w / WIDTH, h / HEIGHT);
const cssLength = (logical: number, w: number, h: number): number => logical * fitScale(w, h);
const buttonCss = (w: number, h: number): { width: number; height: number } => ({
    width: cssLength(P.START_W, w, h),
    height: cssLength(P.START_H, w, h),
});

describe('fitScale (Phaser FIT)', () => {
    it('is the smaller of the width and height ratios', () => {
        expect(fitScale(375, 550)).toBeCloseTo(0.7639, 4); // height limits
        expect(fitScale(667, 310)).toBeCloseTo(0.4306, 4);
        expect(fitScale(390, 844)).toBeCloseTo(1.0833, 4); // width limits
        expect(fitScale(1280, 720)).toBeCloseTo(1, 9);
    });
});

describe('the hand-worked layout table of the spec', () => {
    const rows: {
        w: number; h: number; name: number; best: number; windowW: number; windowH: number; cell: number;
        buttonW: number; buttonH: number;
    }[] = [
        { w: 375, h: 550, name: 25.2, best: 19.9, windowW: 145.1, windowH: 290.3, cell: 14.5, buttonW: 152.8, buttonH: 48.9 },
        { w: 667, h: 310, name: 14.2, best: 11.2, windowW: 81.8, windowH: 163.6, cell: 8.2, buttonW: 86.1, buttonH: 27.6 },
        { w: 390, h: 844, name: 35.8, best: 28.2, windowW: 205.8, windowH: 411.7, cell: 20.6, buttonW: 216.7, buttonH: 69.3 },
        { w: 1280, h: 720, name: 33.0, best: 26.0, windowW: 190, windowH: 380, cell: 19.0, buttonW: 200, buttonH: 64 },
    ];

    it.each(rows)('matches $w x $h', ({ w, h, name, best, windowW, windowH, cell, buttonW, buttonH }) => {
        expect(cssLength(TITLE_LAYOUT.nameSize, w, h)).toBeCloseTo(name, 1);
        expect(cssLength(TITLE_LAYOUT.bestSize, w, h)).toBeCloseTo(best, 1);
        expect(cssLength(DEMO_WINDOW.width, w, h)).toBeCloseTo(windowW, 1);
        expect(cssLength(DEMO_WINDOW.height, w, h)).toBeCloseTo(windowH, 1);
        expect(cssLength(P.CELL * DEMO_WINDOW.scale, w, h)).toBeCloseTo(cell, 1);
        const button = buttonCss(w, h);
        expect(button.width).toBeCloseTo(buttonW, 1);
        expect(button.height).toBeCloseTo(buttonH, 1);
    });

    it('keeps the difficulty icons at least 44 CSS px on every target screen', () => {
        const sizes: [number, number][] = [[375, 550], [667, 310], [390, 844], [1280, 720]];
        for (const [w, h] of sizes) {
            for (const rect of [DIFFICULTY_RECTS.slow, DIFFICULTY_RECTS.normal]) {
                expect(cssLength(rect.width, w, h)).toBeGreaterThanOrEqual(44);
                expect(cssLength(rect.height, w, h)).toBeGreaterThanOrEqual(44);
            }
        }
        // The smallest of the target screens is 667 x 310: 104 px is 44.8 CSS px there.
        expect(cssLength(DIFFICULTY_RECTS.slow.width, 667, 310)).toBeCloseTo(44.8, 1);
    });

    it('keeps the START button at least 44 CSS px high on the smallest target screen (375 x 550)', () => {
        expect(buttonCss(375, 550).height).toBeGreaterThanOrEqual(44);
    });

    it('keeps the name at least 14 CSS px on every target screen', () => {
        const sizes: [number, number][] = [[375, 550], [667, 310], [390, 844], [1280, 720]];
        for (const [w, h] of sizes) {
            expect(cssLength(TITLE_LAYOUT.nameSize, w, h)).toBeGreaterThanOrEqual(14);
        }
    });

    it('keeps the best record line at least 11 CSS px on every target screen', () => {
        const sizes: [number, number][] = [[375, 550], [667, 310], [390, 844], [1280, 720]];
        for (const [w, h] of sizes) {
            expect(cssLength(TITLE_LAYOUT.bestSize, w, h)).toBeGreaterThanOrEqual(11);
        }
    });
});

describe('the Title layout', () => {
    const nameTop = TITLE_LAYOUT.nameY - TITLE_LAYOUT.nameSize / 2;
    const nameBottom = TITLE_LAYOUT.nameY + TITLE_LAYOUT.nameSize / 2;
    const bestTop = TITLE_LAYOUT.bestY - TITLE_LAYOUT.bestSize / 2;
    const bestBottom = TITLE_LAYOUT.bestY + TITLE_LAYOUT.bestSize / 2;
    const windowBottom = DEMO_WINDOW.y + DEMO_WINDOW.height;
    const buttonTop = TITLE_LAYOUT.buttonY - P.START_H / 2;
    const buttonBottom = TITLE_LAYOUT.buttonY + P.START_H / 2;

    it('stacks the name, the best line, the demo window, the difficulty icons and the button without overlap', () => {
        const slow = DIFFICULTY_RECTS.slow;
        const normal = DIFFICULTY_RECTS.normal;
        expect(nameTop).toBeGreaterThanOrEqual(0);
        expect(nameBottom).toBe(64.5);
        expect(bestTop).toBe(78);
        expect(bestBottom).toBe(104);
        expect(nameBottom).toBeLessThan(bestTop);
        expect(bestBottom).toBeLessThan(DEMO_WINDOW.y);
        expect(windowBottom).toBe(496);
        expect(windowBottom).toBeLessThan(slow.y);
        expect(slow.y).toBe(500);
        expect(slow.y + slow.height).toBe(604);
        expect(slow.y + slow.height).toBeLessThan(buttonTop);
        expect(buttonTop).toBe(640);
        expect(buttonBottom).toBeLessThanOrEqual(HEIGHT);
        // Left (slow) and right (normal) sit side by side, centred on the canvas, without overlap.
        expect(slow.x).toBe(74);
        expect(slow.x + slow.width).toBe(178);
        expect(normal.x).toBe(182);
        expect(normal.x + normal.width).toBe(286);
        expect(slow.x + slow.width).toBeLessThan(normal.x);
        expect(slow.y).toBe(normal.y);
        expect(slow.height).toBe(normal.height);
        expect(slow.x + slow.width / 2 + normal.x + normal.width / 2).toBe(WIDTH);
    });

    it('picks the difficulty by its icon rectangle: left and top included, right and bottom not', () => {
        const slow = DIFFICULTY_RECTS.slow;
        expect(onDifficultyIcon(126, 552)).toBe('slow');
        expect(onDifficultyIcon(234, 552)).toBe('normal');
        expect(onDifficultyIcon(slow.x, slow.y)).toBe('slow');
        expect(onDifficultyIcon(slow.x + slow.width - 0.1, slow.y + slow.height - 0.1)).toBe('slow');
        expect(onDifficultyIcon(slow.x + slow.width, 552)).toBeNull();
        expect(onDifficultyIcon(180, 552)).toBeNull();
        expect(onDifficultyIcon(234, 499)).toBeNull();
        expect(onDifficultyIcon(234, 604)).toBeNull();
        expect(onDifficultyIcon(0, 0)).toBeNull();
    });

    it('keeps the best line, the window and the button inside the canvas, centred', () => {
        expect(bestTop).toBeGreaterThan(0);
        expect(bestBottom).toBeLessThan(DEMO_WINDOW.y);
        expect(DEMO_WINDOW.x).toBeGreaterThanOrEqual(0);
        expect(DEMO_WINDOW.x + DEMO_WINDOW.width).toBeLessThanOrEqual(WIDTH);
        expect(DEMO_WINDOW.x + DEMO_WINDOW.width / 2).toBe(WIDTH / 2);
        expect(DEMO_WINDOW.y).toBe(116);
        expect(TITLE_LAYOUT.centerX - P.START_W / 2).toBeGreaterThanOrEqual(0);
        expect(TITLE_LAYOUT.centerX).toBe(WIDTH / 2);
    });

    describe('the two resume buttons (saved stage 2 or more)', () => {
        const top = TITLE_LAYOUT.resumeY - TITLE_LAYOUT.resumeHeight / 2;
        const bottom = TITLE_LAYOUT.resumeY + TITLE_LAYOUT.resumeHeight / 2;
        const primaryLeft = TITLE_LAYOUT.resumePrimaryX - TITLE_LAYOUT.resumeWidth / 2;
        const primaryRight = TITLE_LAYOUT.resumePrimaryX + TITLE_LAYOUT.resumeWidth / 2;
        const secondaryLeft = TITLE_LAYOUT.resumeSecondaryX - TITLE_LAYOUT.resumeWidth / 2;
        const secondaryRight = TITLE_LAYOUT.resumeSecondaryX + TITLE_LAYOUT.resumeWidth / 2;

        it('sits side by side below the demo window, inside the canvas, without overlap', () => {
            expect(top).toBe(608);
            expect(bottom).toBe(712);
            expect(top).toBeGreaterThan(windowBottom);
            expect(bottom).toBeLessThanOrEqual(HEIGHT);
            expect(primaryLeft).toBe(10);
            expect(primaryRight).toBe(174);
            expect(secondaryLeft).toBe(186);
            expect(secondaryRight).toBe(350);
            expect(primaryRight).toBeLessThan(secondaryLeft);
            expect(primaryLeft).toBeGreaterThanOrEqual(0);
            expect(secondaryRight).toBeLessThanOrEqual(WIDTH);
            expect(primaryLeft).toBe(WIDTH - secondaryRight);
            expect(TITLE_LAYOUT.resumePrimaryX + TITLE_LAYOUT.resumeSecondaryX).toBe(WIDTH);
        });

        it('is at least 44 CSS px in both directions on every target screen', () => {
            const sizes: [number, number][] = [[375, 550], [667, 310], [390, 844], [1280, 720]];
            for (const [w, h] of sizes) {
                expect(cssLength(TITLE_LAYOUT.resumeWidth, w, h)).toBeGreaterThanOrEqual(44);
                expect(cssLength(TITLE_LAYOUT.resumeHeight, w, h)).toBeGreaterThanOrEqual(44);
            }
        });

        it('keeps the labels at least 11 CSS px on every target screen', () => {
            const sizes: [number, number][] = [[375, 550], [667, 310], [390, 844], [1280, 720]];
            for (const [w, h] of sizes) {
                expect(cssLength(TITLE_LAYOUT.resumeLabelSize, w, h)).toBeGreaterThanOrEqual(11);
            }
        });

        it('owns the STAGE 1 button left and top edges, and not its right and bottom edges', () => {
            expect(TITLE_SECONDARY_RECT).toEqual({ x: 186, y: 608, width: 164, height: 104 });
            expect(onSecondaryButton(186, 608)).toBe(true);
            expect(onSecondaryButton(270, 660)).toBe(true);
            expect(onSecondaryButton(349.9, 711.9)).toBe(true);
            expect(onSecondaryButton(350, 660)).toBe(false);
            expect(onSecondaryButton(268, 712)).toBe(false);
            expect(onSecondaryButton(185, 660)).toBe(false);
            expect(onSecondaryButton(268, 607)).toBe(false);
            expect(onSecondaryButton(100, 660)).toBe(false);
        });
    });

    it('shrinks the board by the same factor in both directions', () => {
        expect(DEMO_WINDOW.scale).toBeCloseTo(190 / 360, 9);
        expect(DEMO_WINDOW.width / WIDTH).toBeCloseTo(DEMO_WINDOW.height / HEIGHT, 9);
    });

    it('keeps the parameter constraints of the spec: fade < hold < run', () => {
        expect(P.DEMO_FADE_MS).toBeLessThan(P.DEMO_END_HOLD_MS);
        expect(P.DEMO_END_HOLD_MS).toBeLessThan(P.DEMO_RUN_MS);
    });
});
