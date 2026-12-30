// The Title demo's virtual fingers (docs/spec/title-demo.md "画面・Scene構成"): the bot's flipper presses
// and its hold-then-release of the plunger are shown with a pointing finger, so the operations read without
// words. Pure timing and geometry; no Phaser.
import { DEMO_RELEASE_PULSE, DEMO_RELEASE_RING_MAX_R, DEMO_RELEASE_RING_MIN_R } from '../params';
import { READY_BALL_X, READY_BALL_Y } from './guide';
import type { Phase } from './session';

/** The part of the demo the fingers read (the Demo Scene's bot input and session state fit it). */
export interface DemoGuideView {
    readonly left: boolean;
    readonly right: boolean;
    readonly ready: boolean;
    readonly charge: boolean;
    readonly phase: Phase;
}

export interface DemoGuideState {
    /** The bot was holding the plunger on the last step. */
    holding: boolean;
    /** Seconds since the bot let the plunger go; -1 when no release ring is showing. */
    releaseT: number;
}

/** Where the plunger finger's fingertip touches (the lane ball while it is ready). */
export const PLUNGER_FINGER = { x: READY_BALL_X, y: READY_BALL_Y } as const;

export const newDemoGuideState = (): DemoGuideState => ({ holding: false, releaseT: -1 });

/**
 * Advances the demo fingers by `dt` seconds. Holding means the bot is charging the plunger with the ball
 * ready to launch; the step after it lets go starts the release ring, which fades out over DEMO_RELEASE_PULSE.
 */
export function stepDemoGuide(state: DemoGuideState, view: DemoGuideView, dt: number): void {
    const holdingNow = view.phase === 'playing' && view.ready && view.charge;
    if (state.holding && !holdingNow) {
        state.releaseT = 0;
    } else if (state.releaseT >= 0) {
        state.releaseT += dt;
        if (state.releaseT >= DEMO_RELEASE_PULSE) state.releaseT = -1;
    }
    state.holding = holdingNow;
}

export interface DemoGuideFrame {
    /** A finger on the left / right flipper (the bot is holding that flipper up). */
    left: boolean;
    right: boolean;
    plunger: 'none' | 'hold' | 'release';
    /** The release ring at the ball when `plunger` is 'release' (0 otherwise). */
    releaseRadius: number;
    releaseAlpha: number;
}

/** What the demo fingers show for this frame. */
export function demoGuideFrame(state: DemoGuideState, view: DemoGuideView): DemoGuideFrame {
    let plunger: 'none' | 'hold' | 'release' = 'none';
    let releaseRadius = 0;
    let releaseAlpha = 0;
    if (state.holding) {
        plunger = 'hold';
    } else if (state.releaseT >= 0) {
        plunger = 'release';
        const u = Math.min(1, Math.max(0, state.releaseT / DEMO_RELEASE_PULSE));
        releaseRadius = DEMO_RELEASE_RING_MIN_R + (DEMO_RELEASE_RING_MAX_R - DEMO_RELEASE_RING_MIN_R) * u;
        releaseAlpha = 1 - u;
    }
    return { left: view.left, right: view.right, plunger, releaseRadius, releaseAlpha };
}
