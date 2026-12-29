import { PauseState } from 'pause';
import { MAX_FRAME } from '../params';

/**
 * The shared auto-pause (docs/spec/pause.md), off once the run has ended: the result screen has nothing to
 * protect. Space and Enter resume; the frame cap is the game's own.
 */
class RunPause extends PauseState {
    constructor(private readonly isOver: () => boolean) {
        super({ maxDt: MAX_FRAME, resumeKeyCodes: [32, 13] });
    }

    override trigger(): void {
        if (!this.isOver()) super.trigger();
    }
}

export function createPause(isOver: () => boolean): PauseState {
    return new RunPause(isOver);
}
