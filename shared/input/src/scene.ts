// Scene-side glue of the key handlers. The Scene type is structural, so the package needs no Phaser import.
import { firstTimeOnly, isImeCommitKey, keyName } from './keys';

type Listener = (event: KeyboardEvent) => void;

/** The part of a Phaser Scene the key handlers need. */
export interface KeySceneLike {
    input: {
        keyboard: {
            on(event: string, fn: Listener): unknown;
            off(event: string, fn: Listener): unknown;
        } | null;
    };
    events: { once(event: 'shutdown', fn: () => void): unknown };
}

export interface KeyDownOptions {
    /** Also run on auto-repeat (a held key). */
    allowRepeat?: boolean;
    /**
     * Hand over `event.key` as typed: no IME stand-in, every key is ignored while composing, and an event that
     * Phaser delivers again runs the handler again.
     */
    raw?: boolean;
}

function listen(scene: KeySceneLike, names: readonly string[], listener: Listener): void {
    const kb = scene.input.keyboard;
    if (!kb) return;
    for (const name of names) kb.on(name, listener);
    scene.events.once('shutdown', () => {
        for (const name of names) kb.off(name, listener);
    });
}

/**
 * Runs `handler` on a keydown with the key's name (see `keyName`: IME-safe), ignoring auto-repeat, events
 * Phaser delivers again, Ctrl / Alt / Meta combinations and Enter / Space that confirm IME text; removed on
 * Scene shutdown.
 */
export function onKeyDown(
    scene: KeySceneLike,
    handler: (key: string, event: KeyboardEvent) => void,
    { allowRepeat = false, raw = false }: KeyDownOptions = {},
): void {
    const isNew = firstTimeOnly<KeyboardEvent>();
    listen(scene, ['keydown'], (event) => {
        if (!raw && !isNew(event)) return; // Phaser re-delivers earlier events when keys arrive within one frame
        if (event.ctrlKey || event.metaKey || event.altKey) return; // browser shortcuts, not play
        if (!allowRepeat && event.repeat) return;
        const key = raw ? event.key : keyName(event);
        if (raw ? event.isComposing : isImeCommitKey(key, event.isComposing)) return; // IME text, not a game key
        handler(key, event);
    });
}

/** Runs `handler` on a fresh press of any of `keys` (Phaser key names; auto-repeat ignored). */
export function onKeyPress(scene: KeySceneLike, keys: readonly string[], handler: () => void): void {
    listen(
        scene,
        keys.map((key) => `keydown-${key}`),
        (event) => {
            if (!event.repeat) handler();
        },
    );
}
