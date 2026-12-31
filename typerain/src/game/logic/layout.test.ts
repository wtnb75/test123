import { describe, expect, it } from 'vitest';
import { resultButtons, resultLayout, titleLayout } from './layout';

describe('titleLayout', () => {
    it('lays out the smallest height (240) as worked by hand in the spec', () => {
        const l = titleLayout(240);
        expect(l.nameY).toBe(43);
        expect(l.demoTop).toBe(70);
        expect(l.demoBottom).toBe(141);
        expect(l.bestY).toBe(157);
        expect(l.buttonY).toBe(196);
    });

    it('keeps the BEST line (bottom 165) above the START button (top 170) at height 240', () => {
        const l = titleLayout(240);
        expect(l.bestY + 8).toBeLessThan(l.buttonY - 26);
        expect(l.buttonY - 26 - (l.bestY + 8)).toBe(5);
    });

    it('puts the name at the top, the demo below it and BEST just above START for every height', () => {
        // H 321 -> demo 70..222, BEST 238; H 528 -> demo 70..429, BEST 445; H 779 -> demo 70..680, BEST 696.
        expect(titleLayout(240)).toMatchObject({ demoTop: 70, demoBottom: 141, bestY: 157 });
        expect(titleLayout(321)).toMatchObject({ demoTop: 70, demoBottom: 222, bestY: 238, buttonY: 277 });
        expect(titleLayout(528)).toMatchObject({ demoTop: 70, demoBottom: 429, bestY: 445, buttonY: 484 });
        expect(titleLayout(779)).toMatchObject({ demoTop: 70, demoBottom: 680, bestY: 696, buttonY: 735 });
    });

    it('gives the demo the room between the name and BEST, never overlapping either', () => {
        for (let h = 240; h <= 800; h += 1) {
            const l = titleLayout(h);
            expect(l.demoTop).toBeGreaterThan(l.nameY + 21);
            expect(l.demoBottom).toBeLessThan(l.bestY - 8);
            expect(l.demoBottom - l.demoTop).toBeGreaterThanOrEqual(71);
            expect(l.buttonY).toBe(h - 44);
            expect(l.buttonY - 26).toBeGreaterThanOrEqual((h * 2) / 3);
        }
    });
});

describe('resultLayout', () => {
    it('uses the fixed rows from the spec and anchors the buttons to the bottom', () => {
        const l = resultLayout(240);
        expect([l.titleY, l.scoreY, l.wordsY, l.comboY, l.bestY, l.accuracyY, l.newBestY]).toEqual([
            34, 72, 104, 104, 128, 128, 152,
        ]);
        expect([l.statLeftX, l.statRightX]).toEqual([90, 270]);
        expect(l.buttonY).toBe(196);
    });

    it('keeps NEW BEST (bottom 160) above the buttons (top 170) at height 240', () => {
        const l = resultLayout(240);
        expect(l.newBestY + 8).toBeLessThan(l.buttonY - 26);
    });

    it('stacks the 16 px stat rows at 104 and 128 without touching, with the buttons in the lower third', () => {
        const l = resultLayout(240);
        expect(l.wordsY + 8).toBeLessThanOrEqual(l.bestY - 8);
        expect(l.bestY + 8).toBeLessThanOrEqual(l.newBestY - 8);
        expect(l.buttonY).toBeGreaterThanOrEqual((240 * 2) / 3);
        expect(l.statLeftX).toBeLessThan(l.statRightX);
        expect(l.statLeftX - 90).toBeGreaterThanOrEqual(0);
        expect(l.statRightX + 90).toBeLessThanOrEqual(360);
    });

    it('puts the two buttons side by side with a 16 gap, both inside the 360 width', () => {
        const l = resultLayout(528);
        expect(l.retryX).toBe(94);
        expect(l.titleButtonX).toBe(266);
        expect(l.titleButtonX - l.retryX - 156).toBe(16);
        expect(l.retryX - 78).toBeGreaterThanOrEqual(0);
        expect(l.titleButtonX + 78).toBeLessThanOrEqual(360);
    });

    it('has only RETRY and TITLE without trace, with no COPY LOG button', () => {
        expect(resultButtons(false).map((b) => b.label)).toEqual(['RETRY', 'TITLE']);
        expect(resultLayout(240).buttons).toEqual(resultButtons(false));
        expect(resultLayout(240, false).copyLogX).toBeNull();
    });

    it('adds COPY LOG between RETRY and TITLE when trace is on', () => {
        expect(resultButtons(true).map((b) => b.label)).toEqual(['RETRY', 'COPY LOG', 'TITLE']);
        const l = resultLayout(240, true);
        expect(l.buttons).toEqual(resultButtons(true));
        expect(l.retryX).toBe(68);
        expect(l.copyLogX).toBe(180);
        expect(l.titleButtonX).toBe(292);
    });

    it('fits the three 104-wide trace buttons inside the 360 width with 8 gaps and no overlap', () => {
        const l = resultLayout(528, true);
        const [retry, copyLog, title] = l.buttons.map((b) => b.x);
        expect(title - copyLog).toBe(112);
        expect(copyLog - retry).toBe(112);
        expect(retry - 52).toBeGreaterThanOrEqual(0);
        expect(title + 52).toBeLessThanOrEqual(360);
        // Same vertical anchor as the two-button layout: in the lower third, below NEW BEST.
        expect(l.buttonY).toBe(528 - 44);
        expect(l.newBestY + 8).toBeLessThan(l.buttonY - 26);
    });
});
