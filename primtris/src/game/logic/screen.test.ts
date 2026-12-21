import { describe, expect, it } from 'vitest';

import {
    SCREEN_HEIGHT_MAX,
    SCREEN_HEIGHT_MIN,
    SCREEN_WIDTH,
    blackBarRatio,
    computeScreenSize,
    entryFallSeconds,
    fitScale
} from './screen';

describe('computeScreenSize', () => {
    it('keeps the width fixed and follows the viewport aspect ratio for the height', () => {
        expect(computeScreenSize(390, 844)).toEqual({ width: 540, height: 1169 });
        expect(computeScreenSize(360, 640)).toEqual({ width: 540, height: 960 });
    });

    it('raises a short viewport to the minimum height', () => {
        expect(computeScreenSize(375, 550).height).toBe(SCREEN_HEIGHT_MIN);
        expect(computeScreenSize(667, 310).height).toBe(SCREEN_HEIGHT_MIN);
        expect(computeScreenSize(1280, 720).height).toBe(SCREEN_HEIGHT_MIN);
    });

    it('caps a very tall viewport at the maximum height', () => {
        expect(computeScreenSize(300, 900).height).toBe(SCREEN_HEIGHT_MAX);
    });

    it('falls back to the minimum height for an unmeasured viewport', () => {
        expect(computeScreenSize(0, 0)).toEqual({ width: SCREEN_WIDTH, height: SCREEN_HEIGHT_MIN });
        expect(computeScreenSize(-1, 500).height).toBe(SCREEN_HEIGHT_MIN);
    });

    it('falls back to the minimum height for a NaN viewport', () => {
        expect(computeScreenSize(Number.NaN, 500).height).toBe(SCREEN_HEIGHT_MIN);
    });
});

describe('blackBarRatio', () => {
    it('is at most 15% on a 390 x 844 phone in portrait', () => {
        const size = computeScreenSize(390, 844);

        expect(blackBarRatio(390, 844, size)).toBeLessThanOrEqual(0.15);
        expect(blackBarRatio(390, 844, size)).toBeLessThan(0.01);
    });

    it('is at most 15% on a 375 x 550 phone', () => {
        const size = computeScreenSize(375, 550);

        expect(blackBarRatio(375, 550, size)).toBeLessThanOrEqual(0.15);
    });

    it('is 0 for an exactly matching viewport and for an empty one', () => {
        expect(blackBarRatio(540, 960, { width: 540, height: 960 })).toBe(0);
        expect(blackBarRatio(0, 0, { width: 540, height: 960 })).toBe(0);
    });

    it('was above 15% for the old fixed 540 x 960 on 390 x 844', () => {
        expect(blackBarRatio(390, 844, { width: 540, height: 960 })).toBeGreaterThan(0.15);
    });
});

describe('fitScale', () => {
    it('is the smaller of the two axis ratios', () => {
        expect(fitScale(270, 1000, { width: 540, height: 960 })).toBe(0.5);
        expect(fitScale(1000, 480, { width: 540, height: 960 })).toBe(0.5);
    });
});

describe('entry fall', () => {
    it('takes the same time and distance from the top edge at every logical height', () => {
        const durations = [SCREEN_HEIGHT_MIN, 960, SCREEN_HEIGHT_MAX].map((h) => {
            const { height } = computeScreenSize(540, h);

            return { height, seconds: entryFallSeconds() };
        });

        expect(durations.map((d) => d.height)).toEqual([880, 960, 1170]);
        expect(new Set(durations.map((d) => d.seconds)).size).toBe(1);
        expect(entryFallSeconds()).toBeCloseTo(220 / 720, 5);
    });
});
