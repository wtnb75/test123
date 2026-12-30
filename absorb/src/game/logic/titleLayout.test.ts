import { describe, expect, it } from 'vitest';
import { TITLE_NAME_SIZE, TITLE_START_HEIGHT, TITLE_START_WIDTH } from './constants';
import { computeScreenSize } from './screen';
import { computeTitleLayout } from './titleLayout';
import { TITLE_GUIDE_HALF_HEIGHT } from './titleGuide';

describe('computeTitleLayout', () => {
    // Hand-worked from docs/spec/title-demo.md: name 0.2 H, START 0.6 H (both rounded), guide +130.
    const cases: { view: [number, number]; size: [number, number]; ys: number[] }[] = [
        { view: [375, 550], size: [768, 1126], ys: [225, 676, 806] },
        { view: [667, 310], size: [1536, 768], ys: [154, 461, 591] },
        { view: [390, 844], size: [768, 1536], ys: [307, 922, 1052] },
        { view: [1280, 720], size: [1365, 768], ys: [154, 461, 591] },
        { view: [1024, 768], size: [1024, 768], ys: [154, 461, 591] }
    ];

    it.each(cases)('places everything for a $view viewport', ({ view, size, ys }) => {
        const screen = computeScreenSize(view[0], view[1]);
        expect([screen.width, screen.height]).toEqual(size);
        const l = computeTitleLayout(screen);
        expect([l.nameY, l.startY, l.guideY]).toEqual(ys);
        expect(l.centerX).toBe(Math.round(size[0] / 2));
        expect(l.startWidth).toBe(TITLE_START_WIDTH);
        expect(l.startHeight).toBe(TITLE_START_HEIGHT);
    });

    it.each(cases)('keeps the name, START and guide on screen and apart for a $view viewport', ({ view }) => {
        const screen = computeScreenSize(view[0], view[1]);
        const l = computeTitleLayout(screen);
        const nameBottom = l.nameY + TITLE_NAME_SIZE / 2;
        const startTop = l.startY - l.startHeight / 2;
        const startBottom = l.startY + l.startHeight / 2;
        expect(l.nameY - TITLE_NAME_SIZE / 2).toBeGreaterThanOrEqual(0);
        expect(nameBottom).toBeLessThan(startTop);
        expect(startBottom).toBeLessThan(l.guideY - TITLE_GUIDE_HALF_HEIGHT);
        expect(l.guideY + TITLE_GUIDE_HALF_HEIGHT).toBeLessThanOrEqual(screen.height);
    });

    it('puts START from 419 and the guide at 591 at H = 768 (the spec\'s worked values)', () => {
        const l = computeTitleLayout({ width: 1024, height: 768 });
        expect(l.startY - l.startHeight / 2).toBe(419);
        expect(l.guideY).toBe(591);
        expect(l.startY + l.startHeight / 2).toBe(503);
    });
});
