// Auto-pause glue (docs/spec/pause.md). Pure; no Phaser. The state itself is the shared `PauseState`.
import { PauseState } from 'pause';

/** Longest frame, in seconds, a frame advances the game by (a longer frame is cut to this). */
export const MAX_DT = 0.05;

/** DOM key codes of the keys that resume: Space (the whack key) and Enter. */
export const RESUME_KEY_CODES: readonly number[] = [32, 13];

/** Opacity of the black veil over the game while auto-paused (docs/spec/pause.md). */
export const PAUSE_DIM_ALPHA = 0.6;

/** The veil and texts sit over everything, the HUD (100) and the cat veil (95) included. */
export const PAUSE_LAYER_DEPTH = 200;

/** Texts on the veil while paused: "PAUSED" and, below it, a play icon (tap or Space / Enter resumes). */
export const PAUSE_TITLE = 'PAUSED';
export const PAUSE_HINT = '▶';
export const PAUSE_TITLE_SIZE = 56;
export const PAUSE_HINT_SIZE = 36;
export const PAUSE_TITLE_OFFSET_Y = -20;
export const PAUSE_HINT_OFFSET_Y = 40;
export const PAUSE_TITLE_COLOR = '#ffffff';
export const PAUSE_HINT_COLOR = '#aaaaaa';

/** The shared auto-pause, set to this game's frame cap and resume keys. */
export function createPause(): PauseState {
    return new PauseState({ maxDt: MAX_DT, resumeKeyCodes: RESUME_KEY_CODES });
}

/** The parts of Phaser's TweenManager the pause touches (only what the tests need to fake). */
export interface PausableTweens {
    paused: boolean;
    startTime: number;
    prevTime: number;
    pauseAll(): unknown;
    resumeAll(): unknown;
}

/** The parts of a Phaser Scene the tween pause needs. */
export interface PauseTweenScene {
    events: { once(event: 'shutdown', fn: () => void): unknown };
    game: {
        events: {
            on(event: string, fn: () => void): unknown;
            off(event: string, fn: () => void): unknown;
        };
    };
}

/** The two core events that pause the game (the values of Phaser's HIDDEN and BLUR). */
const PAUSE_TRIGGER_EVENTS = ['hidden', 'blur'] as const;

/**
 * Freezes the effect tweens the moment a pause trigger arrives, before the next frame's tween step
 * (Game.update runs after the TweenManager, so pausing there would let one step slip through).
 */
export function bindPauseTweens(scene: PauseTweenScene, tweens: PausableTweens): void {
    const pauseTweens = () => {
        tweens.pauseAll();
    };
    for (const event of PAUSE_TRIGGER_EVENTS) scene.game.events.on(event, pauseTweens);
    scene.events.once('shutdown', () => {
        for (const event of PAUSE_TRIGGER_EVENTS) scene.game.events.off(event, pauseTweens);
    });
}

/**
 * Resumes the tweens from where they stopped, dropping the paused wall time from Phaser's timeline:
 * the TweenManager samples Date.now() in getDelta and skips it while paused, so without the shift the
 * first step after resume would apply the whole pause (or Phaser's 33 ms lagSkip for a long pause).
 */
export function resumeTweens(tweens: PausableTweens, now = Date.now()): void {
    const pauseMs = now - tweens.prevTime;
    if (pauseMs > 0) {
        tweens.prevTime += pauseMs;
        tweens.startTime += pauseMs;
    }
    tweens.resumeAll();
}
