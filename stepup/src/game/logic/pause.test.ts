import { describe, expect, it } from 'vitest';
import { DT_MAX } from '../params';
import { createPause, keyCodeOf, pauseKeyDown, acceptPointerDown } from './pause';

const SPACE = ' ';

describe('createPause', () => {
    it('advances by the capped delta while running', () => {
        const pause = createPause();
        expect(pause.frame(10)).toBeCloseTo(0.01);
        expect(pause.frame(1000)).toBeCloseTo(DT_MAX);
    });

    it('stops on a trigger and resumes on a fresh resume key, with the capped delta', () => {
        const pause = createPause();
        pause.trigger();
        expect(pause.frame(16)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pauseKeyDown(pause, SPACE, false)).toBe(false);
        expect(pause.frame(5000)).toBeCloseTo(DT_MAX);
        expect(pause.isPaused).toBe(false);
    });

    it('does not resume on an arrow key or a letter', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(16);
        pauseKeyDown(pause, 'ArrowLeft', false);
        pauseKeyDown(pause, 'ArrowRight', false);
        pauseKeyDown(pause, 'a', false);
        expect(pause.frame(16)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('resumes on ArrowUp and Enter too', () => {
        for (const key of ['ArrowUp', 'Enter']) {
            const pause = createPause();
            pause.trigger();
            pause.frame(16);
            pauseKeyDown(pause, key, false);
            expect(pause.frame(16)).toBeGreaterThan(0);
        }
    });
});

describe('keyCodeOf', () => {
    it('maps the resume keys to their DOM key codes', () => {
        expect(keyCodeOf(' ')).toBe(32);
        expect(keyCodeOf('ArrowUp')).toBe(38);
        expect(keyCodeOf('Enter')).toBe(13);
    });

    it('gives a value no resume key has for any other key', () => {
        expect(keyCodeOf('ArrowLeft')).toBe(-1);
        expect(keyCodeOf('a')).toBe(-1);
    });
});

describe('pauseKeyDown', () => {
    it('is a normal press while running', () => {
        expect(pauseKeyDown(createPause(), SPACE, false)).toBe(true);
    });

    it('is a normal press under the rotate notice while running, and never resumes a pause', () => {
        const running = createPause();
        expect(pauseKeyDown(running, SPACE, true)).toBe(true);

        const paused = createPause();
        paused.trigger();
        paused.frame(16);
        expect(pauseKeyDown(paused, SPACE, true)).toBe(true); // the notice takes it: Game acts on nothing
        expect(paused.frame(16)).toBe(0);
        expect(paused.isPaused).toBe(true);
    });

    it('takes the press in the frame of the trigger (before the pause is applied)', () => {
        const pause = createPause();
        pause.trigger();
        expect(pauseKeyDown(pause, SPACE, false)).toBe(false);
        pause.frame(16);
        expect(pause.frame(16)).toBe(0); // that press was from before the pause: no resume
    });
});

describe('acceptPointerDown', () => {
    it('does not take a tap while running', () => {
        expect(acceptPointerDown(createPause(), false)).toBe(true);
    });

    it('takes a tap while paused and resumes on the next frame', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(16);
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(16)).toBeGreaterThan(0);
    });

    it('does not resume on a tap made under the rotate notice, and a later tap does', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(16);
        expect(acceptPointerDown(pause, true)).toBe(true);
        expect(pause.frame(16)).toBe(0);
        // The notice is gone; only the pause is left: the next tap resumes.
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(16)).toBeGreaterThan(0);
    });

    it('does not resume by itself when the notice goes away', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(16);
        acceptPointerDown(pause, true);
        expect(pause.frame(16)).toBe(0);
        expect(pause.frame(16)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });
});
