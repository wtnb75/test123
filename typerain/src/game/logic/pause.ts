import { PauseState } from 'pause';
import { DT_MAX_SEC } from '../params';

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

/** DOM key codes of the keys that resume: Space and Enter (not the letter keys typed into the input). */
const RESUME_KEY_CODES = [32, 13] as const;
const KEY_CODE_BY_NAME: Readonly<Record<string, number>> = { ' ': 32, Enter: 13 };

/**
 * The shared auto-pause, set to this game's resume keys and to the same frame cap Round.step uses
 * (DT_MAX_SEC), so a resumed or long frame advances the game no further than a normal one.
 */
export function createPause(): PauseState {
    return new PauseState({ maxDt: DT_MAX_SEC, resumeKeyCodes: RESUME_KEY_CODES });
}

/** The DOM key code of a key name; a key that never resumes gets -1. */
export const keyCodeOf = (key: string): number => KEY_CODE_BY_NAME[key] ?? -1;

/** True when the key press is a new press of a resume key (not auto-repeat). */
export const isResumePress = (key: string, repeat: boolean): boolean => !repeat && keyCodeOf(key) !== -1;

/**
 * A keydown. Returns true when the game treats it as a normal key press, false when the pause (or the rotate
 * notice) takes it. Under the notice nothing is offered to the pause, so it can never resume there.
 */
export function pauseKeyDown(pause: PauseState, key: string, repeat: boolean, noticeActive: boolean): boolean {
    if (noticeActive) return false;
    return pause.acceptKeyDown(keyCodeOf(key), repeat);
}

/**
 * A click or tap start. Returns true when the game handles it, false when the pause takes it (a resume tap
 * must not act on the game). Under the rotate
 * notice it returns true without offering the tap to the pause: the caller checks the notice itself.
 */
export function acceptPointerDown(pause: PauseState, noticeActive: boolean): boolean {
    return noticeActive || pause.acceptPointerDown();
}

/**
 * A typed letter from the hidden input: returns it when the game should apply it, or null when the pause (or
 * the rotate notice) takes it. So letters typed while paused never count (keystrokes, miss, score or lives).
 */
export function acceptChar(pause: PauseState, ch: string, noticeActive: boolean): string | null {
    return noticeActive || pause.takesInput ? null : ch;
}
