import { describe, expect, it } from 'vitest';
import {
    GUIDE_ALPHA_MIN,
    GUIDE_FINGER_PRESS,
    GUIDE_PULSE_PERIOD,
    GUIDE_RING_MAX_R,
    GUIDE_RING_MIN_R,
    H,
    LANE_BALL_X,
    W,
} from '../params';
import { guidePulse, READY_BALL_X, READY_BALL_Y, readyGuide } from './guide';

describe('guidePulse', () => {
    it('rises from 0 at the start to 1 at half the period and back to 0 at the period', () => {
        expect(guidePulse(0)).toBeCloseTo(0, 9);
        expect(guidePulse(GUIDE_PULSE_PERIOD / 2)).toBeCloseTo(1, 9);
        expect(guidePulse(GUIDE_PULSE_PERIOD)).toBeCloseTo(0, 9);
        expect(guidePulse(GUIDE_PULSE_PERIOD / 4)).toBeCloseTo(0.5, 9);
    });

    it('loops every period and wraps negative times', () => {
        expect(guidePulse(1.25)).toBeCloseTo(guidePulse(1.25 - GUIDE_PULSE_PERIOD), 9);
        expect(guidePulse(-0.25)).toBeCloseTo(guidePulse(GUIDE_PULSE_PERIOD - 0.25), 9);
        expect(guidePulse(-GUIDE_PULSE_PERIOD)).toBeCloseTo(0, 9);
    });

    it('stays within 0..1 over a whole period', () => {
        for (let t = 0; t <= GUIDE_PULSE_PERIOD; t += 0.01) {
            const p = guidePulse(t);
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(1);
        }
    });
});

describe('readyGuide', () => {
    it('shows only while playing, with the ball ready and no stopper pin', () => {
        expect(readyGuide('playing', true, false, 0.2).visible).toBe(true);
        expect(readyGuide('stageClear', true, false, 0.2).visible).toBe(false);
        expect(readyGuide('ending', true, false, 0.2).visible).toBe(false);
        expect(readyGuide('playing', false, false, 0.2).visible).toBe(false);
        expect(readyGuide('playing', true, true, 0.2).visible).toBe(false);
    });

    it('hides with the ring at its smallest, the finger on the ball and no opacity', () => {
        expect(readyGuide('playing', false, false, 0.5)).toEqual({
            visible: false,
            pulse: 0,
            ringRadius: GUIDE_RING_MIN_R,
            fingerY: READY_BALL_Y,
            alpha: 0,
        });
    });

    it('pulses the ring radius, the finger dip and the opacity together in their ranges', () => {
        const start = readyGuide('playing', true, false, 0);
        const peak = readyGuide('playing', true, false, GUIDE_PULSE_PERIOD / 2);
        expect(start.pulse).toBeCloseTo(0, 9);
        expect(start.ringRadius).toBeCloseTo(GUIDE_RING_MIN_R, 9);
        expect(start.fingerY).toBeCloseTo(READY_BALL_Y, 9);
        expect(start.alpha).toBeCloseTo(GUIDE_ALPHA_MIN, 9);
        expect(peak.pulse).toBeCloseTo(1, 9);
        expect(peak.ringRadius).toBeCloseTo(GUIDE_RING_MAX_R, 9);
        expect(peak.fingerY).toBeCloseTo(READY_BALL_Y - GUIDE_FINGER_PRESS, 9);
        expect(peak.alpha).toBeCloseTo(1, 9);
    });

    it('keeps the guide on the lane ball inside the screen, with its 2 px line', () => {
        const lineHalf = 1;
        expect(READY_BALL_X).toBe(LANE_BALL_X);
        expect(READY_BALL_X + GUIDE_RING_MAX_R + lineHalf).toBeLessThanOrEqual(W);
        expect(READY_BALL_Y + GUIDE_RING_MAX_R + lineHalf).toBeLessThanOrEqual(H);
        expect(READY_BALL_Y - GUIDE_RING_MAX_R - lineHalf).toBeGreaterThan(0);
    });
});
