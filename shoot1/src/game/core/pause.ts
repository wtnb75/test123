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
 * Whether a frame advances the run: false while the auto-pause holds the frame and after game over
 * (Game.update / Game.stepUpdate return). On such a frame the world, including a mine still in the
 * air, stays exactly where it was (docs/spec.md 地雷, pause.md).
 */
export function frameRuns(pause: PauseState, gameOver: boolean): boolean {
    return !pause.isPaused && !gameOver;
}

/**
 * A keydown while the game is running. Returns true when the game treats it as a normal press:
 * false while the auto-pause takes input, and false while the rotate notice is shown (the notice
 * takes every key, so it neither acts nor resumes; docs/spec/pause.md 停止のきっかけ).
 */
export function gameKeyDown(pause: PauseState, keyCode: number, repeat: boolean, rotateActive = false): boolean {
    if (rotateActive) return false;
    return pause.acceptKeyDown(keyCode, repeat);
}

/**
 * A keydown (Space, Enter, Z or another key). Returns true when the game acts on it as a mine key.
 * The pause takes a resume key, a repeat and any key while paused; so resuming neither places a
 * mine nor lets an auto-repeat of a held key place one. Under the rotate notice no key acts.
 */
export function pauseKeyDown(
    pause: PauseState, keyCode: number, repeat: boolean, rotateActive = false
): boolean {
    return gameKeyDown(pause, keyCode, repeat, rotateActive) && MINE_KEY_CODES.includes(keyCode);
}

/**
 * A pointer down. Returns true when the game handles it. False means it is taken (no mine, no joystick
 * drag): by the pause while paused (the tap resumes), or by the rotate notice without resuming.
 */
export function acceptPointerDown(pause: PauseState, rotateActive = false): boolean {
    if (rotateActive) return false;
    return pause.acceptPointerDown();
}

/**
 * The rotate notice appearing pauses the run (docs/spec/pause.md 停止のきっかけ). Going away does
 * not resume it: the player resumes with the same tap / Space / Enter as the auto-pause.
 */
export function rotatePromptChanged(pause: PauseState, active: boolean): void {
    if (active) pause.trigger();
}
