import { describe, expect, it, vi } from 'vitest';
import { onKeyDown, onKeyPress } from './scene';

type Listener = (event: KeyboardEvent) => void;

function fakeScene() {
    const listeners = new Map<string, Set<Listener>>();
    const shutdown: (() => void)[] = [];
    const scene = {
        input: {
            keyboard: {
                on: (name: string, fn: Listener) => void listeners.set(name, (listeners.get(name) ?? new Set()).add(fn)),
                off: (name: string, fn: Listener) => void listeners.get(name)?.delete(fn),
            },
        },
        events: { once: (_: 'shutdown', fn: () => void) => void shutdown.push(fn) },
    };
    const send = (name: string, event: KeyboardEvent) => {
        for (const fn of listeners.get(name) ?? []) fn(event);
    };
    return { scene, send, shutDown: () => shutdown.forEach((fn) => fn()) };
}

const press = (init: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({ key: 'a', code: 'KeyA', repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, ...init }) as KeyboardEvent;

const noKeyboard = () => ({ input: { keyboard: null }, events: { once: vi.fn() } });

describe('onKeyDown', () => {
    it('passes the key name and the event of a fresh press', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler);
        const event = press({ key: 'Process', code: 'KeyB' });

        send('keydown', event);

        expect(handler).toHaveBeenCalledWith('B', event);
    });

    it('acts once on an event that Phaser delivers again', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler);
        const event = press();

        send('keydown', event);
        send('keydown', event);

        expect(handler).toHaveBeenCalledTimes(1);
    });

    it.each([{ repeat: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }])('ignores a press with %o', (init) => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler);

        send('keydown', press(init));

        expect(handler).not.toHaveBeenCalled();
    });

    it('ignores Enter and Space that confirm IME text, and lets other composing keys through', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler);

        send('keydown', press({ key: 'Enter', code: 'Enter', isComposing: true }));
        send('keydown', press({ key: 'Process', code: 'Space', isComposing: true }));
        send('keydown', press({ isComposing: true }));

        expect(handler.mock.calls.map(([key]) => key)).toEqual(['a']);
    });

    it('passes auto-repeat only with allowRepeat', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler, { allowRepeat: true });

        send('keydown', press({ repeat: true }));

        expect(handler).toHaveBeenCalledTimes(1);
    });

    it('with raw, passes event.key as typed and delivers a re-sent event again', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler, { raw: true });
        const event = press({ key: 'Process', code: 'KeyB' });

        send('keydown', event);
        send('keydown', event);

        expect(handler.mock.calls.map(([key]) => key)).toEqual(['Process', 'Process']);
    });

    it('with raw, ignores every composing key, auto-repeat and shortcuts', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler, { raw: true });

        send('keydown', press({ isComposing: true }));
        send('keydown', press({ repeat: true }));
        send('keydown', press({ ctrlKey: true }));

        expect(handler).not.toHaveBeenCalled();
    });

    it('stops listening on shutdown', () => {
        const { scene, send, shutDown } = fakeScene();
        const handler = vi.fn();
        onKeyDown(scene, handler);

        shutDown();
        send('keydown', press());

        expect(handler).not.toHaveBeenCalled();
    });

    it('does nothing without a keyboard', () => {
        const scene = noKeyboard();

        onKeyDown(scene, vi.fn());

        expect(scene.events.once).not.toHaveBeenCalled();
    });
});

describe('onKeyPress', () => {
    it('runs the handler on each listed key, ignoring auto-repeat', () => {
        const { scene, send } = fakeScene();
        const handler = vi.fn();
        onKeyPress(scene, ['ENTER', 'SPACE'], handler);

        send('keydown-ENTER', press());
        send('keydown-SPACE', press());
        send('keydown-SPACE', press({ repeat: true }));

        expect(handler).toHaveBeenCalledTimes(2);
    });

    it('stops listening to every key on shutdown', () => {
        const { scene, send, shutDown } = fakeScene();
        const handler = vi.fn();
        onKeyPress(scene, ['ENTER', 'SPACE'], handler);

        shutDown();
        send('keydown-ENTER', press());
        send('keydown-SPACE', press());

        expect(handler).not.toHaveBeenCalled();
    });

    it('does nothing without a keyboard', () => {
        const scene = noKeyboard();

        onKeyPress(scene, ['ENTER'], vi.fn());

        expect(scene.events.once).not.toHaveBeenCalled();
    });
});
