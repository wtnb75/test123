import { describe, expect, it } from 'vitest';
import { BUTTON_HEIGHT, ROTATE_ICON, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';
import { computeScreenSize, fitScale, rotateIconSize, rotatePromptScale } from './screen';

describe('computeScreenSize', () => {
    it('keeps the width at 540 and follows a phone portrait aspect (390 x 844 -> 540 x 1169)', () => {
        expect(computeScreenSize(390, 844)).toEqual({ width: 540, height: 1169 });
    });

    it('fits an iPhone SE portrait viewport without bars (375 x 550 -> 540 x 792)', () => {
        expect(computeScreenSize(375, 550)).toEqual({ width: 540, height: 792 });
    });

    it('clamps a landscape viewport to the minimum height (1280 x 720 -> 540 x 756)', () => {
        expect(computeScreenSize(1280, 720)).toEqual({ width: 540, height: 756 });
    });

    it('clamps a very tall viewport to the maximum height (390 x 1000 -> 540 x 1170)', () => {
        expect(computeScreenSize(390, 1000)).toEqual({ width: 540, height: 1170 });
    });

    it('falls back to the minimum height for a zero-width viewport', () => {
        expect(computeScreenSize(0, 800)).toEqual({ width: 540, height: 756 });
    });
});

describe('fitScale', () => {
    it('is the smaller of the width and height ratios', () => {
        expect(fitScale(1280, 720, { width: 540, height: 756 })).toBeCloseTo(720 / 756, 10);
        expect(fitScale(270, 2000, { width: 540, height: 756 })).toBeCloseTo(0.5, 10);
    });
});

describe('rotate icon', () => {
    it('fits the smallest logical screen (540 x 756) around its centre', () => {
        const size = rotateIconSize();
        expect(size.width).toBeLessThanOrEqual(SCREEN_WIDTH);
        expect(size.height).toBeLessThanOrEqual(SCREEN_HEIGHT_MIN);
    });

    it('keeps the phone outline inside the turning arrow ring', () => {
        expect(ROTATE_ICON.phoneWidth).toBeLessThan(2 * ROTATE_ICON.arrowRadius);
        expect(ROTATE_ICON.phoneHeight).toBeLessThan(rotateIconSize().height);
        expect(ROTATE_ICON.phoneRadius).toBeGreaterThanOrEqual(ROTATE_ICON.stroke);
    });

    it('stays readable on an iPhone SE in landscape (scale 0.41: the phone is at least 57 x 102 CSS px)', () => {
        const scale = 310 / 756;
        expect(ROTATE_ICON.phoneWidth * scale).toBeGreaterThanOrEqual(44);
        expect(ROTATE_ICON.phoneHeight * scale).toBeGreaterThanOrEqual(100);
        expect(ROTATE_ICON.stroke * scale).toBeGreaterThanOrEqual(4);
    });
});

describe('button touch targets', () => {
    it.each([
        ['iPhone SE portrait 375 x 550', 375, 550],
        ['phone portrait 390 x 844', 390, 844],
        ['PC 1280 x 720', 1280, 720],
    ] as const)('keeps buttons at least 44 CSS px tall on %s', (_name, width, height) => {
        const scale = fitScale(width, height, computeScreenSize(width, height));
        expect(BUTTON_HEIGHT * scale).toBeGreaterThanOrEqual(44);
    });
});

describe('rotatePromptScale', () => {
    it('shows the notice on an iPhone SE landscape viewport and returns its scale (0.41)', () => {
        expect(rotatePromptScale(667, 310, { width: 540, height: 756 })).toBeCloseTo(310 / 756, 10);
    });

    it('does not show it on a PC viewport (scale 0.95)', () => {
        expect(rotatePromptScale(1280, 720, { width: 540, height: 756 })).toBeNull();
    });

    it('never shows it on a portrait viewport, however small', () => {
        expect(rotatePromptScale(200, 300, { width: 540, height: 756 })).toBeNull();
    });

    it('never shows it on a square viewport (not landscape)', () => {
        expect(rotatePromptScale(300, 300, { width: 540, height: 756 })).toBeNull();
    });

    it('does not show it at exactly scale 0.54, and shows it just below', () => {
        // Height ratio 540 / 1000 = 0.54 exactly; the width ratio (1000 / 540) is larger.
        expect(rotatePromptScale(1000, 540, { width: 540, height: 1000 })).toBeNull();
        expect(rotatePromptScale(1000, 539, { width: 540, height: 1000 })).toBeCloseTo(0.539, 10);
    });

    it('returns 0 for a zero-height landscape view, so the notice shows', () => {
        expect(rotatePromptScale(800, 0, { width: 540, height: 756 })).toBe(0);
    });
});
