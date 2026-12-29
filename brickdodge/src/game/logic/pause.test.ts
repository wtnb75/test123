import { describe, expect, it } from 'vitest';
import { MAX_FRAME } from '../params';
import { createPause } from './pause';

const paused = (pause: ReturnType<typeof createPause>) => {
    pause.trigger();
    pause.frame(16);
    return pause.isPaused;
};

describe('createPause', () => {
    it('does not pause once the run has ended', () => {
        let over = false;
        const pause = createPause(() => over);
        expect(paused(pause)).toBe(true);
        pause.pointerDown();
        pause.frame(16);
        over = true;
        expect(paused(pause)).toBe(false);
    });

    it('caps a frame at MAX_FRAME', () => {
        expect(createPause(() => false).frame(5000)).toBe(MAX_FRAME);
    });

    it.each([32, 13])('resumes on a fresh press of key code %i', (code) => {
        const pause = createPause(() => false);
        paused(pause);
        pause.keyDown(code, false);
        expect(pause.frame(16)).toBeCloseTo(0.016, 9);
    });

    it('does not resume on a move key or auto-repeat', () => {
        const pause = createPause(() => false);
        paused(pause);
        for (const code of [37, 38, 39]) pause.keyDown(code, false);
        pause.keyDown(32, true);
        expect(pause.frame(16)).toBe(0);
    });
});
