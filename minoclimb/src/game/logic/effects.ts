// Timing rules of the presentation effects. Pure logic, no Phaser.
import { P } from '../params';
import type { Cell } from './pieces';

/** Opacity of a flash `t` seconds after it started: 1 at t = 0, falling to exactly 0 at t = duration. */
export const flashAlpha = (t: number, duration: number): number => {
    if (t <= 0) return 1;
    if (t >= duration) return 0;
    return 1 - t / duration;
};

/**
 * Opacity of the operation hints after `t` seconds of play: 1 until HINT_TIME - HINT_FADE, then a
 * straight fade to exactly 0 at HINT_TIME.
 */
export const hintAlpha = (t: number): number => {
    const fadeStart = P.HINT_TIME - P.HINT_FADE;
    if (t <= fadeStart) return 1;
    if (t >= P.HINT_TIME) return 0;
    return (P.HINT_TIME - t) / P.HINT_FADE;
};

/**
 * Brightness (0..1) of the blinking wall cell `t` seconds into the warning. The blink speeds up in a straight
 * line from CRUMBLE_BLINK_HZ_START to CRUMBLE_BLINK_HZ_END over CRUMBLE_TIME; it is brightest at t = 0.
 */
export const crumbleBlink = (t: number): number => {
    const { CRUMBLE_BLINK_HZ_START: start, CRUMBLE_BLINK_HZ_END: end, CRUMBLE_TIME: duration } = P;
    const cycles = start * t + ((end - start) * t * t) / (2 * duration);
    return (1 + Math.cos(2 * Math.PI * cycles)) / 2;
};

/** 0 to 1 over x = 0..1: reaches 1 early and bounces back a few times, never above 1. */
const bounceOut = (x: number): number => {
    const k = 7.5625;
    const d = 2.75;
    if (x < 1 / d) return k * x * x;
    if (x < 2 / d) return k * (x - 1.5 / d) ** 2 + 0.75;
    if (x < 2.5 / d) return k * (x - 2.25 / d) ** 2 + 0.9375;
    return k * (x - 2.625 / d) ** 2 + 0.984375;
};

/** Size of the clear heading `t` seconds after the Result came up: from CLEAR_POP_FROM to exactly 1. */
export const headingScale = (t: number): number => {
    if (t >= P.CLEAR_POP_TIME) return 1;
    return P.CLEAR_POP_FROM + (1 - P.CLEAR_POP_FROM) * bounceOut(Math.max(0, t) / P.CLEAR_POP_TIME);
};

export interface ConfettiPiece {
    /** Offset from the start point. */
    x: number;
    y: number;
    alpha: number;
}

/**
 * The i-th confetti piece (0-based) after `t` seconds, from the start point (0, 0); y grows downward. The
 * pieces leave upwards at evenly spread angles, fall, and are gone at CLEAR_CONFETTI_TIME.
 */
export const confettiPiece = (i: number, t: number): ConfettiPiece => {
    const angle = -Math.PI + (Math.PI * (i + 0.5)) / P.CLEAR_CONFETTI_COUNT;
    const speed = P.CLEAR_CONFETTI_SPEED + P.CLEAR_CONFETTI_SPEED_STEP * (i % 3);
    const half = P.CLEAR_CONFETTI_TIME / 2;
    return {
        x: speed * Math.cos(angle) * t,
        y: speed * Math.sin(angle) * t + 0.5 * P.CLEAR_CONFETTI_GRAVITY * t * t,
        // Full for the first half, then fading like a light over the second.
        alpha: flashAlpha(t - half, half),
    };
};

/**
 * Where field cells end up after the full rows `cleared` (ascending) are removed in the same frame:
 * cells in a cleared row are gone, the others move down one row per cleared row below them.
 */
export const cellsAfterClear = (cells: readonly Cell[], cleared: readonly number[]): Cell[] => {
    const moved: Cell[] = [];
    for (const { c, r } of cells) {
        if (cleared.includes(r)) continue;
        moved.push({ c, r: r + cleared.filter((row) => row > r).length });
    }
    return moved;
};
