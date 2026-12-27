import { describe, expect, it } from 'vitest';
import { SCREEN_WIDTH_PX } from './screen';
import {
    TILE_MIN_SIZE_PX,
    flashWordFontPx,
    slotFontPx,
    tileCardSize,
    tileFontPx,
} from './tileCard';

describe('tileFontPx', () => {
    it('uses 36px for a Japanese word of up to 6 characters and 32px for 7 or more', () => {
        expect(tileFontPx('あはれ', 'kogo')).toBe(36);
        expect(tileFontPx('ものぐるほし', 'jp')).toBe(36);
        expect(tileFontPx('あからさまなり', 'kogo')).toBe(32);
    });

    it('steps down 36 / 28 / 24 for English words by length', () => {
        expect(tileFontPx('rare', 'en')).toBe(36);
        expect(tileFontPx('charmin', 'en')).toBe(28);
        expect(tileFontPx('misunderstand!', 'en')).toBe(24);
    });

    it('is larger than the old sizes (28 / 22 / 18) at every step', () => {
        expect(tileFontPx('あ', 'kogo')).toBeGreaterThan(28);
        expect(tileFontPx('rare', 'en')).toBeGreaterThan(28);
        expect(tileFontPx('charmin', 'en')).toBeGreaterThan(22);
        expect(tileFontPx('misunderstand!', 'en')).toBeGreaterThan(18);
    });
});

describe('tileCardSize', () => {
    it('never goes under the minimum card, which is bigger than the old 64 px and relative to the field width', () => {
        const size = tileCardSize(10, 10, true);
        expect(size).toEqual({ width: TILE_MIN_SIZE_PX, height: TILE_MIN_SIZE_PX });
        expect(TILE_MIN_SIZE_PX).toBeGreaterThan(64);
        expect(TILE_MIN_SIZE_PX / SCREEN_WIDTH_PX).toBeGreaterThan(64 / SCREEN_WIDTH_PX);
    });

    it('fits a vertical Japanese word with a margin on the text height', () => {
        expect(tileCardSize(36, 200, true)).toEqual({ width: TILE_MIN_SIZE_PX, height: 236 });
    });

    it('widens an English card to the text width plus a margin', () => {
        expect(tileCardSize(200, 40, false)).toEqual({ width: 240, height: TILE_MIN_SIZE_PX });
    });
});

describe('unchanged font rules', () => {
    it('flash word size steps down by length', () => {
        expect(flashWordFontPx('あはれ')).toBe(44);
        expect(flashWordFontPx('あはれなり')).toBe(44);
        expect(flashWordFontPx('あからさまなり')).toBe(36);
        expect(flashWordFontPx('abcdefghijk')).toBe(28);
    });

    it('slot font size is at least 25 for any answer length', () => {
        for (let len = 0; len <= 30; len++) {
            expect(slotFontPx('あ'.repeat(len))).toBeGreaterThanOrEqual(25);
            expect(slotFontPx('a'.repeat(len))).toBeGreaterThanOrEqual(25);
        }
    });
});
