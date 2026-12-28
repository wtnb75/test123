import { describe, expect, it } from 'vitest';
import {
    BOMB_LABEL_FONT_PX,
    HUD_FONT_PX,
    PROMPT_MAX_FONT_SIZE,
    ROTATE_PROMPT_SCALE
} from './constants';
import {
    fitScale,
    promptFontSize,
    ROTATE_PROMPT_TEXT,
    rotatePromptScale
} from './screen';

// Expected values are worked out by hand from docs/spec.md（画面の大きさと回転の案内）.
const LOGICAL = { width: 480, height: 720 };
const SE_PORTRAIT = { width: 375, height: 550 };
const PHONE_PORTRAIT = { width: 390, height: 844 };
const SE_LANDSCAPE = { width: 667, height: 310 };
const PC = { width: 1280, height: 720 };

describe('rotatePromptScale (landscape and FIT scale below 0.7)', () => {
    it('shows the notice on an iPhone SE in landscape (667 x 310)', () => {
        expect(ROTATE_PROMPT_SCALE).toBe(0.7);
        expect(rotatePromptScale(SE_LANDSCAPE.width, SE_LANDSCAPE.height, LOGICAL))
            .toBeCloseTo(310 / 720, 10);
    });

    it('does not show it on portrait phones or a PC window', () => {
        expect(rotatePromptScale(SE_PORTRAIT.width, SE_PORTRAIT.height, LOGICAL)).toBeNull();
        expect(rotatePromptScale(PHONE_PORTRAIT.width, PHONE_PORTRAIT.height, LOGICAL)).toBeNull();
        expect(rotatePromptScale(PC.width, PC.height, LOGICAL)).toBeNull();
    });

    it('does not show it at exactly 0.7, and shows it just below', () => {
        // min(1000 / 480, 504 / 720) = 0.7
        expect(rotatePromptScale(1000, 504, LOGICAL)).toBeNull();
        expect(rotatePromptScale(1000, 503, LOGICAL)).toBeCloseTo(503 / 720, 10);
    });

    it('never shows it on a portrait or square viewport, whatever the scale', () => {
        expect(rotatePromptScale(300, 600, LOGICAL)).toBeNull();
        expect(rotatePromptScale(300, 300, LOGICAL)).toBeNull();
        expect(rotatePromptScale(100, 1000, LOGICAL)).toBeNull();
    });

    it('shows it for a landscape viewport with no usable size (scale 0)', () => {
        expect(rotatePromptScale(800, 0, LOGICAL)).toBe(0);
    });
});

describe('promptFontSize (about 18 real px, capped at PROMPT_MAX_FONT_SIZE)', () => {
    it('keeps the notice readable (at least 14 real px) on 667 x 310', () => {
        const scale = rotatePromptScale(SE_LANDSCAPE.width, SE_LANDSCAPE.height, LOGICAL)!;
        expect(promptFontSize(scale)).toBe(42); // ceil(18 / (310 / 720))
        expect(promptFontSize(scale) * scale).toBeGreaterThanOrEqual(14);
    });

    it('caps the logical size, also for a scale of 0 or below', () => {
        expect(PROMPT_MAX_FONT_SIZE).toBe(72);
        expect(promptFontSize(0.3)).toBe(60); // ceil(18 / 0.3)
        expect(promptFontSize(0.2)).toBe(PROMPT_MAX_FONT_SIZE); // ceil(18 / 0.2) = 90, capped
        expect(promptFontSize(0.1)).toBe(PROMPT_MAX_FONT_SIZE);
        expect(promptFontSize(0)).toBe(PROMPT_MAX_FONT_SIZE);
        expect(promptFontSize(-1)).toBe(PROMPT_MAX_FONT_SIZE);
    });

    it('still fits the 2-line notice in the 480 px logical width at the cap', () => {
        // Japanese full-width glyphs are 1 em wide (not 0.6 em like ASCII monospace).
        const longestLine = Math.max(...ROTATE_PROMPT_TEXT.split('\n').map((line) => line.length));
        expect(longestLine * PROMPT_MAX_FONT_SIZE).toBeLessThanOrEqual(LOGICAL.width);
    });
});

describe('ROTATE_PROMPT_TEXT', () => {
    it('is the Japanese notice in two lines', () => {
        expect(ROTATE_PROMPT_TEXT.split('\n')).toEqual(['画面を縦に', 'してください']);
    });
});

describe('readable text sizes on portrait phones (AGENTS.md 4.6)', () => {
    it('keeps the HUD at least 14 real px and BOMB at least 11 real px on 375 x 550', () => {
        const scale = fitScale(SE_PORTRAIT.width, SE_PORTRAIT.height, LOGICAL);
        expect(HUD_FONT_PX * scale).toBeGreaterThanOrEqual(14);
        expect(BOMB_LABEL_FONT_PX * scale).toBeGreaterThanOrEqual(11);
    });

    it('keeps HUD information no smaller than the helper labels', () => {
        expect(HUD_FONT_PX).toBeGreaterThanOrEqual(BOMB_LABEL_FONT_PX);
        expect(BOMB_LABEL_FONT_PX).toBeGreaterThanOrEqual(11);
    });
});
