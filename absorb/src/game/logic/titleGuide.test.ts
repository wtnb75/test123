import { describe, expect, it } from 'vitest';
import { TITLE_GUIDE_PERIOD, TITLE_GUIDE_PULSE_PERIOD, TITLE_GUIDE_SPACING, TITLE_START_HEIGHT, TITLE_START_WIDTH } from './constants';
import { computeScreenSize } from './screen';
import { computeTitleLayout } from './titleLayout';
import {
    computeTitleGuide, TITLE_GUIDE_HALF_HEIGHT, TITLE_GUIDE_HALF_WIDTH, titleGuideActive, titleGuidePulse
} from './titleGuide';

const VIEWS: [number, number][] = [[375, 550], [667, 310], [390, 844], [1280, 720], [1024, 768]];

describe('computeTitleGuide', () => {
    it('places move, release and half tiles in a row centred on the screen', () => {
        const slots = computeTitleGuide(384, 806);
        expect(slots).toEqual([
            { kind: 'move', x: 384 - TITLE_GUIDE_SPACING, y: 806 },
            { kind: 'release', x: 384, y: 806 },
            { kind: 'half', x: 384 + TITLE_GUIDE_SPACING, y: 806 }
        ]);
    });

    it.each(VIEWS)('keeps the tiles on screen and below START for a %ix%i viewport', (w, h) => {
        const screen = computeScreenSize(w, h);
        const layout = computeTitleLayout(screen);
        const slots = computeTitleGuide(layout.centerX, layout.guideY);
        const startBottom = layout.startY + layout.startHeight / 2;
        for (const s of slots) {
            expect(s.x - TITLE_GUIDE_HALF_WIDTH).toBeGreaterThanOrEqual(0);
            expect(s.x + TITLE_GUIDE_HALF_WIDTH).toBeLessThanOrEqual(screen.width);
            expect(s.y - TITLE_GUIDE_HALF_HEIGHT).toBeGreaterThanOrEqual(startBottom);
            expect(s.y + TITLE_GUIDE_HALF_HEIGHT).toBeLessThanOrEqual(screen.height);
        }
    });

    it('keeps neighbouring tiles apart', () => {
        expect(TITLE_GUIDE_SPACING).toBeGreaterThanOrEqual(TITLE_GUIDE_HALF_WIDTH * 2 + 16);
    });

    it('keeps START its own size', () => {
        expect(TITLE_START_WIDTH).toBe(320);
        expect(TITLE_START_HEIGHT).toBe(84);
    });
});

describe('titleGuideActive', () => {
    it('lights move, then release, then half, and starts over', () => {
        expect(titleGuideActive(0)).toBe(0);
        expect(titleGuideActive(TITLE_GUIDE_PERIOD - 0.01)).toBe(0);
        expect(titleGuideActive(TITLE_GUIDE_PERIOD)).toBe(1);
        expect(titleGuideActive(TITLE_GUIDE_PERIOD * 2)).toBe(2);
        expect(titleGuideActive(TITLE_GUIDE_PERIOD * 3)).toBe(0);
        expect(titleGuideActive(TITLE_GUIDE_PERIOD * 4.5)).toBe(1);
    });

    it('treats a negative time as the first tile', () => {
        expect(titleGuideActive(-1)).toBe(0);
    });
});

describe('titleGuidePulse', () => {
    it('rises from 0 at the start to 1 at the half period and back to 0', () => {
        expect(titleGuidePulse(0)).toBeCloseTo(0, 6);
        expect(titleGuidePulse(TITLE_GUIDE_PULSE_PERIOD / 2)).toBeCloseTo(1, 6);
        expect(titleGuidePulse(TITLE_GUIDE_PULSE_PERIOD)).toBeCloseTo(0, 6);
        expect(titleGuidePulse(TITLE_GUIDE_PULSE_PERIOD * 0.25)).toBeCloseTo(0.5, 6);
    });
});
