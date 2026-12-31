// The resume-stage wiring in the Title and Game scenes, with Phaser replaced by recording stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RawInput } from '../logic/input';

vi.mock('phaser', () => ({
    Scene: class {},
    GameObjects: {},
    Core: { Events: { BLUR: 'blur', HIDDEN: 'hidden' } },
}));
vi.mock('game-list-link', () => ({ showGameListLink: () => undefined }));

const frame = vi.hoisted(() => ({ current: null as RawInput | null }));
vi.mock('./SceneInput', () => ({
    SceneInput: class {
        read(): RawInput {
            const raw = frame.current ?? {
                keys: new Set(), pointers: [], pressedKeys: new Set(), pointerPressed: false,
                pressPoints: [], quickTaps: [], cancelled: new Set(),
            };
            frame.current = null;
            return raw;
        }
    },
}));

interface Stub {
    text: string;
    x: number;
    y: number;
    width: number;
    fontSize: number;
    [key: string]: unknown;
}

/** A chainable Phaser-like display object: the text and its measured width (0.6 em per character). */
function chain(init: { text?: string; x?: number; y?: number }): Stub {
    const o: Stub = { text: init.text ?? '', x: init.x ?? 0, y: init.y ?? 0, width: 0, fontSize: 28 };
    const updateWidth = (): void => {
        o.width = o.text.length * 0.6 * o.fontSize;
    };
    const methods: Record<string, (...args: unknown[]) => Stub> = {
        setAlpha: () => proxy,
        setDepth: () => proxy,
        setOrigin: () => proxy,
        setStrokeStyle: () => proxy,
        fillStyle: () => proxy,
        fillRoundedRect: () => proxy,
        setText: (value) => {
            o.text = String(value);
            updateWidth();
            return proxy;
        },
        setFontSize: (size) => {
            o.fontSize = Number(size);
            updateWidth();
            return proxy;
        },
    };
    const proxy: Stub = new Proxy(o, {
        get(target, key) {
            if (typeof key !== 'symbol' && key in target) return target[key as string];
            if (typeof key === 'symbol' || key === 'then') return undefined;
            return (...args: unknown[]) => (key in methods ? methods[key as string](...args) : proxy);
        },
    });
    return proxy;
}

function mountTitle(scene: object) {
    const texts: Stub[] = [];
    const start = vi.fn();
    const stop = vi.fn();
    const launch = vi.fn();
    const bringToTop = vi.fn();
    const add = {
        rectangle: () => chain({}),
        text: (_x: number, _y: number, text: string, style?: { fontSize?: string }) => {
            const object = chain({ text, x: _x, y: _y });
            object.fontSize = Number.parseInt(style?.fontSize ?? '28', 10);
            object.width = text.length * 0.6 * object.fontSize;
            texts.push(object);
            return object;
        },
        graphics: () => chain({}),
    };
    Object.assign(scene, {
        add,
        events: { once: vi.fn() },
        scene: { start, stop, launch, bringToTop, get: () => ({ roundEnded: false }) },
    });
    return { texts, start, stop, launch, bringToTop };
}

const data = new Map<string, string>();
/** Values written to the progress keys (the best record and difficulty stores write their own keys). */
const progressWrites: string[] = [];
const isProgressKey = (key: string): boolean =>
    key === 'minoclimb.progress' || key === 'minoclimb.progress.slow';
const setItem = vi.fn((key: string, value: string) => {
    data.set(key, value);
    if (isProgressKey(key)) progressWrites.push(value);
});

beforeEach(() => {
    vi.resetModules();
    data.clear();
    progressWrites.length = 0;
    setItem.mockClear();
    frame.current = null;
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem });
    vi.stubGlobal('window', { location: { search: '' } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function press(keys: string[] = [], points: [number, number][] = []): void {
    frame.current = {
        keys: new Set(),
        pointers: [],
        pressedKeys: new Set(keys),
        pointerPressed: points.length > 0,
        pressPoints: points.map(([x, y]) => ({ x, y })),
        quickTaps: [],
        cancelled: new Set(),
    };
}

async function openTitle() {
    const { Title } = await import('./Title');
    const title = new Title();
    const harness = mountTitle(title);
    const scene = title as unknown as { create(): void; update(time: number, deltaMs: number): void };
    scene.create();
    return { scene, harness };
}

describe('Title resume wiring', () => {
    beforeEach(() => {
        data.set('minoclimb.progress', JSON.stringify({ reached: 4 }));
    });

    it('shows the resume button and STAGE 1 when the saved stage is 2 or more, without START', async () => {
        const { harness } = await openTitle();
        const labels = harness.texts.map((text) => text.text);
        expect(labels).toContain('▶ STAGE 4');
        expect(labels).toContain('STAGE 1');
        expect(labels).not.toContain('START');
        expect(labels).toContain('MINOCLIMB');
        // The label does not shrink for one digit, and fits inside the button width (164 - 8).
        const resume = harness.texts.find((text) => text.text === '▶ STAGE 4');
        expect(resume?.fontSize).toBe(26);
        expect(resume?.width ?? 999).toBeLessThanOrEqual(164 - 8);
        // The Title reads minoclimb.progress only; it never writes it.
        expect(progressWrites).toEqual([]);
        expect(setItem).not.toHaveBeenCalled();
    });

    it('shrinks a 3-digit resume label to fit inside the button', async () => {
        data.set('minoclimb.progress', JSON.stringify({ reached: 999 }));
        const { harness } = await openTitle();
        const resume = harness.texts.find((text) => text.text === '▶ STAGE 999');
        expect(resume?.fontSize).toBeLessThan(26);
        expect(resume?.width ?? 999).toBeLessThanOrEqual(164 - 8);
    });

    it('starts the saved stage from Space and Enter, and STAGE 1 from the STAGE 1 button', async () => {
        const bySpace = await openTitle();
        press(['Space']);
        bySpace.scene.update(0, 16);
        expect(bySpace.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });
        expect(bySpace.harness.stop).toHaveBeenCalledOnce();

        const byEnter = await openTitle();
        press(['Enter']);
        byEnter.scene.update(0, 16);
        expect(byEnter.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });

        const bySecondary = await openTitle();
        press([], [[268, 660]]);
        bySecondary.scene.update(0, 16);
        expect(bySecondary.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });

        const byPrimary = await openTitle();
        press([], [[92, 660]]);
        byPrimary.scene.update(0, 16);
        expect(byPrimary.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });

        const byAnywhere = await openTitle();
        press([], [[180, 100]]);
        byAnywhere.scene.update(0, 16);
        expect(byAnywhere.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 4 });
    });

    it('ignores other keys and keeps the Title when there is no start press', async () => {
        const { scene, harness } = await openTitle();
        press(['ArrowLeft', 'KeyT']);
        scene.update(0, 16);
        expect(harness.start).not.toHaveBeenCalled();
    });

    it('publishes the start choices in __qa for browser checks', async () => {
        const { scene } = await openTitle();
        press();
        scene.update(0, 16);
        const qa = (globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa;
        expect(qa?.startStage).toBe(4);
        expect(qa?.secondaryStage).toBe(1);
    });
});

describe('Title with no saved stage or a saved stage of 1', () => {
    it('keeps the single START button (stage 1) when there is no record', async () => {
        const { scene, harness } = await openTitle();
        const labels = harness.texts.map((text) => text.text);
        expect(labels).toContain('START');
        expect(labels.some((label) => label.startsWith('▶ STAGE'))).toBe(false);
        expect(labels).not.toContain('STAGE 1');

        press(['Space']);
        scene.update(0, 16);
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });

        const byTap = await openTitle();
        press([], [[268, 660]]);
        byTap.scene.update(0, 16);
        expect(byTap.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });
    });

    it('keeps the single START button when the saved stage is 1', async () => {
        data.set('minoclimb.progress', JSON.stringify({ reached: 1 }));
        const { harness } = await openTitle();
        const labels = harness.texts.map((text) => text.text);
        expect(labels).toContain('START');
        expect(labels.some((label) => label.startsWith('▶ STAGE'))).toBe(false);
    });

    it('keeps the single START button when the saved value is broken or storage throws', async () => {
        data.set('minoclimb.progress', '{not json');
        const broken = await openTitle();
        expect(broken.harness.texts.map((text) => text.text)).toContain('START');

        vi.stubGlobal('localStorage', {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        });
        const blocked = await openTitle();
        expect(blocked.harness.texts.map((text) => text.text)).toContain('START');
        press(['Space']);
        blocked.scene.update(0, 16);
        expect(blocked.harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });
    });
});

describe('Title difficulty wiring (docs/spec.md "難易度")', () => {
    beforeEach(() => {
        data.set('minoclimb.best', JSON.stringify({ score: 1000, label: 'STAGE 1  ↑ 0', date: '2026-12-28' }));
        data.set('minoclimb.best.slow', JSON.stringify({ score: 3000, label: 'STAGE 3  ↑ 0', date: '2026-12-28' }));
    });

    it('shows the record of the saved difficulty and publishes it in __qa', async () => {
        const normal = await openTitle();
        expect(normal.harness.texts.map((text) => text.text)).toContain('BEST  STAGE 1  ↑ 0');
        expect(normal.harness.texts.map((text) => text.text)).not.toContain('BEST  STAGE 3  ↑ 0');
        press();
        normal.scene.update(0, 16);
        const qa = (globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa;
        expect(qa?.difficulty).toBe('normal');
        expect(qa?.startStage).toBe(1);

        data.set('minoclimb.difficulty', JSON.stringify({ level: 'slow' }));
        const slow = await openTitle();
        expect(slow.harness.texts.map((text) => text.text)).toContain('BEST  STAGE 3  ↑ 0');
        expect(slow.harness.texts.map((text) => text.text)).not.toContain('BEST  STAGE 1  ↑ 0');
    });

    it('picks a difficulty by tapping its icon, saves it and does not start the game', async () => {
        const { scene, harness } = await openTitle();
        press([], [[126, 552]]); // the turtle (slow) on the left
        scene.update(0, 16);
        expect(harness.start).not.toHaveBeenCalled();
        expect(JSON.parse(data.get('minoclimb.difficulty') ?? 'null')).toEqual({ level: 'slow' });
        expect(harness.texts.map((text) => text.text)).toContain('BEST  STAGE 3  ↑ 0');
        const qa = (globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa;
        expect(qa?.difficulty).toBe('slow');

        press([], [[234, 552]]); // the rabbit (normal) on the right
        scene.update(0, 16);
        expect(harness.start).not.toHaveBeenCalled();
        expect(JSON.parse(data.get('minoclimb.difficulty') ?? 'null')).toEqual({ level: 'normal' });
        expect(harness.texts.map((text) => text.text)).toContain('BEST  STAGE 1  ↑ 0');

        press(['Space']);
        scene.update(0, 16);
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 1 });
    });

    it('does not save or start when the icon of the already chosen difficulty is tapped', async () => {
        const { scene, harness } = await openTitle();
        press([], [[234, 552]]);
        scene.update(0, 16);
        expect(harness.start).not.toHaveBeenCalled();
        expect(setItem).not.toHaveBeenCalled();
        expect(data.has('minoclimb.difficulty')).toBe(false);
    });

    it('shows and switches the resumed stage of the chosen difficulty', async () => {
        data.set('minoclimb.progress', JSON.stringify({ reached: 4 }));
        data.set('minoclimb.progress.slow', JSON.stringify({ reached: 2 }));
        const { scene, harness } = await openTitle();
        expect(harness.texts.map((text) => text.text)).toContain('▶ STAGE 4');
        press();
        scene.update(0, 16);
        expect((globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa?.startStage).toBe(4);

        press([], [[126, 552]]); // pick the turtle (slow)
        scene.update(0, 16);
        expect(harness.start).not.toHaveBeenCalled();
        expect(progressWrites).toEqual([]);
        expect(harness.texts.map((text) => text.text)).toContain('▶ STAGE 2');
        const qa = (globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa;
        expect(qa?.difficulty).toBe('slow');
        expect(qa?.startStage).toBe(2);
        expect(qa?.secondaryStage).toBe(1);

        press(['Space']);
        scene.update(0, 16);
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { stage: 2 });
    });

    it('shows START on slow when only normal has progress, and switches back to normal progress', async () => {
        data.set('minoclimb.progress', JSON.stringify({ reached: 4 }));
        data.set('minoclimb.difficulty', JSON.stringify({ level: 'slow' }));
        const { scene, harness } = await openTitle();
        expect(harness.texts.map((text) => text.text)).toContain('START');
        expect(harness.texts.map((text) => text.text)).not.toContain('▶ STAGE 4');
        press();
        scene.update(0, 16);
        expect((globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa?.startStage).toBe(1);

        press([], [[234, 552]]); // pick the rabbit (normal)
        scene.update(0, 16);
        expect(harness.texts.map((text) => text.text)).toContain('▶ STAGE 4');
        expect((globalThis as unknown as { window: { __qa?: Record<string, unknown> } }).window.__qa?.startStage).toBe(4);
    });
});

interface RoundLike {
    status: 'playing' | 'cleared' | 'lost';
    loseReason: 'crushed' | 'toppedOut' | null;
    maxHeight: number;
}

/** Ends a round of a fresh Game or Demo scene with only what `onRoundEnd` reads. */
async function endRound(
    sceneName: 'Game' | 'Demo', status: 'cleared' | 'lost', stage: number, difficulty: 'slow' | 'normal' = 'normal',
): Promise<void> {
    const { Game } = await import('./Game');
    const { Demo } = await import('./Demo');
    const scene = sceneName === 'Game' ? new Game() : new Demo();
    const round: RoundLike = { status, loseReason: status === 'lost' ? 'crushed' : null, maxHeight: 15 };
    Object.assign(scene, {
        stage,
        difficulty,
        round,
        scene: { launch: vi.fn() },
        cameras: { main: { shake: vi.fn() } },
    });
    (scene as unknown as { onRoundEnd(): void }).onRoundEnd();
}

describe('Game progress wiring', () => {
    it('saves the next stage when a round is cleared', async () => {
        await endRound('Game', 'cleared', 1);
        expect(JSON.parse(data.get('minoclimb.progress') ?? 'null')).toEqual({ reached: 2 });
    });

    it('saves stage n + 1 from a cleared stage 4', async () => {
        await endRound('Game', 'cleared', 4);
        expect(JSON.parse(data.get('minoclimb.progress') ?? 'null')).toEqual({ reached: 5 });
    });

    it('does not lower the saved stage when stage 1 is cleared again', async () => {
        const saved = JSON.stringify({ reached: 5 });
        data.set('minoclimb.progress', saved);
        await endRound('Game', 'cleared', 1);
        expect(data.get('minoclimb.progress')).toBe(saved);
        expect(progressWrites).toEqual([]);
    });

    it('saves a slow clear into minoclimb.progress.slow only, leaving normal progress alone', async () => {
        const normal = JSON.stringify({ reached: 6 });
        data.set('minoclimb.progress', normal);
        data.set('minoclimb.progress.slow', JSON.stringify({ reached: 3 }));
        await endRound('Game', 'cleared', 3, 'slow');
        expect(JSON.parse(data.get('minoclimb.progress.slow') ?? 'null')).toEqual({ reached: 4 });
        expect(data.get('minoclimb.progress')).toBe(normal);
        expect(progressWrites).toEqual([JSON.stringify({ reached: 4 })]);
    });

    it('does not lower slow progress when normal reaches a higher stage', async () => {
        const slow = JSON.stringify({ reached: 5 });
        data.set('minoclimb.progress.slow', slow);
        await endRound('Game', 'cleared', 1, 'slow');
        expect(data.get('minoclimb.progress.slow')).toBe(slow);
        expect(data.has('minoclimb.progress')).toBe(false);
        expect(progressWrites).toEqual([]);
    });

    it('does not write or lower progress on a game over from stage 1', async () => {
        const saved = JSON.stringify({ reached: 5 });
        data.set('minoclimb.progress', saved);
        await endRound('Game', 'lost', 1);
        expect(data.get('minoclimb.progress')).toBe(saved);
        expect(progressWrites).toEqual([]);
    });

    it('writes nothing when a round is lost with no prior progress', async () => {
        await endRound('Game', 'lost', 3);
        expect(data.has('minoclimb.progress')).toBe(false);
        expect(progressWrites).toEqual([]);
    });

    it('lets the Demo behind the Title clear without saving', async () => {
        await endRound('Demo', 'cleared', 2);
        await endRound('Demo', 'lost', 1);
        expect(data.has('minoclimb.progress')).toBe(false);
        expect(data.has('minoclimb.progress.slow')).toBe(false);
        expect(progressWrites).toEqual([]);
    });
});
