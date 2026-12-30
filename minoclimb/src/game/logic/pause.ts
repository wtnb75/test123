// Auto-pause glue (docs/spec/pause.md). Pure; no Phaser. The state itself is the shared `PauseState`.
import { PauseState } from 'pause';
import { P } from '../params';

/** DOM key codes of the keys that resume: Space and Enter (a fresh press after the pause began). */
export const RESUME_KEY_CODES: readonly number[] = [32, 13];

/** Text on the veil while paused, and the play icon under it (resume by tapping or pressing Space / Enter). */
export const PAUSE_TITLE = 'PAUSED';
export const PAUSE_HINT = '▶';
export const PAUSE_TITLE_COLOR = '#ffffff';
export const PAUSE_HINT_COLOR = '#aaaaaa';

/** The shared auto-pause, set to this game's frame cap (`MAX_DT`) and resume keys. */
export function createPause(): PauseState {
    return new PauseState({ maxDt: P.MAX_DT, resumeKeyCodes: RESUME_KEY_CODES });
}
