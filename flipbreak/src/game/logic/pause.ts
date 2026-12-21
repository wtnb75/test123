// Auto-pause glue (docs/spec/pause.md). Pure; no Phaser. The state itself is the shared `PauseState`.
import { PauseState } from 'pause';
import { FRAME_DT_MAX } from '../params';
import type { InputRouter } from './input';
import type { GameSession } from './session';

/** DOM key codes that resume: the game's own keys (arrows, Z, `/`, Space) and Enter. */
export const RESUME_KEY_CODES: readonly number[] = [37, 39, 40, 90, 191, 32, 13];

/** The shared auto-pause, set to this game's frame cap and resume keys. */
export function createPause(): PauseState {
    return new PauseState({ maxDt: FRAME_DT_MAX, resumeKeyCodes: RESUME_KEY_CODES });
}

export interface PauseGate {
    /** Seconds to advance the game this frame (0 while paused). */
    dt: number;
    paused: boolean;
    /** True for the one frame in which the pause began (drop anything in flight). */
    started: boolean;
}

/**
 * Advances the pause for one frame. While paused, and on the frame it ends, every finger now down is ignored until
 * it is released (the resuming tap must not flip a flipper or charge the plunger), and the charge is dropped.
 * Call it before `InputRouter.route`, so the router sees the ignored fingers in the same frame.
 */
export function applyPause(
    pause: PauseState,
    router: InputRouter,
    session: GameSession,
    pointerIds: readonly number[],
    deltaMs: number,
): PauseGate {
    const wasPaused = pause.isPaused;
    const dt = pause.frame(deltaMs);
    const paused = pause.isPaused;
    if (paused || wasPaused) router.startBlock(pointerIds);
    if (paused) session.cancelCharge();
    return { dt, paused, started: pause.pausedThisFrame };
}
