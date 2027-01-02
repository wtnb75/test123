// The wiring of the best record in Result and Title, with a stand-in for Phaser.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ Scene: class {}, Input: {} }));
vi.mock('game-list-link', () => ({ showGameListLink: () => undefined }));

/** A game object: every method returns itself; `setText` is remembered. */
const fakeObject = (text = ''): { text: string } => {
    const target = { text, x: 270, y: 300, width: 100, height: 40, displayHeight: 40 };
    const proxy: typeof target = new Proxy(target, {
        get: (object, key) => {
            if (key in object) return object[key as keyof typeof object];
            return (...args: unknown[]) => {
                if (key === 'setText') object.text = String(args[0]);
                return proxy;
            };
        }
    });
    return proxy;
};

type Tap = (pointer: { x: number; y: number }) => void;
type KeyHandler = (event: KeyboardEvent) => void;

const key = (code: string, extra: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({
        key: code,
        code,
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isComposing: false,
        ...extra,
    }) as KeyboardEvent;

const fakeScene = () => {
    const texts: { text: string }[] = [];
    const keys = new Map<string, KeyHandler>();
    const taps = new Map<string, Tap>();
    const start = vi.fn();
    const scene = {
        cameras: { main: { width: 540, height: 960, setBackgroundColor: () => undefined } },
        add: {
            text: (_x: number, _y: number, text: string) => {
                const object = fakeObject(text);
                texts.push(object);
                return object;
            },
            rectangle: () => fakeObject(),
            graphics: () => fakeObject()
        },
        input: {
            on: (name: string, handler: Tap) => taps.set(name, handler),
            off: () => undefined,
            keyboard: { on: (name: string, handler: KeyHandler) => keys.set(name, handler), off: () => undefined }
        },
        events: { once: () => undefined },
        time: { delayedCall: () => undefined },
        scene: { start }
    };
    return { scene, texts, keys, taps, start, shown: () => texts.map((object) => object.text) };
};

const data = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => void data.set(key, value));

const saved = (score: number) => JSON.stringify({ score, label: String(score) });

beforeEach(() => {
    vi.resetModules();
    data.clear();
    setItem.mockClear();
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem });
});

describe('Result', () => {
    it('records the run once on entering and announces the new record', async () => {
        data.set('primtris.best.3', saved(10));
        data.set('primtris.best.2', saved(7));
        const { Result } = await import('./Result');
        const fake = fakeScene();
        const result = Object.assign(new Result(), fake.scene);
        result.init({ score: 42, digitCount: 3 });

        result.create();

        expect(setItem.mock.calls.map(([key]) => key)).toEqual(['primtris.best.3', 'primtris.best']);
        expect(data.get('primtris.best.2')).toBe(saved(7));
        expect(fake.shown()).toContain('NEW BEST!\nBEST 42');

        fake.keys.get('keydown')?.(key('Enter'));
        expect(setItem).toHaveBeenCalledTimes(2);
    });
});

describe('Result keyboard auto-repeat', () => {
    it('retries on Enter even when it is an auto-repeat after the input guard', async () => {
        const { Result } = await import('./Result');
        const fake = fakeScene();
        const result = Object.assign(new Result(), fake.scene);
        result.init({ score: 1, digitCount: 2 });
        result.create();
        result.update(0, 499);

        fake.keys.get('keydown')?.(key('Enter', { repeat: true }));
        expect(fake.start).not.toHaveBeenCalled();

        result.update(0, 1);
        fake.keys.get('keydown')?.(key('Enter', { repeat: true }));
        expect(fake.start).toHaveBeenCalledExactlyOnceWith('Game', { digitCount: 2 });
    });
});

describe('Result input guard', () => {
    it('ignores taps and keys for 500 ms, then a tap still leaves', async () => {
        const { Result } = await import('./Result');
        const fake = fakeScene();
        const result = Object.assign(new Result(), fake.scene);
        result.init({ score: 1, digitCount: 2 });
        result.create();

        result.update(0, 499);
        fake.taps.get('pointerdown')?.({ x: 0, y: 0 });
        fake.keys.get('keydown')?.(key('Enter'));
        expect(fake.start).not.toHaveBeenCalled();

        result.update(0, 1);
        fake.taps.get('pointerdown')?.({ x: 0, y: 0 });
        expect(fake.start).toHaveBeenCalledExactlyOnceWith('Game', { digitCount: 2 });
    });
});

describe('Title', () => {
    it('shows the best of the selected digit count when it is switched', async () => {
        data.set('primtris.best.2', saved(20));
        data.set('primtris.best.3', saved(30));
        const { Title } = await import('./Title');
        const fake = fakeScene();
        const title = Object.assign(new Title(), fake.scene);

        title.create();
        expect(fake.shown()).toContain('BEST 20');
        expect(fake.shown()).toContain('2 DIGITS');

        fake.keys.get('keydown')?.(key('ArrowRight'));
        expect(fake.shown()).toContain('BEST 30');
        expect(fake.shown()).toContain('3 DIGITS');

        fake.keys.get('keydown')?.(key('ArrowRight'));
        expect(fake.shown()).toContain('BEST --');

        fake.keys.get('keydown')?.(key('ArrowLeft'));
        expect(fake.shown()).toContain('BEST 30');
        expect(setItem).not.toHaveBeenCalled();
    });

    it('keeps auto-repeat switching the digit count and starts on Enter', async () => {
        const { Title } = await import('./Title');
        const fake = fakeScene();
        Object.assign(new Title(), fake.scene).create();
        expect(fake.shown()).toContain('2 DIGITS');

        fake.keys.get('keydown')?.(key('ArrowRight', { repeat: true }));
        expect(fake.shown()).toContain('3 DIGITS');

        fake.keys.get('keydown')?.(key('Enter'));
        expect(fake.start).toHaveBeenCalledExactlyOnceWith('Game', { digitCount: 3 });
    });

    it('shows no Japanese on Title or Result when an older version saved Japanese labels', async () => {
        const legacy = JSON.stringify({ score: 50, label: '3桁 50' });
        data.set('primtris.best.2', legacy);
        data.set('primtris.best.3', legacy);
        data.set('primtris.best', legacy);
        const japanese = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
        const { Title } = await import('./Title');
        const { Result } = await import('./Result');

        const titleFake = fakeScene();
        Object.assign(new Title(), titleFake.scene).create();
        expect(titleFake.shown().some((text) => japanese.test(text))).toBe(false);
        expect(titleFake.shown()).toContain('BEST 50');

        const resultFake = fakeScene();
        const result = Object.assign(new Result(), resultFake.scene);
        result.init({ score: 60, digitCount: 3 });
        result.create();
        expect(resultFake.shown().some((text) => japanese.test(text))).toBe(false);
        expect(resultFake.shown()).toContain('NEW BEST!\nBEST 60');
    });
});
