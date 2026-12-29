import { describe, expect, it } from 'vitest';
import { createPause } from './pause';

describe('createPause', () => {
    it('advances by the whole frame delta, as the game did before pausing existed', () => {
        expect(createPause().frame(250)).toBeCloseTo(0.25, 9);
    });

    it.each([32, 13])('resumes on a fresh press of key code %i, not on auto-repeat', (code) => {
        const pause = createPause();
        pause.trigger();
        pause.frame(16);
        pause.acceptKeyDown(code, true);
        expect(pause.frame(16)).toBe(0);
        pause.acceptKeyDown(code, false);
        expect(pause.frame(16)).toBeCloseTo(0.016, 9);
    });

    it('does not resume on an arrow key or X', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(16);
        for (const code of [37, 38, 39, 40, 88]) pause.acceptKeyDown(code, false);
        expect(pause.frame(16)).toBe(0);
    });
});
