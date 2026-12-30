// The first-operation guide while the ball waits in the lane (docs/spec.md "Game"): a pulsing ring around
// the lane ball and a pointing finger on it. Pure; no Phaser.
import {
    BALL_R,
    GUIDE_ALPHA_MIN,
    GUIDE_FINGER_PRESS,
    GUIDE_PULSE_PERIOD,
    GUIDE_RING_MAX_R,
    GUIDE_RING_MIN_R,
    LANE_BALL_X,
    LANE_FLOOR_Y,
} from '../params';
import type { Phase } from './session';

/** Where the ball rests while ready (the lane's ball position). */
export const READY_BALL_X = LANE_BALL_X;
export const READY_BALL_Y = LANE_FLOOR_Y - BALL_R;

export interface ReadyGuide {
    visible: boolean;
    /** 0..1 pulse of the ring and the finger press. */
    pulse: number;
    ringRadius: number;
    /** Fingertip y of the finger pointing down at the ball. */
    fingerY: number;
    alpha: number;
}

/** 0..1 cosine pulse over GUIDE_PULSE_PERIOD; negative and large times wrap. */
export function guidePulse(elapsed: number): number {
    const raw = elapsed % GUIDE_PULSE_PERIOD;
    const t = raw < 0 ? raw + GUIDE_PULSE_PERIOD : raw;
    return (1 - Math.cos((2 * Math.PI * t) / GUIDE_PULSE_PERIOD)) / 2;
}

/** The guide while the ball is ready in the lane: hidden when not playing, not ready, or the stopper pin is out. */
export function readyGuide(phase: Phase, ready: boolean, stopper: boolean, elapsed: number): ReadyGuide {
    if (phase !== 'playing' || !ready || stopper) {
        return { visible: false, pulse: 0, ringRadius: GUIDE_RING_MIN_R, fingerY: READY_BALL_Y, alpha: 0 };
    }
    const pulse = guidePulse(elapsed);
    return {
        visible: true,
        pulse,
        ringRadius: GUIDE_RING_MIN_R + (GUIDE_RING_MAX_R - GUIDE_RING_MIN_R) * pulse,
        fingerY: READY_BALL_Y - GUIDE_FINGER_PRESS * pulse,
        alpha: GUIDE_ALPHA_MIN + (1 - GUIDE_ALPHA_MIN) * pulse,
    };
}
