import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DT } from '../params';
import { createPause, TouchGate } from './pause';

const paused = () => {
    const pause = createPause();
    pause.trigger();
    pause.frame(16);
    return pause;
};

describe('createPause (docs/spec/pause.md)', () => {
    it('gives no time while paused, and a frame capped at MAX_FRAME_DT otherwise', () => {
        expect(paused().frame(1000)).toBe(0);
        expect(createPause().frame(1000)).toBe(MAX_FRAME_DT);
    });

    it.each([
        ['Space', 32],
        ['Enter', 13],
    ])('resumes on a fresh press of %s', (_name, code) => {
        const pause = paused();
        expect(pause.acceptKeyDown(code, false)).toBe(false);
        pause.frame(16);
        expect(pause.isPaused).toBe(false);
    });

    it.each([
        ['ArrowLeft', 37],
        ['ArrowRight', 39],
        ['X', 88],
    ])('does not resume on %s', (_name, code) => {
        const pause = paused();
        pause.acceptKeyDown(code, false);
        pause.frame(16);
        expect(pause.isPaused).toBe(true);
    });

    it('does not resume on an auto-repeat of a resume key', () => {
        const pause = paused();
        pause.acceptKeyDown(32, true);
        pause.frame(16);
        expect(pause.isPaused).toBe(true);
    });
});

describe('TouchGate (which fingers may steer the paddle)', () => {
    it('lets a finger steer by default', () => {
        expect(new TouchGate().accepts(1)).toBe(true);
    });

    it('blocks the fingers that were down when the pause began, until each is lifted', () => {
        const gate = new TouchGate();
        gate.block([1, 2]);
        expect([gate.accepts(1), gate.accepts(2)]).toEqual([false, false]);
        gate.release(1);
        expect([gate.accepts(1), gate.accepts(2)]).toEqual([true, false]);
    });

    it('blocks a finger whose press the pause took (made while paused, or to resume)', () => {
        const gate = new TouchGate();
        gate.press(1, true);
        expect(gate.accepts(1)).toBe(false);
        gate.release(1);
        expect(gate.accepts(1)).toBe(true);
    });

    it('frees a finger on a new press, even if its lift was never reported', () => {
        const gate = new TouchGate();
        gate.block([1]);
        gate.press(1, false);
        expect(gate.accepts(1)).toBe(true);
    });
});
