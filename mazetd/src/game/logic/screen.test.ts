import { describe, expect, it } from 'vitest';
import { rotatePromptScale } from './screen';

describe('rotatePromptScale (docs/spec.md "画面サイズ")', () => {
    it('shows the notice on a small landscape screen (667 x 310) and returns its FIT scale', () => {
        expect(rotatePromptScale(667, 310)).toBeCloseTo(310 / 960, 4);
        expect(rotatePromptScale(844, 390)).toBeCloseTo(390 / 960, 4);
    });

    it('does not show it at exactly 0.5, and does just below (540 x 479)', () => {
        expect(rotatePromptScale(600, 480)).toBeNull();
        expect(rotatePromptScale(540, 479)).toBeCloseTo(479 / 960, 4);
    });

    it('does not show it on PC (1280 x 720) or a portrait phone (390 x 844)', () => {
        expect(rotatePromptScale(1280, 720)).toBeNull();
        expect(rotatePromptScale(390, 844)).toBeNull();
    });

    it('never shows it on a portrait or square viewport, whatever the scale', () => {
        expect(rotatePromptScale(375, 550)).toBeNull();
        expect(rotatePromptScale(300, 300)).toBeNull();
        expect(rotatePromptScale(200, 960)).toBeNull();
    });

    it('shows it for a landscape viewport of height 0 (scale 0)', () => {
        expect(rotatePromptScale(500, 0)).toBe(0);
    });
});
