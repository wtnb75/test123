// Closing the word book from the keyboard (docs/spec/wordbook.md "操作仕様"): Escape closes it also while a
// Japanese IME is on (the browser then reports `key: 'Process'` with `code: 'Escape'`), while Space / Enter
// that confirm IME text do not. Phaser cannot run in Vitest: stub what create() touches.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
    Scene: class {},
    Scale: { Events: { RESIZE: 'resize' } },
}));

import { Wordbook } from './Wordbook';

interface FakeObject {
    [key: string]: unknown;
}

/** A game object: every method returns itself. */
const fakeObject = (): FakeObject => {
    const target: FakeObject = {};
    const proxy: FakeObject = new Proxy(target, {
        get(object, key) {
            if (key in object) return object[key as string];
            return () => proxy;
        },
    });
    return proxy;
};

type Listener = (event: Record<string, unknown>) => void;

interface KeyInit {
    key: string;
    code: string;
    isComposing?: boolean;
    repeat?: boolean;
}

const setup = () => {
    const keyListeners: Listener[] = [];
    const start = vi.fn();
    const scene = {
        cameras: { main: { setBackgroundColor: () => undefined }, add: () => fakeObject() },
        add: {
            text: () => fakeObject(),
            rectangle: () => fakeObject(),
            container: () => fakeObject(),
            zone: () => fakeObject(),
        },
        input: {
            keyboard: {
                on: (name: string, fn: Listener) => {
                    if (name === 'keydown') keyListeners.push(fn);
                },
                off: () => undefined,
            },
            on: () => undefined,
            off: () => undefined,
            mousePointer: { isDown: false, x: 0, y: 0 },
        },
        events: { once: () => undefined },
        scale: {
            parentSize: { width: 375, height: 550 },
            gameSize: { width: 360, height: 528 },
            setGameSize: () => undefined,
            on: () => undefined,
            off: () => undefined,
        },
        scene: { start },
    };
    const wordbook = Object.assign(new Wordbook(), scene);
    wordbook.create();
    const keydown = (init: KeyInit) => {
        for (const listener of keyListeners) {
            listener({ ctrlKey: false, metaKey: false, altKey: false, repeat: false, isComposing: false, ...init });
        }
    };
    return { keydown, start };
};

beforeEach(() => {
    vi.stubGlobal('localStorage', {
        getItem: () => JSON.stringify({ words: ['CAT', 'DOG'] }),
        setItem: () => undefined,
    });
    vi.stubGlobal('window', { location: { search: '' } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('Wordbook keys (docs/spec/wordbook.md "操作仕様")', () => {
    it('closes on Escape while an IME is on (key Process, code Escape)', () => {
        const { keydown, start } = setup();
        keydown({ key: 'Process', code: 'Escape', isComposing: true });
        expect(start).toHaveBeenCalledExactlyOnceWith('Title', {});
    });

    it.each([
        ['Escape', { key: 'Escape', code: 'Escape' }],
        ['Space', { key: ' ', code: 'Space' }],
        ['Enter', { key: 'Enter', code: 'Enter' }],
    ] as const)('closes on a plain %s', (_name, init) => {
        const { keydown, start } = setup();
        keydown(init);
        expect(start).toHaveBeenCalledExactlyOnceWith('Title', {});
    });

    it.each([
        ['Enter that confirms IME text', { key: 'Enter', code: 'Enter', isComposing: true }],
        ['Space that converts IME text (Process)', { key: 'Process', code: 'Space', isComposing: true }],
    ] as const)('does not close on %s', (_name, init) => {
        const { keydown, start } = setup();
        keydown(init);
        expect(start).not.toHaveBeenCalled();
    });
});
