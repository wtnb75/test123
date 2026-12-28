// Auto-pause glue (docs/spec/pause.md). Pure; no Phaser. The state itself is the shared `PauseState`.
import { PauseState } from 'pause';

/** Longest frame, in seconds, a frame advances the game by (a longer frame is cut to this). */
export const MAX_DT = 0.05;

/** DOM key codes of the keys that resume: Space (the whack key) and Enter. */
export const RESUME_KEY_CODES: readonly number[] = [32, 13];

/** Opacity of the black veil over the game while auto-paused (docs/spec/pause.md). */
export const PAUSE_DIM_ALPHA = 0.6;

/** The veil and texts sit over everything, the HUD (100) and the cat veil (95) included. */
export const PAUSE_LAYER_DEPTH = 200;

/** Texts on the veil while paused: "PAUSED" and, below it, how to resume. */
export const PAUSE_TITLE = 'PAUSED';
export const PAUSE_HINT = 'タップか Space / Enter で再開';
export const PAUSE_TITLE_SIZE = 56;
export const PAUSE_HINT_SIZE = 28;
export const PAUSE_TITLE_OFFSET_Y = -20;
export const PAUSE_HINT_OFFSET_Y = 40;
export const PAUSE_TITLE_COLOR = '#ffffff';
export const PAUSE_HINT_COLOR = '#aaaaaa';

/** The shared auto-pause, set to this game's frame cap and resume keys. */
export function createPause(): PauseState {
    return new PauseState({ maxDt: MAX_DT, resumeKeyCodes: RESUME_KEY_CODES });
}
