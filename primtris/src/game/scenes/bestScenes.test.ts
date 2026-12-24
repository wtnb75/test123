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

const fakeScene = () => {
    const texts: { text: string }[] = [];
    const keys = new Map<string, (event?: { code: string }) => void>();
    const scene = {
        cameras: { main: { width: 540, height: 960, setBackgroundColor: () => undefined } },
        add: {
            text: (_x: number, _y: number, text: string) => {
                const object = fakeObject(text);
                texts.push(object);
                return object;
            },
            rectangle: () => fakeObject()
        },
        input: {
            once: () => undefined,
            keyboard: { on: (name: string, handler: (event?: { code: string }) => void) => keys.set(name, handler), off: () => undefined }
        },
        events: { once: () => undefined },
        time: { delayedCall: () => undefined },
        scene: { start: () => undefined }
    };
    return { scene, texts, keys, shown: () => texts.map((object) => object.text) };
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
        data.set('primtris.3.best', saved(10));
        data.set('primtris.2.best', saved(7));
        const { Result } = await import('./Result');
        const fake = fakeScene();
        const result = Object.assign(new Result(), fake.scene);
        result.init({ score: 42, digitCount: 3 });

        result.create();

        expect(setItem.mock.calls.map(([key]) => key)).toEqual(['primtris.3.best', 'primtris.best']);
        expect(data.get('primtris.2.best')).toBe(saved(7));
        expect(fake.shown()).toContain('新記録！\nベスト 42');

        fake.keys.get('keydown')?.({ code: 'Enter' });
        expect(setItem).toHaveBeenCalledTimes(2);
    });
});

describe('Title', () => {
    it('shows the best of the selected digit count when it is switched', async () => {
        data.set('primtris.2.best', saved(20));
        data.set('primtris.3.best', saved(30));
        const { Title } = await import('./Title');
        const fake = fakeScene();
        const title = Object.assign(new Title(), fake.scene);

        title.create();
        expect(fake.shown()).toContain('ベスト 20');

        fake.keys.get('keydown-RIGHT')?.();
        expect(fake.shown()).toContain('ベスト 30');

        fake.keys.get('keydown-RIGHT')?.();
        expect(fake.shown()).toContain('ベスト --');

        fake.keys.get('keydown-LEFT')?.();
        expect(fake.shown()).toContain('ベスト 30');
        expect(setItem).not.toHaveBeenCalled();
    });
});
