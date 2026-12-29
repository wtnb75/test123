import { PauseState } from 'pause';
import { DT_MAX } from './config';

/** The shared auto-pause, limited to the wave phase: nothing advances while building (docs/spec/pause.md). */
class WavePause extends PauseState {
    constructor(private readonly isWave: () => boolean) {
        // mazetd has no keyboard controls, so only a tap resumes.
        super({ maxDt: DT_MAX, resumeKeyCodes: [] });
    }

    override trigger(): void {
        if (this.isWave()) super.trigger();
    }
}

export function createPause(isWave: () => boolean): PauseState {
    return new WavePause(isWave);
}
