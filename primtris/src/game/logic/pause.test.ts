import { describe, expect, it } from 'vitest';
import {
    createGrabState,
    createPause,
    grabDown,
    grabHoldsWait,
    grabUp,
    isGrabbing,
    keyAction,
    pauseGrab,
    acceptPointerDown,
    type GrabState,
} from './pause';
import { ENTRY_FALL_SPEED, READY_Y } from './screen';
import { stepWait, waitMs } from './timer';

// Expected values are worked out by hand from docs/spec/pause.md.
const FRAME_MS = 16;
const ENTRY_START_Y = -120;
const SPACE = 32;
const ENTER = 13;
const LEFT = 37;
const RIGHT = 39;
const DOWN = 40;
const H = 72;

/** The number's entry and READY wait, stepped the way the Game scene steps it. */
interface NumberState {
    y: number;
    entering: boolean;
    waitLeftMs: number;
    waitTotalMs: number;
    timedOut: boolean;
}

const createNumber = (entering = false): NumberState => ({
    y: entering ? ENTRY_START_Y : READY_Y,
    entering,
    waitLeftMs: entering ? 0 : waitMs(0),
    waitTotalMs: entering ? 0 : waitMs(0),
    timedOut: false,
});

/** One frame as the Game scene runs it: no time (and no timeout) while paused or while the wait is held. */
function stepNumber(state: NumberState, pause: ReturnType<typeof createPause>, deltaMs: number, waitHeld = false): NumberState {
    const dt = pause.frame(deltaMs);
    if (pause.isPaused) return state;
    const ms = dt * 1000;
    if (state.entering) {
        const y = state.y + ENTRY_FALL_SPEED * (ms / 1000);
        if (y >= READY_Y) {
            const wait = waitMs(0);
            return { ...state, y: READY_Y, entering: false, waitLeftMs: wait, waitTotalMs: wait };
        }
        return { ...state, y };
    }
    if (waitHeld || state.waitLeftMs <= 0) return state;
    const waitLeftMs = stepWait(state.waitLeftMs, ms);
    return { ...state, waitLeftMs, timedOut: waitLeftMs === 0 };
}

describe('createPause', () => {
    it('advances by the whole frame delta while running, with no frame cap', () => {
        const pause = createPause();
        expect(pause.frame(16)).toBeCloseTo(0.016, 9);
        expect(pause.frame(10000)).toBe(10);
    });

    it('stops from the first frame after a trigger and resumes on a fresh Space or Enter', () => {
        for (const key of [SPACE, ENTER]) {
            const pause = createPause();
            pause.trigger();
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
            expect(keyAction(pause, key, false)).toBeNull(); // taken by the pause: no drop
            expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
            expect(pause.isPaused).toBe(false);
        }
    });

    it('does not resume on a movement, drop, hold or other key', () => {
        for (const key of [LEFT, RIGHT, DOWN, H, 65, 27]) {
            const pause = createPause();
            pause.trigger();
            pause.frame(FRAME_MS);
            expect(keyAction(pause, key, false)).toBeNull();
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
        }
    });

    it('does not resume on an auto-repeat, only on a fresh press', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(keyAction(pause, SPACE, true)).toBeNull();
        expect(pause.frame(FRAME_MS)).toBe(0);
        pause.acceptKeyDown(SPACE, false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
    });

    it('consumes input in the frame of the trigger: it neither acts nor resumes', () => {
        const pause = createPause();
        pause.trigger();
        expect(keyAction(pause, ENTER, false)).toBeNull();
        expect(acceptPointerDown(pause)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pause.frame(FRAME_MS)).toBe(0); // that input was before the pause: no resume
    });
});

describe('keyAction', () => {
    it('keeps each game key action while running', () => {
        const pause = createPause();
        expect(keyAction(pause, LEFT, false)).toBe('left');
        expect(keyAction(pause, RIGHT, false)).toBe('right');
        expect(keyAction(pause, ENTER, false)).toBe('drop');
        expect(keyAction(pause, DOWN, false)).toBe('drop');
        expect(keyAction(pause, H, false)).toBe('hold');
        expect(keyAction(pause, SPACE, false)).toBeNull(); // Space only resumes
    });

    it('gives no action while paused, so a press never drops, moves or holds', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        for (const key of [LEFT, RIGHT, ENTER, DOWN, H, SPACE]) {
            expect(keyAction(pause, key, false)).toBeNull();
        }
    });
});

describe('acceptPointerDown', () => {
    it('does not take a tap while running', () => {
        expect(acceptPointerDown(createPause())).toBe(true);
    });

    it('takes the tap that resumes while paused, and resumes on the next frame', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(acceptPointerDown(pause)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });
});

describe('grab state', () => {
    it('drops only when released from an active grab; a continued grab does not drop', () => {
        let grab: GrabState = grabDown();
        expect(isGrabbing(grab)).toBe(true);
        const up = grabUp(grab);
        expect(up.drop).toBe(true);
        expect(up.state.phase).toBe('free');

        grab = pauseGrab(grabDown());
        expect(grab.phase).toBe('continued');
        expect(isGrabbing(grab)).toBe(false);
        expect(grabHoldsWait(grab)).toBe(true);
        const continuedUp = grabUp(grab);
        expect(continuedUp.drop).toBe(false);
        expect(continuedUp.state.phase).toBe('continued');

        // a fresh touch re-grabs, then releasing drops
        grab = grabDown();
        expect(isGrabbing(grab)).toBe(true);
        expect(grabHoldsWait(grab)).toBe(false);
        expect(grabUp(grab).drop).toBe(true);
    });

    it('leaves a free or continued grab alone when the pause starts', () => {
        const free = createGrabState();
        expect(pauseGrab(free)).toBe(free);
        const continued = pauseGrab(grabDown());
        expect(pauseGrab(continued)).toBe(continued);
    });
});

describe('a number with the auto-pause', () => {
    it('holds the READY wait and the entry fall while paused, and fires no timeout drop', () => {
        const pause = createPause();
        let ready = createNumber();
        pause.trigger();
        for (let i = 0; i < 600; i += 1) ready = stepNumber(ready, pause, FRAME_MS); // 9.6 s paused
        expect(ready.waitLeftMs).toBe(waitMs(0));
        expect(ready.timedOut).toBe(false);

        expect(acceptPointerDown(pause)).toBe(false); // resume tap
        ready = stepNumber(ready, pause, FRAME_MS);
        expect(ready.waitLeftMs).toBe(waitMs(0) - FRAME_MS);
        expect(ready.timedOut).toBe(false);

        const entering = createNumber(true);
        const pausedEntry = createPause();
        pausedEntry.trigger();
        let entry = entering;
        for (let i = 0; i < 600; i += 1) entry = stepNumber(entry, pausedEntry, FRAME_MS);
        expect(entry.y).toBe(ENTRY_START_Y);
        expect(entry.entering).toBe(true);
    });

    it('times out after the same number of running frames with or without a pause', () => {
        const framesToTimeOut = (pause: ReturnType<typeof createPause>, onFrame?: (i: number) => void) => {
            let state = createNumber();
            let played = 0;
            for (let i = 0; played < 2000 && !state.timedOut; i += 1) {
                onFrame?.(i);
                state = stepNumber(state, pause, FRAME_MS);
                if (!pause.isPaused) played += 1;
            }
            return played;
        };

        const plain = framesToTimeOut(createPause());

        const pause = createPause();
        let paused = 0;
        const withPause = framesToTimeOut(pause, (i) => {
            if (i === 20) pause.trigger();
            if (i === 400) {
                acceptPointerDown(pause);
                paused += 1;
            }
        });
        expect(paused).toBe(1);
        expect(withPause).toBe(plain);
    });

    it('holds the wait through a continued grab after a pause until a fresh touch, then times out', () => {
        const pause = createPause();
        let grab = grabDown();
        let state = createNumber();
        pause.trigger();
        expect(stepNumber(state, pause, FRAME_MS)).toBe(state);
        pause.frame(FRAME_MS); // pause applied
        grab = pauseGrab(grab);
        expect(grab.phase).toBe('continued');

        expect(acceptPointerDown(pause)).toBe(false); // resume tap (not a re-touch of the number)
        for (let i = 0; i < 2000; i += 1) {
            state = stepNumber(state, pause, FRAME_MS, grabHoldsWait(grab));
        }
        expect(state.waitLeftMs).toBe(waitMs(0));
        expect(state.timedOut).toBe(false);
        expect(grabUp(grab).drop).toBe(false);

        grab = grabDown(); // re-touch the number
        let timedOut = false;
        for (let i = 0; i < 2000 && !timedOut; i += 1) {
            state = stepNumber(state, pause, FRAME_MS, grabHoldsWait(grab));
            timedOut = state.timedOut;
        }
        expect(timedOut).toBe(true);
    });
});
