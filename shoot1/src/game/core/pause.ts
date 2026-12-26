import { PauseState } from 'pause';
import { MAX_DT } from './constants';

// The game's auto-pause glue (docs/spec/pause.md). The state itself is the shared `PauseState`.

/** DOM key codes of the keys that resume: Space and Enter. */
export const RESUME_KEY_CODES: readonly number[] = [32, 13];

/** DOM key codes of the keys that place a mine: Space and Z. */
export const MINE_KEY_CODES: readonly number[] = [32, 90];

/** The shared auto-pause, set to this game's frame cap and resume keys. */
export function createPause(): PauseState {
    return new PauseState({ maxDt: MAX_DT, resumeKeyCodes: RESUME_KEY_CODES });
}

/**
 * A keydown (Space, Enter, Z or another key). Returns true when the game acts on it as a mine key.
 * The pause takes a resume key, a repeat and any key while paused; so resuming neither places a
 * mine nor lets an auto-repeat of a held key place one.
 */
export function pauseKeyDown(pause: PauseState, keyCode: number, repeat: boolean): boolean {
    return pause.keyDown(keyCode, repeat) && MINE_KEY_CODES.includes(keyCode);
}
