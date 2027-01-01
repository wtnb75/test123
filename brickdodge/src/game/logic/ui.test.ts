import { BestStore, type KeyValueStorage } from 'best-store';
import { fitScale } from 'screen';
import { describe, expect, it } from 'vitest';
import { PADDLE_HEIGHT, PADDLE_Y, SCREEN_WIDTH } from '../params';
import { loadBest, saveBest, settle } from './best';
import { Controls, isControlKey, isForPage, releaseWasLost } from './controls';
import {
    clampCenter,
    computeScreenSize,
    HUD,
    inBox,
    MAIN_FONT,
    PAUSE_LAYOUT,
    RESULT_ICON_SIZE,
    RESULT_LAYOUT,
    RESULT_PANEL,
    RESULT_TITLE_BUTTON,
    SUB_FONT,
    TITLE_LAYOUT,
    titleOffset,
} from './layout';
import { accepting, keyAction, pressAction } from './result';
import { createState } from './state';
import { FIGURE_BOUNDS } from './titleFigure';

describe('best score', () => {
    const memory = (): KeyValueStorage => {
        const data = new Map<string, string>();
        return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
    };

    it('saves the first run and then only higher totals', () => {
        const storage = memory();
        const store = new BestStore('brickdodge', { storage: () => storage });
        expect(loadBest(store)).toBeNull();
        expect(saveBest(120, store)).toBe(true);
        expect(saveBest(120, store)).toBe(false);
        expect(saveBest(90, store)).toBe(false);
        expect(saveBest(500, store)).toBe(true);
        expect(loadBest(store)).toBe(500);
        expect(storage.getItem('brickdodge.best')).toContain('"label":"SCORE 500"');
    });

    it.each([
        ['hit', 0, 70],
        ['hit', 1, 1070],
        ['clear', 3, 3070],
    ] as const)('saves the total of a run that ended in %s with %s stages cleared', (result, escapes, total) => {
        const store = new BestStore('brickdodge', { storage: () => memory() });
        const state = Object.assign(createState(), { steps: 240, stomps: 1, escapes, result });
        expect(settle(state, store)).toMatchObject({ points: { total }, isNew: true });
        expect(loadBest(store)).toBe(total);
    });

    it('keeps the best in memory when storage is unavailable', () => {
        const store = new BestStore('brickdodge', { storage: () => null });
        expect(saveBest(70, store)).toBe(true);
        expect(loadBest(store)).toBe(70);
    });

    it('uses the shared store by default', () => {
        expect(loadBest()).toBeNull();
        expect(saveBest(10)).toBe(true);
    });
});

describe('controls', () => {
    const jumps = (c: Controls) => c.read().jump;

    it('knows the control keys', () => {
        expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].every(isControlKey)).toBe(true);
        expect(isControlKey('Enter')).toBe(false);
    });

    it('holds keys until released', () => {
        const c = new Controls();
        c.keyDown('ArrowLeft');
        c.keyDown('Space');
        expect(c.read()).toEqual({ left: true, right: false, jump: true });
        c.keyUp('ArrowLeft');
        c.keyUp('Space');
        c.keyDown('ArrowUp');
        c.keyDown('ArrowRight');
        expect(c.read()).toEqual({ left: false, right: true, jump: true });
    });

    it.each(['Space', 'ArrowUp'] as const)('jumps for a %s tap that ends before the next step', (code) => {
        const c = new Controls();
        c.keyDown(code);
        c.keyUp(code);
        expect(jumps(c)).toBe(true);
        c.tick(1 / 120);
        expect(jumps(c)).toBe(false);
    });

    it('starts a new drag when the same pointer goes down again after a lost release', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerDown(1, 400, 500, 1000);
        expect(jumps(c)).toBe(false);
        c.pointerMove(1, 380, 500);
        expect(c.read()).toMatchObject({ left: true, right: false });
    });

    it('leaves shortcuts and Enter on a focused link to the page', () => {
        const key = { ctrlKey: false, metaKey: false, altKey: false, target: null, code: 'Enter' };
        expect(isForPage(key)).toBe(false);
        expect(isForPage({ ...key, target: { tagName: 'BODY' } })).toBe(false);
        expect(isForPage({ ...key, target: { tagName: 'A' } })).toBe(true);
        expect(isForPage({ ...key, target: { tagName: 'A' }, code: 'Space' })).toBe(false);
        for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) expect(isForPage({ ...key, [modifier]: true })).toBe(true);
    });

    it.each([
        ['mouse', 0, true],
        ['mouse', 2, true],
        ['mouse', 1, false],
        ['mouse', 3, false],
        ['touch', 0, false],
    ])('a moving %s with buttons %s has lost its release: %s', (pointerType, buttons, lost) => {
        expect(releaseWasLost({ pointerType, buttons })).toBe(lost);
    });

    it('lets go of held keys without dropping the steering finger', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 140, 500);
        c.keyDown('ArrowLeft');
        c.releaseKeys();
        expect(c.read()).toMatchObject({ left: false, right: true });
    });

    it('steers only once the finger is 16 px from the anchor', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 115, 500);
        expect(c.read().right).toBe(false);
        c.pointerMove(1, 116, 500);
        expect(c.read().right).toBe(true);
    });

    it('drags the anchor along, so a 40 px move back reverses', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 300, 500);
        c.pointerMove(1, 261, 500);
        expect(c.read().left).toBe(false);
        c.pointerMove(1, 260, 500);
        expect(c.read()).toMatchObject({ left: true, right: false });
    });

    it.each([
        [219, 0, true],
        [220, 0, false],
        [100, 15.9, true],
        [100, 16, false],
    ])('a release after %s ms and %s px of travel is a tap: %s', (ms, travel, tap) => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 1000);
        c.pointerMove(1, 100 + travel, 500);
        c.pointerUp(1, 1000 + ms);
        expect(jumps(c)).toBe(tap);
        expect(c.read().right).toBe(false);
    });

    it('is not a tap when the finger went far and came back', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 130, 500);
        c.pointerMove(1, 100, 500);
        c.pointerUp(1, 100);
        expect(jumps(c)).toBe(false);
    });

    it('jumps on a swipe of more than 50 px up, measured from the lowest point', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 100, 450);
        expect(jumps(c)).toBe(false);
        c.pointerMove(1, 100, 449);
        expect(jumps(c)).toBe(true);
        c.consumeJump();
        c.pointerMove(1, 100, 600);
        c.pointerMove(1, 100, 549);
        expect(jumps(c)).toBe(true);
    });

    it('needs another 50 px after a swipe before it jumps again', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 100, 440);
        c.consumeJump();
        c.pointerMove(1, 100, 430);
        expect(jumps(c)).toBe(false);
    });

    it('keeps steering sideways through a swipe', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerMove(1, 140, 400);
        expect(c.read()).toMatchObject({ right: true, jump: true });
    });

    it('jumps at once on a second finger, which never steers', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerDown(2, 400, 500, 0);
        expect(jumps(c)).toBe(true);
        c.pointerMove(2, 500, 500);
        c.pointerUp(1, 999);
        c.pointerMove(2, 600, 500);
        expect(c.read()).toMatchObject({ left: false, right: false });
    });

    it('ignores the release of another finger and a release with none down', () => {
        const c = new Controls();
        c.pointerUp(1, 0);
        c.pointerDown(1, 100, 500, 0);
        c.pointerUp(2, 10);
        expect(jumps(c)).toBe(false);
    });

    it('does not tap when the system cancels the finger', () => {
        const c = new Controls();
        c.pointerDown(1, 100, 500, 0);
        c.pointerCancel(2);
        c.pointerCancel(1);
        c.pointerUp(1, 10);
        expect(jumps(c)).toBe(false);
    });

    it('remembers a tap for 0.12 s', () => {
        const c = new Controls();
        c.pointerDown(1, 0, 0, 0);
        c.pointerUp(1, 10);
        c.tick(0.11);
        expect(jumps(c)).toBe(true);
        c.tick(0.02);
        expect(jumps(c)).toBe(false);
    });

    it('forgets everything on reset', () => {
        const c = new Controls();
        c.keyDown('ArrowLeft');
        c.pointerDown(1, 0, 0, 0);
        c.pointerDown(2, 0, 0, 0);
        c.reset();
        expect(c.read()).toEqual({ left: false, right: false, jump: false });
        // The next finger steers, so the old one was forgotten.
        c.pointerDown(3, 0, 0, 0);
        c.pointerMove(3, 40, 0);
        expect(c.read()).toEqual({ left: false, right: true, jump: false });
    });
});

describe('result input', () => {
    const middle = { x: RESULT_TITLE_BUTTON.x + 1, y: RESULT_TITLE_BUTTON.y + 1 };

    it('accepts nothing before 500 ms', () => {
        expect(accepting(0.499)).toBe(false);
        expect(accepting(0.5)).toBe(true);
        expect(pressAction(0.499, 0, 0)).toBeNull();
        expect(keyAction(0.499, 'Space')).toBeNull();
    });

    it('goes to the title from its button and retries from anywhere else', () => {
        expect(pressAction(1, middle.x, middle.y)).toBe('title');
        expect(pressAction(1, 5, 5)).toBe('retry');
    });

    it.each([
        ['Escape', 'title'],
        ['Space', 'retry'],
        ['Enter', 'retry'],
        ['KeyA', null],
    ])('maps %s to %s', (code, action) => {
        expect(keyAction(1, code)).toBe(action);
    });
});

describe('layout', () => {
    it.each([
        [375, 550, 960],
        [667, 310, 960],
        [390, 844, 1169],
        [1280, 720, 960],
        [300, 900, 1170],
    ])('a %s x %s viewport gets height %s with readable text', (w, h, height) => {
        const size = computeScreenSize(w, h);
        expect(size).toEqual({ width: 540, height });
        const scale = fitScale(w, h, size);
        expect(MAIN_FONT * scale).toBeGreaterThanOrEqual(14);
        expect(SUB_FONT * scale).toBeGreaterThanOrEqual(11);
    });

    it('keeps the title and result buttons large enough to tap on the smallest screen', () => {
        const scale = fitScale(667, 310, computeScreenSize(667, 310));
        expect(TITLE_LAYOUT.startH * scale).toBeGreaterThanOrEqual(44);
        expect(RESULT_TITLE_BUTTON.h * scale).toBeGreaterThanOrEqual(44);
    });

    it('includes the edges of a box', () => {
        const box = { x: 10, y: 20, w: 30, h: 40 };
        expect(inBox(10, 20, box) && inBox(40, 60, box)).toBe(true);
        expect([inBox(9, 30, box), inBox(41, 30, box), inBox(20, 19, box), inBox(20, 61, box)]).toEqual([false, false, false, false]);
    });

    /** Estimated text width: digits 0.556 em, space and slash 0.28 em, upper-case letters up to 0.75 em. */
    const estimatedWidth = (text: string, fontPx: number): number =>
        [...text].reduce((sum, ch) => sum + (/[0-9]/.test(ch) ? 0.556 : ch === ' ' || ch === '/' ? 0.28 : 0.75), 0) * fontPx;

    it('fits a five-digit score, stage and best in the HUD (estimated glyph widths)', () => {
        const score = estimatedWidth('SCORE 12345', MAIN_FONT);
        const stage = estimatedWidth('STAGE 1/3', SUB_FONT);
        const best = estimatedWidth('BEST 12345', MAIN_FONT);
        expect(score + stage + 2 * HUD.margin).toBeLessThan(SCREEN_WIDTH);
        expect(best + 2 * HUD.margin).toBeLessThan(SCREEN_WIDTH);
    });

    it('keeps text on screen', () => {
        expect(clampCenter(5, 100)).toBe(50);
        expect(clampCenter(538, 100)).toBe(490);
        expect(clampCenter(270, 100)).toBe(270);
    });

    it('keeps the HUD rows on screen and above the paddle without overlap', () => {
        expect(HUD.scoreY - MAIN_FONT / 2).toBeGreaterThanOrEqual(0);
        expect(HUD.stageY - SUB_FONT / 2).toBeGreaterThanOrEqual(0);
        expect(HUD.scoreY + MAIN_FONT / 2).toBeLessThanOrEqual(HUD.bestY - MAIN_FONT / 2);
        expect(HUD.bestY + MAIN_FONT / 2).toBeLessThan(PADDLE_Y - PADDLE_HEIGHT / 2);
    });

    it('lays the result heading, rows, total, new best and retry inside the panel without overlap', () => {
        const top = RESULT_PANEL.y - RESULT_PANEL.h / 2;
        const bottom = RESULT_PANEL.y + RESULT_PANEL.h / 2;
        const left = RESULT_PANEL.w === SCREEN_WIDTH ? 0 : (SCREEN_WIDTH - RESULT_PANEL.w) / 2;
        const right = left + RESULT_PANEL.w;
        let cursor = top;
        const fit = (centerY: number, fontPx: number) => {
            const boxTop = centerY - fontPx / 2;
            const boxBottom = centerY + fontPx / 2;
            expect(boxTop).toBeGreaterThanOrEqual(cursor);
            expect(boxBottom).toBeLessThanOrEqual(bottom);
            cursor = boxBottom;
        };
        fit(RESULT_LAYOUT.headingY, MAIN_FONT);
        for (let i = 0; i < 4; i++) fit(RESULT_LAYOUT.rowStartY + i * RESULT_LAYOUT.rowGap, MAIN_FONT);
        fit(RESULT_LAYOUT.totalY, MAIN_FONT);
        fit(RESULT_LAYOUT.newBestY, SUB_FONT);
        fit(RESULT_LAYOUT.retryY, SUB_FONT);
        expect(cursor).toBeLessThanOrEqual(RESULT_TITLE_BUTTON.y);
        expect(RESULT_TITLE_BUTTON.y + RESULT_TITLE_BUTTON.h).toBeLessThanOrEqual(bottom);
        // The row icons and values sit inside the panel, side by side without touching.
        expect(RESULT_LAYOUT.iconX - RESULT_ICON_SIZE / 2).toBeGreaterThanOrEqual(left);
        expect(RESULT_LAYOUT.iconX + RESULT_ICON_SIZE / 2).toBeLessThan(RESULT_LAYOUT.rowTextX);
        // A four-digit value with the plus sign still ends inside the panel.
        expect(RESULT_LAYOUT.rowTextX + estimatedWidth('+1000', MAIN_FONT)).toBeLessThan(right);
    });

    it.each([
        [375, 550, 960],
        [667, 310, 960],
        [390, 844, 1169],
        [1280, 720, 960],
    ])('fits the pause title and play badge on %s x %s (logical height %s) without overlap', (w, h, height) => {
        const size = computeScreenSize(w, h);
        expect(size.height).toBe(height);
        const scale = fitScale(w, h, size);
        const titleY = size.height / 2 + PAUSE_LAYOUT.titleOffset;
        const iconY = size.height / 2 + PAUSE_LAYOUT.iconOffset;
        expect(PAUSE_LAYOUT.titleSize * scale).toBeGreaterThanOrEqual(14);
        expect(titleY - PAUSE_LAYOUT.titleSize / 2).toBeGreaterThanOrEqual(0);
        expect(titleY + PAUSE_LAYOUT.titleSize / 2).toBeLessThan(iconY - PAUSE_LAYOUT.iconSize / 2);
        expect(iconY + PAUSE_LAYOUT.iconSize / 2).toBeLessThanOrEqual(size.height);
    });

    it.each([
        [375, 550, 960],
        [667, 310, 960],
        [390, 844, 1169],
        [1280, 720, 960],
    ])('fits the Title name, figure, best and start on %s x %s (logical height %s) without overlap', (w, h, height) => {
        const size = computeScreenSize(w, h);
        expect(size.height).toBe(height);
        const dy = titleOffset(size.height);
        const nameTop = TITLE_LAYOUT.nameY + dy - TITLE_LAYOUT.nameSize / 2;
        const nameBottom = TITLE_LAYOUT.nameY + dy + TITLE_LAYOUT.nameSize / 2;
        const figureTop = TITLE_LAYOUT.figureY + FIGURE_BOUNDS.minY + dy;
        const figureBottom = TITLE_LAYOUT.figureY + FIGURE_BOUNDS.maxY + dy;
        const bestTop = TITLE_LAYOUT.bestY + dy - MAIN_FONT / 2;
        const bestBottom = TITLE_LAYOUT.bestY + dy + MAIN_FONT / 2;
        const startTop = TITLE_LAYOUT.startY + dy - TITLE_LAYOUT.startH / 2;
        const startBottom = TITLE_LAYOUT.startY + dy + TITLE_LAYOUT.startH / 2;
        expect(nameTop).toBeGreaterThanOrEqual(0);
        expect(nameBottom).toBeLessThan(figureTop);
        expect(figureTop).toBeGreaterThanOrEqual(0);
        expect(figureBottom).toBeLessThan(bestTop);
        expect(bestBottom).toBeLessThan(startTop);
        expect(startBottom).toBeLessThanOrEqual(size.height);
        expect(startTop).toBeGreaterThanOrEqual((size.height * 2) / 3);
        expect(SCREEN_WIDTH / 2 + FIGURE_BOUNDS.minX).toBeGreaterThanOrEqual(0);
        expect(SCREEN_WIDTH / 2 + FIGURE_BOUNDS.maxX).toBeLessThanOrEqual(SCREEN_WIDTH);
    });
});
