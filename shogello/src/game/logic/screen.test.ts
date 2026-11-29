import { describe, expect, it } from 'vitest';
import { SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';
import { computeScreenSize, fitScale, promptFontSize, ROTATE_PROMPT_TEXT, rotatePromptScale } from './screen';

describe('computeScreenSize', () => {
    it('keeps the logical width fixed at 540', () => {
        expect(computeScreenSize(375, 550).width).toBe(SCREEN_WIDTH);
        expect(computeScreenSize(1280, 720).width).toBe(540);
    });

    it('follows the aspect ratio of a phone in portrait: 375 x 550 gives height 792', () => {
        expect(computeScreenSize(375, 550).height).toBe(792);
    });

    it('caps the height at 1100 for a very tall screen (390 x 844 would ask for 1169)', () => {
        expect(computeScreenSize(390, 844).height).toBe(SCREEN_HEIGHT_MAX);
        expect(SCREEN_HEIGHT_MAX).toBe(1100);
    });

    it('raises the height to 740 for a wide screen', () => {
        expect(computeScreenSize(1280, 720).height).toBe(SCREEN_HEIGHT_MIN);
        expect(computeScreenSize(375, 300).height).toBe(740);
    });

    it('uses the minimum when the width is 0', () => {
        expect(computeScreenSize(0, 800).height).toBe(SCREEN_HEIGHT_MIN);
    });

    it('takes a height inside the range as it is', () => {
        // 540 * 900 / 400 = 1215 would be capped; 540 * 600 / 400 = 810 is kept.
        expect(computeScreenSize(400, 600).height).toBe(810);
    });

    it('keeps black bars of a portrait phone within 15% of the screen height', () => {
        for (const [w, h] of [[375, 550], [390, 844], [412, 915], [360, 800]]) {
            const size = computeScreenSize(w, h);
            const used = size.height * fitScale(w, h, size);
            expect((h - used) / h).toBeLessThanOrEqual(0.15);
        }
    });
});

describe('fitScale', () => {
    it('is the smaller of the two ratios', () => {
        expect(fitScale(270, 2000, { width: 540, height: 740 })).toBeCloseTo(0.5, 5);
        expect(fitScale(2000, 370, { width: 540, height: 740 })).toBeCloseTo(0.5, 5);
    });
});

describe('rotatePromptScale', () => {
    const size = { width: 540, height: 740 };

    it('is null in portrait, even on a small screen', () => {
        expect(rotatePromptScale(300, 500, size)).toBeNull();
        expect(rotatePromptScale(400, 400, size)).toBeNull(); // square counts as not landscape
    });

    it('returns the scale for a landscape phone (667 x 310 is about 0.42)', () => {
        const scale = rotatePromptScale(667, 310, size)!;
        expect(scale).toBeCloseTo(310 / 740, 5);
    });

    it('is null on a landscape PC window (1280 x 720 scales by about 0.97)', () => {
        expect(rotatePromptScale(1280, 720, size)).toBeNull();
    });

    it('switches exactly at the 0.6 scale', () => {
        // Height 444 gives a scale of 0.6 exactly: no notice. A pixel less gives one.
        expect(rotatePromptScale(1000, 444, size)).toBeNull();
        expect(rotatePromptScale(1000, 443, size)).not.toBeNull();
    });
});

describe('promptFontSize', () => {
    it('aims at 18px on screen', () => {
        expect(promptFontSize(1)).toBe(18);
        expect(promptFontSize(0.5)).toBe(36);
    });

    it('rounds up so the text is not smaller than 18px on screen', () => {
        expect(promptFontSize(0.42)).toBe(43);
    });

    it('is capped at 53 for a tiny scale and when the scale is not positive', () => {
        expect(promptFontSize(0.25)).toBe(53);
        expect(promptFontSize(0)).toBe(53);
        expect(promptFontSize(-1)).toBe(53);
    });
});

it('writes the notice in two lines', () => {
    expect(ROTATE_PROMPT_TEXT.split('\n')).toEqual(['画面を縦に', 'してください']);
});
