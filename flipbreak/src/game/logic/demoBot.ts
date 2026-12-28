// The Title demo's bot (docs/spec/title-demo.md "ボット"): decided from the game state and its own timers, no
// randomness.
import { DEMO_REFLIP_SECONDS, DEMO_STRIKES, DEMO_VARIANTS, LANE_X, W } from '../params';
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

/** One flipper of the bot: idle, waiting to press, holding it up, or resting after letting go. */
export interface DemoFlipperState {
    step: 'idle' | 'delay' | 'hold' | 'rest';
    /** Seconds left in the current step. */
    timer: number;
    /** How long the chosen strike holds the flipper up. */
    hold: number;
}

/** What the bot remembers between frames. */
export interface DemoBotState {
    /** Strikes chosen so far, starting from the run number: picks the next entry of DEMO_STRIKES. */
    strikes: number;
    readonly left: DemoFlipperState;
    readonly right: DemoFlipperState;
}

const idleFlipper = (): DemoFlipperState => ({ step: 'idle', timer: 0, hold: 0 });

export function newDemoBotState(run: number): DemoBotState {
    // The same period as the run aims, so only the checked combinations ever play.
    const n = DEMO_VARIANTS.length;
    return { strikes: ((Math.trunc(run) % n) + n) % n, left: idleFlipper(), right: idleFlipper() };
}

/** The demo is simulated in steps of this length whatever the display's frame rate is. */
export const DEMO_STEP_SECONDS = 1 / 60;

/**
 * Collects frame time and says whether to run one step now: `acc` is the leftover to pass back next frame. A
 * quarter step of slack keeps a jittery 60 Hz display stepping every frame; slower displays play slower.
 */
export function takeDemoStep(acc: number, deltaSeconds: number): { step: boolean; acc: number } {
    const total = acc + deltaSeconds;
    if (total < DEMO_STEP_SECONDS * 0.75) return { step: false, acc: total };
    return { step: true, acc: Math.min(total - DEMO_STEP_SECONDS, DEMO_STEP_SECONDS) };
}

/** Advances one flipper by `dt` seconds and returns whether it is pressed. `ballY` is null if the ball is not its. */
function stepFlipper(
    flipper: DemoFlipperState,
    state: DemoBotState,
    ballY: number | null,
    strikeHeight: number,
    dt: number,
): boolean {
    flipper.timer -= dt;
    if (flipper.step === 'idle') {
        const strike = DEMO_STRIKES[state.strikes % DEMO_STRIKES.length];
        if (ballY === null || ballY < strikeHeight + strike.dy) return false;
        state.strikes++;
        flipper.step = 'delay';
        flipper.timer = strike.delay;
        flipper.hold = strike.hold;
    }
    if (flipper.step === 'delay' && flipper.timer <= 0) {
        flipper.step = 'hold';
        flipper.timer = flipper.hold;
        return true;
    }
    if (flipper.step === 'hold') {
        if (flipper.timer > 0) return true;
        flipper.step = 'rest';
        flipper.timer = DEMO_REFLIP_SECONDS;
        return false;
    }
    if (flipper.step === 'rest' && flipper.timer <= 0) flipper.step = 'idle';
    return false;
}

/**
 * Writes this frame's input for the bot into `out` (the caller reuses one object) and advances `state` by `dt`
 * seconds. While the ball is ready in the lane the bot holds the plunger until the charge reaches its aim, then
 * lets go (the session launches it). On the table it presses the flipper on the side of the lowest ball, a little
 * early or late from the strike height, and keeps it up for a while.
 */
export function decideDemoInput(
    sight: DemoBotSight,
    params: DemoBotParams,
    state: DemoBotState,
    dt: number,
    out: FrameInput,
): void {
    out.left = false;
    out.right = false;
    out.charge = false;
    if (sight.phase !== 'playing' || sight.ready) {
        state.left.step = 'idle';
        state.right.step = 'idle';
        if (sight.phase === 'playing') out.charge = sight.charge < params.charge;
        return;
    }
    // A ball still in the launch lane is out of the flippers' reach.
    let target = sight.world.ball.x > LANE_X ? null : sight.world.ball;
    for (const b of sight.world.extras) {
        if (b.x <= LANE_X && (target === null || b.y > target.y)) target = b;
    }
    const onLeft = target !== null && target.x < W / 2;
    const onRight = target !== null && !onLeft;
    out.left = stepFlipper(state.left, state, onLeft ? target!.y : null, params.strikeHeight, dt);
    out.right = stepFlipper(state.right, state, onRight ? target!.y : null, params.strikeHeight, dt);
}
