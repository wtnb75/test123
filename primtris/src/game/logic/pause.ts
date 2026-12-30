// Auto-pause glue (docs/spec/pause.md): the shared PauseState, the overlay look, and this game's
// input gates and grab continuation. Pure, no Phaser.
import { PauseState } from 'pause';

/** Opacity of the black veil over the game while auto-paused (docs/spec/pause.md). */
export const PAUSE_DIM_ALPHA = 0.6;
/** The veil and texts sit over the HUD and every effect (the factor popup is at depth 20). */
export const PAUSE_LAYER_DEPTH = 100;
export const PAUSE_TITLE = 'PAUSED';
/** The resume cue: a play icon (tap, Space or Enter resumes; there is no text). */
export const PAUSE_HINT = '\u25b6';
export const PAUSE_TITLE_SIZE = 48;
export const PAUSE_HINT_SIZE = 44;
export const PAUSE_TITLE_OFFSET_Y = -34;
export const PAUSE_HINT_OFFSET_Y = 30;
export const PAUSE_TITLE_COLOR = '#ffffff';
export const PAUSE_HINT_COLOR = '#aaaaaa';

/** DOM key codes of the keys that resume: Space (32) and Enter (13). */
export const RESUME_KEY_CODES: readonly number[] = [32, 13];

/** What a key does in the Game scene when the game acts on it. */
export type GameAction = 'left' | 'right' | 'drop' | 'hold';

/** The game's key map that the pause guards: arrows, Enter/Down to drop, H to hold. */
const KEY_ACTIONS: Readonly<Record<number, GameAction>> = {
    37: 'left',
    39: 'right',
    13: 'drop',
    40: 'drop',
    72: 'hold'
};

/**
 * The shared auto-pause, set to this game's resume keys. primtris never capped a frame of its own, so
 * a running or resumed frame keeps the whole delta as before (docs/spec/pause.md).
 */
export function createPause(): PauseState {
    return new PauseState({ maxDt: Number.POSITIVE_INFINITY, resumeKeyCodes: RESUME_KEY_CODES });
}

/**
 * Offers a keydown to the pause first. While paused, or between a trigger and its first frame, the pause
 * takes every key (a fresh Space or Enter resumes then), so the game acts on nothing. Otherwise the key
 * keeps its usual game action (null for a key with none, such as Space).
 */
export function keyAction(pause: PauseState, keyCode: number, repeat: boolean): GameAction | null {
    if (pause.takesInput) {
        pause.acceptKeyDown(keyCode, repeat);
        return null;
    }

    return KEY_ACTIONS[keyCode] ?? null;
}

/** Offers a pointerdown to the pause first; true when the game handles it (the pause did not take it). */
export function acceptPointerDown(pause: PauseState): boolean {
    return pause.acceptPointerDown();
}

/**
 * How the number is held: `grabbed` while a finger holds it, `continued` after a pause interrupted the
 * grab (it waits for a fresh touch, does not drop and its wait does not tick), `free` otherwise.
 */
export type GrabPhase = 'free' | 'grabbed' | 'continued';

export interface GrabState {
    phase: GrabPhase;
}

export const createGrabState = (): GrabState => ({ phase: 'free' });

/** A pointer went down on the number: grabbed again (also from `continued`). */
export const grabDown = (): GrabState => ({ phase: 'grabbed' });

export const isGrabbing = (state: GrabState): boolean => state.phase === 'grabbed';

/** A continued grab holds the READY wait: the number does not fall (nor time out) until a fresh touch. */
export const grabHoldsWait = (state: GrabState): boolean => state.phase === 'continued';

/** The pause began: an active grab carries on as `continued`; any other state stays as it is. */
export const pauseGrab = (state: GrabState): GrabState =>
    state.phase === 'grabbed' ? { phase: 'continued' } : state;

/** A pointer went up: an active grab drops the number; a `continued` grab does not. */
export const grabUp = (state: GrabState): { state: GrabState; drop: boolean } => {
    if (state.phase !== 'grabbed') {
        return { state, drop: false };
    }

    return { state: createGrabState(), drop: true };
};
