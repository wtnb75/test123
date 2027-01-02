// The Game's key wiring: Space and Enter go through shared/input's onKeyDown (docs/spec.md "操作仕様"),
// so one press acts once and the auto-pause still resumes on a fresh Space / Enter.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANDSCAPE } from '../logic/layout';
import { Game } from './Game';

vi.mock('phaser', () => ({ Scene: class {}, Math: Math }));

type Listener = (event: KeyboardEvent) => void;

const key = (name: string, code: string, keyCode: number, extra: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({
        key: name,
        code,
        keyCode,
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isComposing: false,
        ...extra,
    }) as unknown as KeyboardEvent;

interface BoundListener {
    fn: Listener;
    context?: unknown;
}

interface Driven {
    phase: 'playing' | 'ending';
    pause: { trigger(): void; frame(deltaMs: number): number; isPaused: boolean };
    input: {
        on(...args: unknown[]): void;
        off(...args: unknown[]): void;
        keyboard: { on(name: string, fn: Listener, context?: unknown): void; off(name: string, fn: Listener, context?: unknown): void };
    };
    events: { once(name: string, fn: () => void): void };
    strike: (x: number, y: number) => void;
    bindInput(): void;
}

afterEach(() => vi.restoreAllMocks());

function setup() {
    const game = new Game() as unknown as Driven;
    const listeners = new Map<string, BoundListener[]>();
    const shutdown: (() => void)[] = [];
    const strike = vi.fn();
    Object.assign(game, {
        phase: 'playing',
        strike,
        input: {
            on: vi.fn(),
            off: vi.fn(),
            keyboard: {
                on: (name: string, fn: Listener, context?: unknown) => {
                    listeners.set(name, [...(listeners.get(name) ?? []), { fn, context }]);
                },
                off: (name: string, fn: Listener) => {
                    listeners.set(name, (listeners.get(name) ?? []).filter((l) => l.fn !== fn));
                },
            },
        },
        events: {
            once: (_name: string, fn: () => void) => {
                shutdown.push(fn);
            },
        },
    });
    game.bindInput();
    const send = (event: KeyboardEvent): void => {
        for (const l of [...(listeners.get('keydown') ?? [])]) l.fn.call(l.context, event);
    };
    const shutDown = (): void => shutdown.forEach((fn) => fn());
    return { game, send, shutDown, strike };
}

describe('Game key wiring', () => {
    it('strikes only once when the same Space event is delivered twice', () => {
        const t = setup();
        const space = key(' ', 'Space', 32);

        t.send(space);
        t.send(space);

        expect(t.strike).toHaveBeenCalledTimes(1);
        expect(t.strike).toHaveBeenCalledWith(LANDSCAPE.viewW / 2, LANDSCAPE.viewH / 2);
    });

    it('ignores auto-repeat, Ctrl / Alt / Meta combinations and IME-confirming Space / Enter', () => {
        const t = setup();

        t.send(key(' ', 'Space', 32, { repeat: true }));
        t.send(key(' ', 'Space', 32, { ctrlKey: true }));
        t.send(key(' ', 'Space', 32, { altKey: true }));
        t.send(key(' ', 'Space', 32, { metaKey: true }));
        t.send(key('Enter', 'Enter', 13, { isComposing: true }));
        t.send(key('Process', 'Space', 32, { isComposing: true }));
        expect(t.strike).not.toHaveBeenCalled();

        t.send(key(' ', 'Space', 32));
        expect(t.strike).toHaveBeenCalledTimes(1);
    });

    it('resumes an auto-pause on a fresh Space without whacking, ignoring repeats and shortcuts', () => {
        const t = setup();
        t.game.pause.trigger();
        expect(t.game.pause.frame(16)).toBe(0);

        t.send(key(' ', 'Space', 32, { repeat: true }));
        t.send(key(' ', 'Space', 32, { ctrlKey: true }));
        expect(t.game.pause.frame(16)).toBe(0);
        expect(t.game.pause.isPaused).toBe(true);

        t.send(key(' ', 'Space', 32));
        expect(t.strike).not.toHaveBeenCalled();
        expect(t.game.pause.frame(16)).toBeGreaterThan(0);
        expect(t.game.pause.isPaused).toBe(false);
    });

    it('resumes an auto-pause on a fresh Enter', () => {
        const t = setup();
        t.game.pause.trigger();
        expect(t.game.pause.frame(16)).toBe(0);

        t.send(key('Enter', 'Enter', 13));
        expect(t.strike).not.toHaveBeenCalled();
        expect(t.game.pause.frame(16)).toBeGreaterThan(0);
        expect(t.game.pause.isPaused).toBe(false);
    });

    it('stops listening to keys on shutdown', () => {
        const t = setup();
        t.shutDown();

        t.send(key(' ', 'Space', 32));

        expect(t.strike).not.toHaveBeenCalled();
    });
});
