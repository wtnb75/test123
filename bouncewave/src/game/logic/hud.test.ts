import { describe, expect, it } from 'vitest';
import { HINT_PULSE_PERIOD } from '../params';
import { blinkCount, hintPulse, lifeText, shouldHideHint } from './hud';

describe('shouldHideHint', () => {
    it('keeps the hint at 2.99 s while the paddle has not moved', () => {
        expect(shouldHideHint(2.99, false)).toBe(false);
    });

    it('hides it at exactly 3.0 s', () => {
        expect(shouldHideHint(3.0, false)).toBe(true);
    });

    it('hides it as soon as the paddle moves, even at 0 s', () => {
        expect(shouldHideHint(0, true)).toBe(true);
    });
});

describe('hintPulse', () => {
    it('starts at rest (0) and rises to 1 at half the period', () => {
        expect(hintPulse(0)).toBe(0);
        expect(hintPulse(HINT_PULSE_PERIOD / 2)).toBeCloseTo(1, 10);
        expect(hintPulse(HINT_PULSE_PERIOD)).toBeCloseTo(0, 10);
    });

    it('moves smoothly between 0 and 1 and repeats every period', () => {
        for (const t of [0.1, 0.25, 0.4, 0.7, 1.3]) {
            expect(hintPulse(t)).toBeGreaterThan(0);
            expect(hintPulse(t)).toBeLessThan(1);
        }
        expect(hintPulse(1.25)).toBeCloseTo(hintPulse(1.25 + HINT_PULSE_PERIOD), 10);
    });
});

describe('blinkCount', () => {
    it('blinks just the newly lost heart when no blink is running', () => {
        expect(blinkCount(false, 0, 1)).toBe(1);
    });

    it('a loss during a blink adds to the hearts already blinking (3->2, then 2->1 -> 2)', () => {
        expect(blinkCount(true, 1, 1)).toBe(2);
    });

    it('a loss after the blink ended counts again from the new loss (the earlier 1 is not carried)', () => {
        expect(blinkCount(false, 1, 1)).toBe(1);
    });

    it('two lives lost in one frame blink together', () => {
        expect(blinkCount(false, 0, 2)).toBe(2);
    });

    it.each([
        ['a gain during a blink of 1 stops the blink', true, 1, 0, 1, 0],
        ['a gain during a blink of 2 leaves 1 blinking', true, 2, 0, 1, 1],
        ['a gain and a loss in one frame take the gain off first', true, 1, 1, 1, 1],
        ['a gain with no blink running blinks nothing', false, 1, 0, 1, 0],
        ['a gain larger than the blink does not go below zero', true, 1, 0, 2, 0],
        ['the loss is added after the gain is floored at zero', true, 1, 1, 2, 1],
        ['no gain and a loss adds nothing extra', true, 0, 1, 0, 1],
    ])('%s', (_name, blinking, blinkingNow, lost, gained, expected) => {
        expect(blinkCount(blinking, blinkingNow, lost, gained)).toBe(expected);
    });
});

describe('lifeText', () => {
    it('shows the remaining hearts', () => {
        expect(lifeText(2, 0)).toBe('LIFE ♥♥');
    });

    it('adds the blinking lost hearts during the "on" half of a blink', () => {
        expect(lifeText(2, 1)).toBe('LIFE ♥♥♥');
    });

    it('shows just LIFE with no hearts left', () => {
        expect(lifeText(0, 0)).toBe('LIFE');
    });

    it('still shows the last lost heart blinking at 0 lives', () => {
        expect(lifeText(0, 1)).toBe('LIFE ♥');
    });
});
