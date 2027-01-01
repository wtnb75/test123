// The progress saving wiring of the Game and DemoGame scenes and the resume buttons of Title
// (docs/spec.md "進行（到達した面）の保存").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
    Scene: class {
        constructor(_key?: string) {}
    },
    Core: { Events: { BLUR: 'blur' } },
    Scale: { Events: { RESIZE: 'resize' } },
    GameObjects: {},
}));
vi.mock('game-list-link', () => ({ showGameListLink: () => undefined }));

const data = new Map<string, string>();
const writes: { key: string; value: string }[] = [];
const setItem = vi.fn((key: string, value: string) => {
    data.set(key, value);
    writes.push({ key, value });
});

beforeEach(() => {
    vi.resetModules();
    data.clear();
    writes.length = 0;
    setItem.mockClear();
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

interface StageClearHook {
    onStageCleared(stage: number): void;
}

async function clearStage(sceneName: 'Game' | 'Demo', stage: number): Promise<void> {
    if (sceneName === 'Game') {
        const { Game } = await import('./Game');
        (new Game() as unknown as StageClearHook).onStageCleared(stage);
    } else {
        const { DemoGame } = await import('./DemoGame');
        (new DemoGame() as unknown as StageClearHook).onStageCleared(stage);
    }
}

describe('Game progress wiring', () => {
    it('saves the next stage when a stage is cleared', async () => {
        await clearStage('Game', 1);
        expect(JSON.parse(data.get('flipbreak.progress') ?? 'null')).toEqual({ reached: 2 });
        expect(writes).toEqual([{ key: 'flipbreak.progress', value: JSON.stringify({ reached: 2 }) }]);
    });

    it('saves stage n + 1 from a cleared stage 4', async () => {
        await clearStage('Game', 4);
        expect(JSON.parse(data.get('flipbreak.progress') ?? 'null')).toEqual({ reached: 5 });
    });

    it('keeps the all-clear at stage 10', async () => {
        await clearStage('Game', 10);
        expect(JSON.parse(data.get('flipbreak.progress') ?? 'null')).toEqual({ reached: 10 });
    });

    it('does not lower the saved stage when stage 1 is cleared again', async () => {
        const saved = JSON.stringify({ reached: 6 });
        data.set('flipbreak.progress', saved);
        await clearStage('Game', 1);
        expect(data.get('flipbreak.progress')).toBe(saved);
        expect(writes).toEqual([]);
    });

    it('never writes progress when storage is blocked, and keeps going', async () => {
        vi.stubGlobal('localStorage', {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        });
        await expect(clearStage('Game', 2)).resolves.toBeUndefined();
    });

    it('the Demo behind the Title never saves progress', async () => {
        await clearStage('Demo', 2);
        expect(data.has('flipbreak.progress')).toBe(false);
        expect(writes).toEqual([]);
    });
});

// --- Title wiring: the two resume buttons, the labels and the keys -------------------------------

type Handler = (...args: unknown[]) => void;

interface Stub {
    handlers: Map<string, Handler[]>;
    data: Map<string, unknown>;
    text?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    [key: string]: unknown;
}

function stub(init: Partial<Stub> = {}): Stub {
    const target: Partial<Stub> = { handlers: new Map(), data: new Map(), x: 0, y: 0, width: 0, height: 0, ...init };
    const proxy: Stub = new Proxy(target as Stub, {
        get(obj, key) {
            if (typeof key === 'symbol') return Reflect.get(obj, key);
            if (key in obj) return obj[key as keyof Stub];
            if (key === 'then') return undefined;
            const methods: Record<string, (...args: unknown[]) => unknown> = {
                setDepth: () => proxy,
                setOrigin: () => proxy,
                setStroke: () => proxy,
                setStrokeStyle: () => proxy,
                setFillStyle: () => proxy,
                setAlpha: () => proxy,
                setScale: () => proxy,
                setPosition: () => proxy,
                setVisible: () => proxy,
                setSize: () => proxy,
                setInteractive: () => proxy,
                disableInteractive: () => proxy,
                destroy: () => undefined,
                add: () => proxy,
                remove: () => proxy,
                setText: (text) => {
                    target.text = String(text);
                    return proxy;
                },
                setData: (k, v) => {
                    target.data!.set(String(k), v);
                    return proxy;
                },
                getData: (k) => target.data!.get(String(k)),
                on: (event, fn) => {
                    const list = target.handlers!.get(String(event)) ?? [];
                    list.push(fn as Handler);
                    target.handlers!.set(String(event), list);
                    return proxy;
                },
                off: () => proxy,
            };
            return (...args: unknown[]) => (key in methods ? methods[key](...args) : proxy);
        },
    });
    return proxy;
}

interface TitleHarness {
    texts: Stub[];
    rectangles: Stub[];
    keys: Map<string, Handler[]>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    launch: ReturnType<typeof vi.fn>;
    update: () => void;
}

async function openTitle(harnessUpdate = true): Promise<TitleHarness> {
    const { Title } = await import('./Title');
    const title = new Title();
    const texts: Stub[] = [];
    const rectangles: Stub[] = [];
    const keys = new Map<string, Handler[]>();
    const start = vi.fn();
    const stop = vi.fn();
    const launch = vi.fn();
    const keyboard = {
        on: (event: string, fn: Handler) => {
            const list = keys.get(event) ?? [];
            list.push(fn);
            keys.set(event, list);
        },
        off: vi.fn(),
        addCapture: vi.fn(),
        removeCapture: vi.fn(),
    };
    const add = {
        rectangle: (x: number, y: number, width: number, height: number, fill: number) => {
            const object = stub({ x, y, width, height, fill });
            rectangles.push(object);
            return object;
        },
        text: (x: number, y: number, text: string) => {
            const object = stub({ x, y, text });
            texts.push(object);
            return object;
        },
        graphics: () => stub(),
        container: () => stub(),
    };
    Object.assign(title, {
        add,
        input: { on: vi.fn(), off: vi.fn(), keyboard },
        events: { once: vi.fn(), on: vi.fn(), off: vi.fn() },
        cameras: { main: { fadeIn: vi.fn() } },
        tweens: { add: vi.fn() },
        scale: {
            on: vi.fn(),
            off: vi.fn(),
            parentSize: { width: 390, height: 844 },
        },
        scene: { start, stop, launch, bringToTop: vi.fn(), get: vi.fn(() => ({ roundEnded: false })) },
    });
    const scene = title as unknown as { create(): void; update(time: number, delta: number): void };
    scene.create();
    if (harnessUpdate) scene.update(0, 16);
    return {
        texts,
        rectangles,
        keys,
        start,
        stop,
        launch,
        update: () => scene.update(0, 16),
    };
}

function pressKey(harness: TitleHarness, key: 'ENTER' | 'SPACE'): void {
    for (const fn of harness.keys.get(`keydown-${key}`) ?? []) fn({ repeat: false });
}

function buttonAt(harness: TitleHarness, x: number, y: number): Stub {
    const box = harness.rectangles.find((r) => r.x === x && r.y === y && (r.handlers.get('pointerdown')?.length ?? 0) > 0);
    if (!box) throw new Error(`no button at (${x}, ${y})`);
    return box;
}

function clickButton(harness: TitleHarness, x: number, y: number): void {
    const box = buttonAt(harness, x, y);
    const pointer = { id: 7 };
    for (const fn of box.handlers.get('pointerdown') ?? []) fn(pointer);
    for (const fn of box.handlers.get('pointerup') ?? []) fn({ ...pointer, wasCanceled: false });
    if (harness.start.mock.calls.length === 0) harness.update();
}

function labelOf(box: Stub): string {
    const getData = box.getData as (key: string) => Stub | undefined;
    return getData('label')?.text ?? '';
}
const labels = (harness: TitleHarness): string[] => harness.texts.map((t) => t.text ?? '');

describe('Title resume wiring', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { location: { search: '' } });
    });

    it('shows the resume and STAGE 1 buttons, with Space and Enter starting the saved stage', async () => {
        data.set('flipbreak.progress', JSON.stringify({ reached: 4 }));
        const harness = await openTitle();
        expect(labels(harness)).toContain('▶ STAGE 4');
        expect(labels(harness)).toContain('STAGE 1');
        expect(labels(harness)).not.toContain('START');
        // The Title reads flipbreak.progress only; it never writes it.
        expect(writes).toEqual([]);

        // 2 buttons of 164 x 96 at x = 92 and 268, centred at y = 470.
        const primary = buttonAt(harness, 92, 470);
        const secondary = buttonAt(harness, 268, 470);
        expect([primary.width, primary.height]).toEqual([164, 96]);
        expect([secondary.width, secondary.height]).toEqual([164, 96]);
        expect(labelOf(primary)).toBe('▶ STAGE 4');
        expect(labelOf(secondary)).toBe('STAGE 1');

        pressKey(harness, 'SPACE');
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });
        expect(harness.stop).toHaveBeenCalledWith('Demo');

        const byEnter = await openTitle();
        pressKey(byEnter, 'ENTER');
        expect(byEnter.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });

        const byPrimaryTap = await openTitle();
        clickButton(byPrimaryTap, 92, 470);
        expect(byPrimaryTap.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });

        const bySecondaryTap = await openTitle();
        clickButton(bySecondaryTap, 268, 470);
        expect(bySecondaryTap.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });
    });

    it('clamps a saved stage above STAGE_COUNT to stage 10', async () => {
        data.set('flipbreak.progress', JSON.stringify({ reached: 999 }));
        const harness = await openTitle();
        expect(labels(harness)).toContain('▶ STAGE 10');
        expect(labels(harness)).not.toContain('▶ STAGE 999');
        pressKey(harness, 'SPACE');
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 10 });
    });

    it('keeps the single START button when there is no record or the saved stage is 1', async () => {
        const ns = await openTitle();
        expect(labels(ns)).toContain('START');
        expect(labels(ns).some((l) => l.startsWith('▶ STAGE'))).toBe(false);
        expect(labels(ns)).not.toContain('STAGE 1');
        const startBox = buttonAt(ns, 180, 470);
        expect([startBox.width, startBox.height]).toEqual([200, 56]);
        pressKey(ns, 'SPACE');
        expect(ns.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });

        data.set('flipbreak.progress', JSON.stringify({ reached: 1 }));
        const one = await openTitle();
        expect(labels(one)).toContain('START');
        expect(labels(one).some((l) => l.startsWith('▶ STAGE'))).toBe(false);
        clickButton(one, 180, 470);
        expect(one.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });
    });

    it('keeps START when the saved progress is broken or storage throws', async () => {
        data.set('flipbreak.progress', '{not json');
        const broken = await openTitle();
        expect(labels(broken)).toContain('START');
        pressKey(broken, 'SPACE');
        expect(broken.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });

        vi.stubGlobal('localStorage', {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        });
        const blocked = await openTitle();
        expect(labels(blocked)).toContain('START');
        pressKey(blocked, 'ENTER');
        expect(blocked.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });
    });

    it('publishes the start choices in __qa for browser checks', async () => {
        data.set('flipbreak.progress', JSON.stringify({ reached: 4 }));
        const harness = await openTitle();
        harness.update();
        const qa = (globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa;
        expect(qa?.scene).toBe('Title');
        expect(qa?.startStage).toBe(4);
        expect(qa?.secondaryStage).toBe(1);
    });

    it('lets the dev ?stage= query override the chosen stage without writing progress', async () => {
        vi.stubGlobal('window', { location: { search: '?stage=3' } });
        data.set('flipbreak.progress', JSON.stringify({ reached: 4 }));
        const harness = await openTitle();
        pressKey(harness, 'SPACE');
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 3 });
        expect(writes).toEqual([]);
    });

    it('keeps the two resume buttons at least 44 CSS px at every target screen size', async () => {
        data.set('flipbreak.progress', JSON.stringify({ reached: 4 }));
        const harness = await openTitle();
        const primary = buttonAt(harness, 92, 470);
        const secondary = buttonAt(harness, 268, 470);
        // No overlap: primary right edge 174 < secondary left edge 186.
        expect(primary.x + primary.width / 2).toBeLessThan(secondary.x - secondary.width / 2);
        for (const [w, h] of [[375, 550], [667, 310], [390, 844]] as const) {
            const scale = Math.min(w / 360, h / 640);
            for (const box of [primary, secondary]) {
                expect(box.width * scale).toBeGreaterThanOrEqual(44);
                expect(box.height * scale).toBeGreaterThanOrEqual(44);
            }
        }
    });
});
