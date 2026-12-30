import { PauseState } from 'pause';

/** Opacity of the black veil over the game while auto-paused (docs/spec/pause.md). */
export const PAUSE_DIM_ALPHA = 0.6;
/** The veil and texts sit over the table, the hint button and the result buttons. */
export const PAUSE_LAYER_DEPTH = 6000;
export const PAUSE_TITLE = 'PAUSED';
export const PAUSE_TITLE_SIZE = 56;
export const PAUSE_TITLE_OFFSET_Y = -20;
export const PAUSE_TITLE_COLOR = '#ffffff';
/** The resume badge (a ring with a play triangle) under PAUSED, instead of a text hint. */
export const PAUSE_RESUME_OFFSET_Y = 40;
export const PAUSE_RESUME_ICON_SIZE = 48;
export const PAUSE_RESUME_COLOR = 0xaaaaaa;

/** The shared auto-pause. calc1 counts wall time, so a frame is not capped (docs/spec/pause.md). */
export function createPause(): PauseState {
    return new PauseState({ maxDt: Number.POSITIVE_INFINITY });
}

/**
 * The Scene's clock in ms. It advances by the wall time between frames while the game is running, and
 * stands still while paused, so a pause only removes the time it lasted (the rest of a round is the same
 * as without it).
 */
export class GameClock {
    private elapsedMs = 0;
    private lastWallMs: number | null = null;

    get nowMs(): number {
        return this.elapsedMs;
    }

    /** Starts from zero; `startWallMs` is the wall time of the moment it starts (the next frame counts from it). */
    reset(startWallMs: number | null = null): void {
        this.elapsedMs = 0;
        this.lastWallMs = startWallMs;
    }

    /** Call once per frame with the frame's wall time and whether the game is running. */
    tick(wallMs: number, running: boolean): void {
        const last = this.lastWallMs;
        this.lastWallMs = wallMs;
        if (!running || last === null) return;
        this.elapsedMs += Math.max(0, wallMs - last);
    }
}
