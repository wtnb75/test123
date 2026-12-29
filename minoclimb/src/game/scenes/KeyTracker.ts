import { Core, type Events, type Input } from 'phaser';
import type { PauseState } from 'pause';

const CAPTURED = 'UP,DOWN,LEFT,RIGHT,SPACE';

/**
 * Tracks which keys went down in this Scene's lifetime. Auto-repeat events are ignored, so a key that
 * was already held before the Scene started (e.g. the retry key) never shows up as pressed.
 * The set is cleared when the game loses focus or the tab is hidden, because the matching key-up
 * events never arrive.
 *
 * With `pause` (the Game scene), every key-down passes through the shared PauseState first: a press the
 * pause takes (a resume key, or any key while paused) is never recorded, and auto-repeat neither resumes
 * nor acts (docs/spec/pause.md).
 */
export class KeyTracker {
    readonly down = new Set<string>();
    /** Fresh key-downs since the last time the owner cleared it. */
    readonly pressed = new Set<string>();
    private readonly keyboard: Input.Keyboard.KeyboardPlugin;
    private readonly gameEvents: Events.EventEmitter;
    private readonly pause?: PauseState;

    constructor(keyboard: Input.Keyboard.KeyboardPlugin, gameEvents: Events.EventEmitter, pause?: PauseState) {
        this.keyboard = keyboard;
        this.gameEvents = gameEvents;
        this.pause = pause;
        keyboard.addCapture(CAPTURED);
        keyboard.on('keydown', this.onDown);
        keyboard.on('keyup', this.onUp);
        gameEvents.on(Core.Events.BLUR, this.onBlur);
        gameEvents.on(Core.Events.HIDDEN, this.onBlur);
    }

    destroy(): void {
        this.keyboard.off('keydown', this.onDown);
        this.keyboard.off('keyup', this.onUp);
        this.gameEvents.off(Core.Events.BLUR, this.onBlur);
        this.gameEvents.off(Core.Events.HIDDEN, this.onBlur);
        this.down.clear();
        this.pressed.clear();
    }

    private readonly onDown = (event: KeyboardEvent): void => {
        // The pause decides: a key it takes (to resume, or any key while paused) or an auto-repeat is not a press.
        if (this.pause && !this.pause.acceptKeyDown(event.keyCode, event.repeat)) return;
        if (event.repeat) return;
        this.down.add(event.code);
        this.pressed.add(event.code);
    };

    private readonly onUp = (event: KeyboardEvent): void => {
        this.down.delete(event.code);
    };

    private readonly onBlur = (): void => {
        this.down.clear();
    };
}
