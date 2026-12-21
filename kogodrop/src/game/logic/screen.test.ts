import { describe, expect, it } from 'vitest';
import {
    SCREEN_HEIGHT_MAX_PX,
    SCREEN_HEIGHT_MIN_PX,
    SCREEN_WIDTH_PX,
    centeredOffsetY,
    computeScreenSize,
    fitScale,
    letterboxRatio,
    tileReadyY,
} from './screen';

describe('computeScreenSize', () => {
    it('keeps the width and follows the aspect ratio of a tall phone screen', () => {
        expect(computeScreenSize(390, 844)).toEqual({ width: 540, height: 1169 });
    });

    it('stays at 540 x 960 when the screen is not taller than that ratio', () => {
        expect(computeScreenSize(375, 550)).toEqual({ width: 540, height: 960 });
        expect(computeScreenSize(1280, 720)).toEqual({ width: 540, height: 960 });
        expect(computeScreenSize(540, 960)).toEqual({ width: 540, height: 960 });
    });

    it('caps the height for a very tall screen', () => {
        expect(computeScreenSize(300, 1200)).toEqual({ width: 540, height: SCREEN_HEIGHT_MAX_PX });
    });

    it('falls back to 540 x 960 when the size is unknown', () => {
        expect(computeScreenSize(0, 0)).toEqual({ width: 540, height: 960 });
        expect(computeScreenSize(390, 0)).toEqual({ width: 540, height: 960 });
        expect(computeScreenSize(-1, 800)).toEqual({ width: 540, height: 960 });
    });

    it('keeps the height inside the allowed range for any phone-like ratio', () => {
        for (const [w, h] of [[360, 800], [412, 915], [393, 852], [320, 568], [430, 932]]) {
            const size = computeScreenSize(w, h);
            expect(size.width).toBe(SCREEN_WIDTH_PX);
            expect(size.height).toBeGreaterThanOrEqual(SCREEN_HEIGHT_MIN_PX);
            expect(size.height).toBeLessThanOrEqual(SCREEN_HEIGHT_MAX_PX);
        }
    });
});

describe('letterbox', () => {
    it('is 15% or less on a 390 x 844 phone (was about 18% with a fixed 540 x 960)', () => {
        const size = computeScreenSize(390, 844);
        expect(letterboxRatio(size, 390, 844)).toBeLessThanOrEqual(0.15);
        expect(letterboxRatio({ width: 540, height: 960 }, 390, 844)).toBeGreaterThan(0.15);
    });

    it('fitScale is the smaller of the two axis ratios', () => {
        expect(fitScale({ width: 540, height: 960 }, 375, 550)).toBeCloseTo(550 / 960, 5);
        expect(fitScale({ width: 540, height: 1169 }, 390, 844)).toBeCloseTo(844 / 1169, 5);
    });

    it('is 0 when the screen size is unknown', () => {
        expect(letterboxRatio({ width: 540, height: 960 }, 0, 0)).toBe(0);
    });
});

describe('centeredOffsetY', () => {
    it('is half of the spare height and never negative', () => {
        expect(centeredOffsetY(1169, 960)).toBeCloseTo(104.5, 5);
        expect(centeredOffsetY(960, 960)).toBe(0);
        expect(centeredOffsetY(800, 960)).toBe(0);
    });
});

describe('tileReadyY', () => {
    it('is 320 at the 960 high layout (slots start at 728) so the old behaviour is kept', () => {
        expect(tileReadyY(728)).toBe(320);
    });

    it('moves down in proportion on a taller screen', () => {
        expect(tileReadyY(1169 - 160 - 72)).toBeGreaterThan(320);
        expect(tileReadyY(1169 - 160 - 72)).toBeLessThan(1169 - 160 - 72);
    });
});
