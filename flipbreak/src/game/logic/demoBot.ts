// The Title demo's bot (docs/spec/title-demo.md "ボット"): a pure decision from the game state, no randomness.
import { DEMO_VARIANTS, W } from '../params';
import type { FrameInput, Phase } from './session';

/** What the bot aims at in one run: the plunger charge it releases at, and the ball height (y) it flips at. */
export interface DemoBotParams {
    /** Plunger charge, 0..1. */
    readonly charge: number;
    /** The ball's y on the table where the bot presses its side's flipper. */
    readonly strikeHeight: number;
}

/** The part of the session the bot reads (a GameSession fits it as it is). */
export interface DemoBotSight {
    readonly phase: Phase;
    readonly ready: boolean;
    readonly charge: number;
    readonly world: {
        readonly ball: { readonly x: number; readonly y: number };
        readonly extras: readonly { readonly x: number; readonly y: number }[];
    };
}

/** The aim of a run: both the charge and the strike height change from one run to the next. */
export function demoRunParams(run: number): DemoBotParams {
    const n = DEMO_VARIANTS.length;
    return DEMO_VARIANTS[((Math.trunc(run) % n) + n) % n];
}

/**
 * Writes this frame's input for the bot into `out` (the caller reuses one object). While the ball is ready in the
 * lane the bot holds the plunger until the charge reaches its aim, then lets go (the session launches it). On the
 * table it presses the flipper on the side of the lowest ball once the ball has come down to the strike height.
 */
export function decideDemoInput(sight: DemoBotSight, params: DemoBotParams, out: FrameInput): void {
    out.left = false;
    out.right = false;
    out.charge = false;
    if (sight.phase !== 'playing') return;
    if (sight.ready) {
        out.charge = sight.charge < params.charge;
        return;
    }
    let bx = sight.world.ball.x;
    let by = sight.world.ball.y;
    for (const b of sight.world.extras) {
        if (b.y > by) {
            bx = b.x;
            by = b.y;
        }
    }
    if (by < params.strikeHeight) return;
    if (bx < W / 2) out.left = true;
    else out.right = true;
}
