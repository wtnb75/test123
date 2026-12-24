import { describe, expect, it } from 'vitest';
import { createRotatePrompt, fitScale, portraitSize } from './screen';

const LIMITS = { width: 360, minHeight: 520, maxHeight: 800 };

describe('portraitSize', () => {
    it('keeps the width and follows the aspect ratio of the viewport', () => {
        expect(portraitSize(390, 844, LIMITS)).toEqual({ width: 360, height: 779 });
    });

    it('clamps the height to the limits, including viewports exactly at them', () => {
        expect(portraitSize(360, 520, LIMITS).height).toBe(520);
        expect(portraitSize(1280, 720, LIMITS).height).toBe(520);
        expect(portraitSize(360, 800, LIMITS).height).toBe(800);
        expect(portraitSize(360, 3000, LIMITS).height).toBe(800);
    });

    it.each([
        [0, 500],
        [500, 0],
        [-1, 500],
        [500, -1],
        [Number.NaN, 500],
        [500, Number.NaN]
    ])('gives the minimum height for an unknown viewport %s x %s', (w, h) => {
        expect(portraitSize(w, h, LIMITS)).toEqual({ width: 360, height: 520 });
    });
});

describe('fitScale', () => {
    const size = { width: 360, height: 720 };

    it('takes the smaller of the two axis ratios', () => {
        expect(fitScale(180, 1440, size)).toBe(0.5);
        expect(fitScale(720, 360, size)).toBe(0.5);
    });
});

describe('createRotatePrompt', () => {
    const { rotatePromptScale, promptFontSize } = createRotatePrompt({ threshold: 0.5, realFontPx: 18, maxFontPx: 53 });
    const size = { width: 360, height: 800 };

    it('returns the scale of a landscape viewport below the threshold', () => {
        expect(rotatePromptScale(500, 320, size)).toBe(0.4);
    });

    it('shows nothing exactly at the threshold', () => {
        expect(rotatePromptScale(500, 400, size)).toBeNull();
    });

    it('shows nothing on a portrait or square viewport', () => {
        expect(rotatePromptScale(100, 200, size)).toBeNull();
        expect(rotatePromptScale(100, 100, size)).toBeNull();
    });

    it('returns 0 for a landscape viewport of height 0', () => {
        expect(rotatePromptScale(500, 0, size)).toBe(0);
    });

    it('sizes the text to about the real font size, up to the cap', () => {
        expect(promptFontSize(0.596)).toBe(31);
        expect(promptFontSize(1)).toBe(18);
        expect(promptFontSize(0.2)).toBe(53);
    });

    it('uses the cap for a scale of 0 or less', () => {
        expect(promptFontSize(0)).toBe(53);
        expect(promptFontSize(-1)).toBe(53);
    });
});
