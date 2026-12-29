import { PauseState } from 'pause';

/** Opacity of the black veil over the game while auto-paused (docs/spec/pause.md). */
export const PAUSE_DIM_ALPHA = 0.6;
/** The veil and texts sit over the HUD and every effect, below the rotate notice (depth 1000 in ui.ts). */
export const PAUSE_LAYER_DEPTH = 80;
export const PAUSE_TITLE = 'PAUSED';
export const PAUSE_HINT = 'タップか Space / Enter で再開';
export const PAUSE_TITLE_SIZE = 40;
export const PAUSE_HINT_SIZE = 18;
export const PAUSE_TITLE_OFFSET_Y = -30;
export const PAUSE_HINT_OFFSET_Y = 20;
export const PAUSE_TITLE_COLOR = '#ffffff';
export const PAUSE_HINT_COLOR = '#aaaaaa';

/** DOM key codes of the keys that resume: Space and Enter (not the letter keys that pick letters). */
const RESUME_KEY_CODES = [32, 13] as const;
const KEY_CODE_BY_NAME: Readonly<Record<string, number>> = { ' ': 32, Enter: 13 };

/**
 * The shared auto-pause, set to this game's resume keys. wordfall has no frame cap of its own, so a
 * resumed frame keeps the whole delta as before (docs/spec/pause.md).
 */
export function createPause(): PauseState {
    return new PauseState({ maxDt: Number.POSITIVE_INFINITY, resumeKeyCodes: RESUME_KEY_CODES });
}

/**
 * The DOM key code of a key name (`keyName`: IME-safe, so the raw keyCode is not used). A key that does
 * not resume gets -1, which no resume key has.
 */
export const keyCodeOf = (key: string): number => KEY_CODE_BY_NAME[key] ?? -1;

/**
 * A new key press. Returns true when the game treats it as a normal press, false when the pause takes it
 * (a paused or just-triggered game). Under the rotate notice nothing is offered to the pause: the notice
 * takes all input, so it can never resume.
 */
export function pauseKeyDown(pause: PauseState, key: string, noticeActive: boolean): boolean {
    return noticeActive || pause.acceptKeyDown(keyCodeOf(key), false);
}

/**
 * A tap or click. Returns true when the game handles it, false when the pause takes it (it must neither
 * pick nor discard). Under the rotate
 * notice it returns true without offering the tap to the pause: the caller checks the notice itself.
 */
export function acceptPointerDown(pause: PauseState, noticeActive: boolean): boolean {
    return noticeActive || pause.acceptPointerDown();
}
