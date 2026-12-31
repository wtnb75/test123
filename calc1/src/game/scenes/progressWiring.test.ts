// The resume-stage wiring in the Title and Game scenes, with Phaser replaced by recording stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUND_TIME_MS, type Operation } from '../logic';

vi.mock('phaser', () => ({
    Scene: class {},
    Input: { Keyboard: { KeyCodes: { T: 84 } } },
    Scenes: { Events: { PRE_UPDATE: 'preupdate' } },
}));
vi.mock('game-list-link', () => ({ showGameListLink: () => undefined }));

type Listener = (...args: unknown[]) => void;

interface Stub {
    [key: string]: unknown;
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A Phaser GameObject / display object: remember `text`, and capture pointerdown listeners of interactive ones. */
function createStub(
    init: { text?: string; x?: number; y?: number; width?: number; height?: number },
    onPointerDown?: (handler: Listener) => void,
): Stub {
    const target: Record<string, unknown> = {
        text: init.text ?? '',
        x: init.x ?? 0,
        y: init.y ?? 0,
        width: init.width ?? 100,
        height: init.height ?? 40,
    };
    const proxy: Stub = new Proxy(target, {
        get(obj, key) {
            if (typeof key === 'string' && key in obj) return obj[key];
            if (typeof key === 'symbol' || key === 'then') return undefined;
            if (key === 'setText') {
                return (value: unknown) => {
                    obj.text = String(value);
                    return proxy;
                };
            }
            return (...args: unknown[]) => {
                if (key === 'on' && args[0] === 'pointerdown' && typeof args[1] === 'function') {
                    onPointerDown?.(args[1] as Listener);
                }
                return proxy;
            };
        },
    }) as Stub;
    return proxy;
}

function createEmitter() {
    const listeners = new Map<string, Listener[]>();
    const on = (event: string, fn: Listener): void => {
        listeners.set(event, [...(listeners.get(event) ?? []), fn]);
    };
    const off = (event: string, fn: Listener): void => {
        const list = listeners.get(event);
        if (list === undefined) return;
        const index = list.indexOf(fn);
        if (index >= 0) list.splice(index, 1);
    };
    const once = (event: string, fn: Listener): void => {
        const wrapper: Listener = (...args) => {
            off(event, wrapper);
            fn(...args);
        };
        on(event, wrapper);
    };
    const emit = (event: string, ...args: unknown[]): void => {
        for (const fn of [...(listeners.get(event) ?? [])]) fn(...args);
    };
    return { on, once, off, emit };
}

interface Timer {
    callback: () => void;
    paused: boolean;
    remove: () => void;
}

interface Harness {
    start: ReturnType<typeof vi.fn>;
    texts: Stub[];
    interactive: Listener[];
    keys: Map<string, Listener>;
    events: ReturnType<typeof createEmitter>;
    timers: Timer[];
    key: (name: string, ...args: unknown[]) => void;
    pointerDown: () => void;
    tap: (index: number) => void;
    tickTimer: () => void;
}

/** Gives a Scene the parts of Phaser it uses and returns handles to drive it. */
function mount(scene: object): Harness {
    const texts: Stub[] = [];
    const interactive: Listener[] = [];
    const keys = new Map<string, Listener>();
    const inputHandlers = new Map<string, Listener>();
    const timers: Timer[] = [];
    const events = createEmitter();
    const gameEvents = createEmitter();
    const start = vi.fn();

    const add = {
        text: (x: number, y: number, text: string) => {
            const object = createStub({ text, x, y });
            texts.push(object);
            return object;
        },
        rectangle: (x: number, y: number, width: number, height: number) =>
            createStub({ x, y, width, height }, (handler) => interactive.push(handler)),
        zone: (x: number, y: number, width: number, height: number) =>
            createStub({ x, y, width, height }, (handler) => interactive.push(handler)),
        container: (x: number, y: number) => createStub({ x, y }),
        graphics: () => createStub({}),
    };
    const keyboard = {
        on: (event: string, fn: Listener) => {
            keys.set(event, fn);
        },
        off: (event: string) => {
            keys.delete(event);
        },
        addCapture: () => undefined,
        removeCapture: () => undefined,
    };
    const input = {
        on: (event: string, fn: Listener) => {
            inputHandlers.set(event, fn);
        },
        off: (event: string) => {
            inputHandlers.delete(event);
        },
        keyboard,
    };
    const cameras = {
        main: {
            setBackgroundColor: () => undefined,
            flash: () => undefined,
            shake: () => undefined,
            flashEffect: { reset: () => undefined },
            shakeEffect: { reset: () => undefined },
        },
    };
    const time = {
        addEvent: (config: { callback: () => void }) => {
            const timer: Timer = {
                callback: config.callback,
                paused: false,
                remove: () => {
                    const index = timers.indexOf(timer);
                    if (index >= 0) timers.splice(index, 1);
                },
            };
            timers.push(timer);
            return timer;
        },
    };

    Object.assign(scene, {
        add,
        cameras,
        events,
        game: { loop: { time: 0 }, events: gameEvents },
        input,
        scale: { width: 480, height: 960, displayScale: { x: 1, y: 1 } },
        scene: { start },
        time,
        tweens: { add: () => ({ pause: () => undefined, resume: () => undefined }) },
    });

    return {
        start,
        texts,
        interactive,
        keys,
        events,
        timers,
        key: (name, ...args) => keys.get(name)?.(...args),
        pointerDown: () => inputHandlers.get('pointerdown')?.(),
        tap: (index) => interactive[index]?.(),
        tickTimer: () => timers[timers.length - 1]?.callback(),
    };
}

interface GameInternals {
    level: number;
    mode: string;
    shortestPath: Array<{ operation: Operation | null }>;
    onSelect: (turnIndex: number, selected: Operation | null) => void;
}

const data = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => {
    data.set(key, value);
});

beforeEach(() => {
    vi.resetModules();
    data.clear();
    setItem.mockClear();
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem });
    vi.stubGlobal('window', { location: { search: '' }, innerWidth: 390, innerHeight: 844 });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

async function openTitle() {
    const { Title } = await import('./Title');
    const title = new Title();
    const harness = mount(title);
    title.create();
    return harness;
}

describe('Title resume wiring', () => {
    it('starts the saved level from its button and from Space / Enter, and Lv.1 from the secondary button', async () => {
        data.set('calc1.progress', JSON.stringify({ reached: 4 }));

        const shown = await openTitle();
        expect(shown.texts.map((text) => text.text)).toContain('▶ Lv.4');
        expect(shown.texts.map((text) => text.text)).toContain('Lv.1');
        expect(shown.texts.map((text) => text.text)).not.toContain('START');
        expect(shown.interactive).toHaveLength(2);

        const primary = await openTitle();
        primary.tap(0);
        expect(primary.start).toHaveBeenCalledExactlyOnceWith('Game', { level: 4 });

        const secondary = await openTitle();
        secondary.tap(1);
        expect(secondary.start).toHaveBeenCalledExactlyOnceWith('Game', { level: 1 });

        const space = await openTitle();
        space.key('keydown-SPACE');
        expect(space.start).toHaveBeenCalledExactlyOnceWith('Game', { level: 4 });

        const enter = await openTitle();
        enter.key('keydown-ENTER');
        expect(enter.start).toHaveBeenCalledExactlyOnceWith('Game', { level: 4 });
    });

    it('keeps the single START button (Lv.1) when there is no saved progress', async () => {
        const shown = await openTitle();
        expect(shown.texts.map((text) => text.text)).toContain('START');
        expect(shown.interactive).toHaveLength(1);

        const button = await openTitle();
        button.tap(0);
        expect(button.start).toHaveBeenCalledExactlyOnceWith('Game', { level: 1 });

        const key = await openTitle();
        key.key('keydown-SPACE');
        expect(key.start).toHaveBeenCalledExactlyOnceWith('Game', { level: 1 });
    });
});

describe('Game progress wiring', () => {
    async function openGame(level: number) {
        const { Game } = await import('./Game');
        const game = new Game();
        const harness = mount(game);
        game.create({ level });
        return { game, harness, internals: game as unknown as GameInternals };
    }

    it('saves the next level when a round is cleared', async () => {
        const { harness, internals } = await openGame(1);
        internals.shortestPath.forEach((entry, turn) => internals.onSelect(turn, entry.operation));

        expect(internals.mode).toBe('result');
        expect(JSON.parse(data.get('calc1.progress') ?? 'null')).toEqual({ reached: 2 });
        expect(harness.texts.map((text) => text.text)).toContain('CLEAR');
    });

    it('starting from Lv.1 and losing neither writes nor lowers the saved level, through continue and TITLE', async () => {
        const saved = JSON.stringify({ reached: 5 });
        data.set('calc1.progress', saved);

        const { harness, internals } = await openGame(1);

        // Time out the round: the loss result shows without touching the saved progress.
        harness.events.emit('preupdate', ROUND_TIME_MS + 1, ROUND_TIME_MS + 1);
        harness.tickTimer();
        expect(internals.mode).toBe('result');
        expect(data.get('calc1.progress')).toBe(saved);
        expect(setItem).not.toHaveBeenCalled();

        // CONTINUE after the loss restarts Lv.1 (the reached level), still without writing.
        harness.pointerDown();
        expect(internals.mode).toBe('playing');
        expect(internals.level).toBe(1);
        expect(data.get('calc1.progress')).toBe(saved);
        expect(setItem).not.toHaveBeenCalled();

        // Time out again, then T returns to Title, still without writing.
        harness.events.emit('preupdate', 2 * ROUND_TIME_MS + 2, ROUND_TIME_MS + 1);
        harness.tickTimer();
        expect(internals.mode).toBe('result');
        harness.key('keydown', { keyCode: 84, repeat: false });
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Title');
        expect(data.get('calc1.progress')).toBe(saved);
        expect(setItem).not.toHaveBeenCalled();
    });

    it('does not save anything when a round is lost with no prior record', async () => {
        const { harness, internals } = await openGame(1);

        harness.events.emit('preupdate', ROUND_TIME_MS + 1, ROUND_TIME_MS + 1);
        harness.tickTimer();
        expect(internals.mode).toBe('result');
        expect(data.size).toBe(0);
        expect(setItem).not.toHaveBeenCalled();
    });
});
