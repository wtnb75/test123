import { describe, expect, it } from 'vitest';
import { DT_MAX } from './config';
import { createPause } from './pause';

const paused = (pause: ReturnType<typeof createPause>) => {
    pause.trigger();
    pause.frame(16);
    return pause.isPaused;
};

describe('createPause', () => {
    it('pauses only while a wave runs', () => {
        let wave = false;
        const pause = createPause(() => wave);
        expect(paused(pause)).toBe(false);
        wave = true;
        expect(paused(pause)).toBe(true);
    });

    it('caps a frame at DT_MAX', () => {
        expect(createPause(() => true).frame(5000)).toBe(DT_MAX);
    });

    it('does not resume on any key, only on a tap', () => {
        const pause = createPause(() => true);
        paused(pause);
        for (const code of [32, 88, 13]) pause.acceptKeyDown(code, false);
        expect(pause.frame(16)).toBe(0);
        pause.acceptPointerDown();
        expect(pause.frame(16)).toBeCloseTo(0.016, 9);
    });
});
