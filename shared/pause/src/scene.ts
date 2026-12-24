// Scene-side glue of the auto-pause: the trigger wiring and the veil. Only types are imported from Phaser,
// so the package has no runtime dependency on it.
import type { GameObjects, Scene, Types } from 'phaser';
import type { PauseState } from './pause';

/** The values of Phaser's `Core.Events.HIDDEN` and `Core.Events.BLUR`. */
const TRIGGER_EVENTS = ['hidden', 'blur'] as const;

interface Listenable {
    on(event: string, fn: () => void): unknown;
    off(event: string, fn: () => void): unknown;
}

/** The part of a Phaser Scene the wiring needs. */
export interface PauseSceneLike {
    events: { once(event: 'shutdown', fn: () => void): unknown };
    game: { events: Listenable };
}

/** Pauses `pause` when the page goes hidden or the window loses focus, until `scene` shuts down. */
export function bindPauseTriggers(scene: PauseSceneLike, pause: PauseState): void {
    const events = scene.game.events;
    const trigger = () => pause.trigger();
    for (const event of TRIGGER_EVENTS) events.on(event, trigger);
    scene.events.once('shutdown', () => {
        for (const event of TRIGGER_EVENTS) events.off(event, trigger);
    });
}

export interface PauseText {
    x: number;
    y: number;
    text: string;
    style: Types.GameObjects.Text.TextStyle;
}

export interface PauseOverlayOptions {
    /** Size of the logical screen the veil covers. */
    width: number;
    height: number;
    /** Opacity of the black veil. */
    dimAlpha: number;
    depth: number;
    title: PauseText;
    hint: PauseText;
}

/** Builds the veil and its two texts, hidden and fixed to the screen; the scene shows it while paused. */
export function createPauseOverlay(scene: Scene, options: PauseOverlayOptions): GameObjects.Container {
    const { width, height, dimAlpha, depth } = options;
    const veil = scene.add.rectangle(width / 2, height / 2, width, height, 0x000000, dimAlpha);
    const texts = [options.title, options.hint].map(({ x, y, text, style }) => scene.add.text(x, y, text, style).setOrigin(0.5));
    return scene.add.container(0, 0, [veil, ...texts]).setScrollFactor(0).setDepth(depth).setVisible(false);
}
