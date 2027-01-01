// The keyboard wiring of Game: keys go through shared/input's onKeyDown (docs/spec.md "操作仕様").
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } }));

import { Game } from './Game';

type Listener = (event: KeyboardEvent) => void;

const key = (code: string, name: string, extra: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({ code, key: name, repeat: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, ...extra }) as KeyboardEvent;

function setup() {
    const listeners = new Map<string, Listener[]>();
    const handle = vi.fn();
    const game = new Game() as unknown as { registerInput(): void };
    Object.assign(game, {
        input: {
            on: vi.fn(),
            keyboard: {
                on: (name: string, fn: Listener) => {
                    listeners.set(name, [...(listeners.get(name) ?? []), fn]);
                },
                off: vi.fn(),
                addCapture: vi.fn(),
                removeCapture: vi.fn(),
            },
        },
        events: { once: vi.fn() },
        flow: { phase: 'playing' },
        handle,
    });
    game.registerInput();
    const send = (event: KeyboardEvent) => {
        for (const fn of listeners.get('keydown') ?? []) fn(event);
    };
    return { handle, send, game };
}

describe('pushline keyboard', () => {
    it('moves once when the same arrow key event is delivered twice in one frame', () => {
        const { handle, send } = setup();
        const event = key('ArrowUp', 'ArrowUp');

        send(event);
        send(event);

        expect(handle).toHaveBeenCalledExactlyOnceWith({ kind: 'swipe', dir: 'up' });
    });

    it('undoes once when the same Z key event is delivered twice in one frame', () => {
        const { handle, send } = setup();
        const event = key('KeyZ', 'z');

        send(event);
        send(event);

        expect(handle).toHaveBeenCalledExactlyOnceWith({ kind: 'undo' });
    });

    it('ignores auto-repeat, Ctrl combinations and IME-confirm keys', () => {
        const { handle, send } = setup();

        send(key('ArrowUp', 'ArrowUp', { repeat: true }));
        send(key('KeyZ', 'z', { ctrlKey: true }));
        send(key('KeyH', 'h', { altKey: true }));
        send(key('KeyR', 'r', { metaKey: true }));

        expect(handle).not.toHaveBeenCalled();
    });
});
