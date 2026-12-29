import { PauseState } from 'pause';
import { DT_MAX } from '../params';

/** DOM key codes of the keys that resume: Space, ArrowUp and Enter. */
const RESUME_KEY_CODES = [32, 38, 13] as const;
const KEY_CODE_BY_NAME: Readonly<Record<string, number>> = { ' ': 32, ArrowUp: 38, Enter: 13 };

/** The shared auto-pause, set to this game's frame cap and resume keys (docs/spec/pause.md). */
export function createPause(): PauseState {
    return new PauseState({ maxDt: DT_MAX, resumeKeyCodes: RESUME_KEY_CODES });
}

/**
 * The key code of a key name (`keyName`: IME-safe, so the raw `keyCode` is not used). A key that does not
 * resume gets -1, which no resume key has.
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
 * A click or touch start. Returns true when the game handles it, false when the pause takes it (it must
 * neither act nor drag). Under the rotate
 * notice it returns true without offering the tap to the pause: the caller checks the notice itself.
 */
export function acceptPointerDown(pause: PauseState, noticeActive: boolean): boolean {
    return noticeActive || pause.acceptPointerDown();
}
