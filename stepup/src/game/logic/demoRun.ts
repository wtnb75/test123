// The Title demo's run (docs/spec/title-demo.md): the Title's clock (title-demo) and the sim the bot plays.
import type { DemoGame, DemoOptions } from 'title-demo';
import { DEMO_FADE_SECONDS, DEMO_RUN_SECONDS } from '../params';
import { decideDemoInput } from './demoBot';
import { createSim, type Sim, stepSim, willRunStep } from './sim';
import { FIRST_STAGE } from './stages';

// The runner's one "round" is a no-op that ends at the half-way point; a wait of the same length follows, so
// the curtain starts to close DEMO_RUN_SECONDS after the run began.
export type RunState = null;
export type RunAction = 0;

export const DEMO_RUN_GAME: DemoGame<RunState, RunAction, null> = {
    start: () => null,
    plan: () => [0],
    play: () => ({ moved: true, roundDone: true, detail: null }),
};

export const DEMO_RUN_OPTIONS: DemoOptions = {
    rounds: 1,
    timing: { stepMs: 0, waitMs: (DEMO_RUN_SECONDS * 1000) / 2, fadeMs: DEMO_FADE_SECONDS * 1000 },
};

/** One demo run: stage 1's sim and the demo clock the bot wanders by. */
export interface DemoRun {
    sim: Sim;
    /** Seconds since this run began. */
    elapsed: number;
}

/** A fresh run (stage 1) for a screen height. */
export function createDemoRun(height: number): DemoRun {
    return { sim: createSim(height, FIRST_STAGE), elapsed: 0 };
}

/**
 * One frame of the demo. A run that ended (hit, left behind or cleared) starts over from the beginning on the
 * next frame; otherwise the bot plays this frame and the sim steps by `dt` with `rng` for the bullets. The
 * bot decides from the sim's current state, so its press is fed only on a frame that runs a fixed step; on a
 * frame with no step (shorter than FIXED_DT) it would otherwise pile up and apply the same press repeatedly.
 */
export function advanceDemoRun(run: DemoRun, dt: number, rng: () => number): DemoRun {
    let next = run;
    if (next.sim.outcome !== null) next = createDemoRun(next.sim.height);
    next.elapsed += dt;
    const input = decideDemoInput(next.sim, next.elapsed);
    const actions = willRunStep(next.sim, dt) ? input.actions : 0;
    stepSim(next.sim, input.dir, actions, dt, rng);
    return next;
}
