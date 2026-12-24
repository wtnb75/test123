// Auto-pause glue (docs/spec/pause.md). Pure; no Phaser. The state itself is the shared `PauseState`.
import { PauseState } from 'pause';
import { MAX_FRAME_DT } from '../params';

/** DOM key codes of Space and Enter. The arrows are not here: the paddle moves while they are held. */
export const RESUME_KEY_CODES: readonly number[] = [32, 13];

/** The shared auto-pause, set to this game's frame cap and resume keys. */
export function createPause(): PauseState {
    return new PauseState({ maxDt: MAX_FRAME_DT, resumeKeyCodes: RESUME_KEY_CODES });
}

/** Which fingers may steer the paddle: one that met a pause is ignored until it leaves. Mice are never passed in. */
export class TouchGate {
    private readonly blocked = new Set<number>();

    /** The pause began: the fingers down now are ignored. */
    block(ids: readonly number[]): void {
        for (const id of ids) this.blocked.add(id);
    }

    /** A new press. `taken` is true when the pause took it (made while paused, or to resume). */
    press(id: number, taken: boolean): void {
        if (taken) this.blocked.add(id);
        else this.blocked.delete(id);
    }

    release(id: number): void {
        this.blocked.delete(id);
    }

    accepts(id: number): boolean {
        return !this.blocked.has(id);
    }
}
