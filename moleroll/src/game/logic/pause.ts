import { PauseState } from 'pause';

/**
 * The shared auto-pause (docs/spec/pause.md). Space and Enter resume. No frame cap: the run advances by the
 * whole delta, as it did without pausing.
 */
export function createPause(): PauseState {
    return new PauseState({ maxDt: Infinity, resumeKeyCodes: [32, 13] });
}
