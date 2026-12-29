import { describe, expect, it } from 'vitest';
import { ROUND_TIME_MS, isRoundOpen } from './logic';
import { GameClock, createPause } from './pause';

const FRAME_MS = 16;
const SPACE = 32;
const X = 88;
const ENTER = 13;
const T = 84;
const ARROW_UP = 38;

const paused = () => {
    const pause = createPause();
    pause.trigger();
    pause.frame(FRAME_MS);
    return pause;
};

describe('createPause', () => {
    it('counts wall time uncapped while running', () => {
        expect(createPause().frame(1000)).toBeCloseTo(1, 9);
    });

    it('stops on a trigger and stays stopped across frames', () => {
        const pause = createPause();
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pause.frame(10000)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it.each([
        ['Space', SPACE],
        ['X', X],
        ['Enter', ENTER],
    ])('resumes on a fresh press of %s', (_name, code) => {
        const pause = paused();
        expect(pause.acceptKeyDown(code, false)).toBe(false); // taken by the pause, not a game action
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });

    it('does not resume on an arrow key, T, or an auto-repeat of a resume key', () => {
        for (const code of [ARROW_UP, T]) {
            const pause = paused();
            expect(pause.acceptKeyDown(code, false)).toBe(false);
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
        }
        const repeated = paused();
        expect(repeated.acceptKeyDown(SPACE, true)).toBe(false);
        expect(repeated.frame(FRAME_MS)).toBe(0);
        expect(repeated.isPaused).toBe(true);
    });

    it('takes a tap while paused as the resume (not a selection), and lets a later tap act normally', () => {
        const pause = paused();
        expect(pause.acceptPointerDown()).toBe(false); // the resume tap must not select a button
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
        expect(pause.acceptPointerDown()).toBe(true); // running: a normal tap
    });

    it('takes input in the frame of the trigger before the pause is applied', () => {
        const pause = createPause();
        pause.trigger();
        expect(pause.acceptPointerDown()).toBe(false);
        expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
        pause.frame(FRAME_MS);
        expect(pause.frame(FRAME_MS)).toBe(0); // that input was from before the pause: it does not resume
    });
});

describe('GameClock', () => {
    it('advances by the wall time between running frames', () => {
        const clock = new GameClock();
        clock.tick(1000, true); // first frame: nothing to measure from yet
        clock.tick(1016, true);
        clock.tick(1032, true);
        expect(clock.nowMs).toBe(32);
    });

    it('does not advance on the frame the pause begins or while paused', () => {
        const clock = new GameClock();
        clock.tick(1000, true);
        clock.tick(1016, true);
        expect(clock.nowMs).toBe(16);
        clock.tick(1032, false); // pause starts on this frame
        clock.tick(1048, false);
        clock.tick(10048, false);
        expect(clock.nowMs).toBe(16);
        clock.tick(10064, true); // resume frame counts only its own (normal) frame
        expect(clock.nowMs).toBe(32);
    });

    it('resets to zero and forgets the previous frame time', () => {
        const clock = new GameClock();
        clock.tick(1000, true);
        clock.tick(1016, true);
        clock.reset();
        expect(clock.nowMs).toBe(0);
        clock.tick(5000, true);
        expect(clock.nowMs).toBe(0);
    });

    it('can start at a given wall time so the next frame counts the time since it', () => {
        const clock = new GameClock();
        clock.reset(1000);
        clock.tick(1016, true);
        expect(clock.nowMs).toBe(16);
    });

    it('ignores a frame whose wall time went backwards', () => {
        const clock = new GameClock();
        clock.tick(1000, true);
        clock.tick(900, true);
        expect(clock.nowMs).toBe(0);
    });
});

describe('remaining time with a pause', () => {
    /** Simulates frames at FRAME_MS apart. Returns the clock, the pause and how many frames ran. */
    function simulate(totalFrames: number, pauseFrom?: number, resumeAt?: number) {
        const pause = createPause();
        const clock = new GameClock();
        let runningFrames = 0;
        for (let i = 0; i < totalFrames; i += 1) {
            if (i === pauseFrom) pause.trigger();
            if (i === resumeAt) pause.acceptPointerDown();
            const wallMs = 1000 + i * FRAME_MS;
            pause.frame(FRAME_MS);
            clock.tick(wallMs, !pause.isPaused);
            if (!pause.isPaused) runningFrames += 1;
        }
        return { pause, clock, runningFrames };
    }

    it('leaves the same remaining time as a run without a pause, with the same number of running frames', () => {
        const plain = simulate(200);
        const pausedRun = simulate(300, 80, 180);
        expect(plain.runningFrames).toBe(200);
        expect(pausedRun.runningFrames).toBe(200);
        expect(pausedRun.pause.isPaused).toBe(false);
        expect(pausedRun.clock.nowMs).toBe(plain.clock.nowMs);
        const plainRest = ROUND_TIME_MS - plain.clock.nowMs;
        const pausedRest = ROUND_TIME_MS - pausedRun.clock.nowMs;
        expect(pausedRest).toBe(plainRest);
        expect(isRoundOpen(plain.clock.nowMs, ROUND_TIME_MS)).toBe(isRoundOpen(pausedRun.clock.nowMs, ROUND_TIME_MS));
        // The 100 paused frames took no time at all.
        expect(plain.clock.nowMs).toBeCloseTo((200 - 1) * FRAME_MS, 9);
    });

    it('reaches the same timeout only after the same running time', () => {
        // 3750 frames of 16 ms = 60 s; a 1000-frame pause in the middle must not bring the timeout closer.
        const pausedRun = simulate(4750, 1000, 2000);
        expect(pausedRun.runningFrames).toBe(3750);
        expect(ROUND_TIME_MS - pausedRun.clock.nowMs).toBeCloseTo(ROUND_TIME_MS - (3750 - 1) * FRAME_MS, 9);
        expect(ROUND_TIME_MS - pausedRun.clock.nowMs).toBeGreaterThan(0);
        expect(isRoundOpen(pausedRun.clock.nowMs, ROUND_TIME_MS)).toBe(true);
    });
});
