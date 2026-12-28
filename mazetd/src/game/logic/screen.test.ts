import { describe, expect, it } from 'vitest';
import { CANVAS_H, CANVAS_W, PROMPT_MAX_FONT_SIZE, PROMPT_REAL_FONT_SIZE } from './config';
import { promptFontSize, ROTATE_PROMPT_TEXT, rotatePromptScale } from './screen';

const size = { width: CANVAS_W, height: CANVAS_H };

describe('rotatePromptScale (docs/spec.md "画面サイズ")', () => {
    it('shows the notice on a small landscape screen (667 x 310) and returns its FIT scale', () => {
        expect(rotatePromptScale(667, 310, size)).toBeCloseTo(310 / 960, 4);
        expect(rotatePromptScale(844, 390, size)).toBeCloseTo(390 / 960, 4);
    });

    it('does not show it at exactly 0.5, and does just below (540 x 479)', () => {
        expect(rotatePromptScale(600, 480, size)).toBeNull();
        expect(rotatePromptScale(540, 479, size)).toBeCloseTo(479 / 960, 4);
    });

    it('does not show it on PC (1280 x 720) or a portrait phone (390 x 844)', () => {
        expect(rotatePromptScale(1280, 720, size)).toBeNull();
        expect(rotatePromptScale(390, 844, size)).toBeNull();
    });

    it('never shows it on a portrait or square viewport, whatever the scale', () => {
        expect(rotatePromptScale(375, 550, { width: 540, height: 960 })).toBeNull();
        expect(rotatePromptScale(300, 300, size)).toBeNull();
        expect(rotatePromptScale(200, 960, size)).toBeNull();
    });
});

describe('promptFontSize', () => {
    it('aims for 18 on-screen px: ceil(18 / scale)', () => {
        expect(promptFontSize(310 / 960)).toBe(Math.ceil(PROMPT_REAL_FONT_SIZE / (310 / 960)));
        expect(promptFontSize(0.5)).toBe(Math.ceil(PROMPT_REAL_FONT_SIZE / 0.5));
        expect(promptFontSize(1)).toBe(PROMPT_REAL_FONT_SIZE);
    });

    it('is capped at 72 for very small scales, and 72 for a scale of 0 or less', () => {
        expect(promptFontSize(0.1)).toBe(PROMPT_MAX_FONT_SIZE);
        expect(promptFontSize(0)).toBe(PROMPT_MAX_FONT_SIZE);
        expect(promptFontSize(-1)).toBe(PROMPT_MAX_FONT_SIZE);
    });

    it('reaches the cap exactly where 18 / scale passes 72', () => {
        expect(promptFontSize(PROMPT_REAL_FONT_SIZE / PROMPT_MAX_FONT_SIZE)).toBe(PROMPT_MAX_FONT_SIZE);
        expect(promptFontSize(PROMPT_REAL_FONT_SIZE / (PROMPT_MAX_FONT_SIZE - 1))).toBe(PROMPT_MAX_FONT_SIZE - 1);
    });
});

describe('ROTATE_PROMPT_TEXT', () => {
    it('has two lines that fit the canvas width at the maximum font size', () => {
        const lines = ROTATE_PROMPT_TEXT.split('\n');
        expect(lines).toEqual(['画面を縦に', 'してください']);
        for (const line of lines) expect(line.length * PROMPT_MAX_FONT_SIZE).toBeLessThanOrEqual(CANVAS_W);
    });
});
