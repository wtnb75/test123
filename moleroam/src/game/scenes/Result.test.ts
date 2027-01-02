// The Result screen's key wiring: keys go through shared/input's onKeyDown, and the screen is left only once
// (docs/spec.md "操作仕様").
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newRun } from '../logic/stage';
import { Result } from './Result';

vi.mock('phaser', () => ({ Scene: class {} }));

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

interface Driven {
    shownMs: number;
    leaving: boolean;
    bindKeys(): void;
    input: { keyboard: { on(name: string, fn: Listener): void; off(name: string, fn: Listener): void } };
    events: { once(name: string, fn: () => void): void };
    scene: { start(key: string, data?: unknown): void };
}

afterEach(() => vi.restoreAllMocks());

function setup() {
    const res = new Result() as unknown as Driven;
    const listeners = new Map<string, Listener[]>();
    const shutdown: (() => void)[] = [];
    const start = vi.fn();
    Object.assign(res, {
        shownMs: 0,
        leaving: false,
        scene: { start },
        input: {
            keyboard: {
                on: (name: string, fn: Listener) => {
                    listeners.set(name, [...(listeners.get(name) ?? []), fn]);
                },
                off: (name: string, fn: Listener) => {
                    listeners.set(name, (listeners.get(name) ?? []).filter((f) => f !== fn));
                },
            },
        },
        events: {
            once: (_name: string, fn: () => void) => {
                shutdown.push(fn);
            },
        },
    });
    res.bindKeys();
    const send = (event: KeyboardEvent): void => {
        for (const fn of [...(listeners.get('keydown') ?? [])]) fn(event);
    };
    const shutDown = (): void => shutdown.forEach((fn) => fn());
    return { res, send, start, shutDown };
}

describe('Result key wiring', () => {
    it('ignores keys during the 500 ms after the screen appears', () => {
        const t = setup();
        t.res.shownMs = 499;

        t.send(key('Enter', 'Enter', 13));
        t.send(key(' ', 'Space', 32));
        t.send(key('Escape', 'Escape', 27));
        expect(t.start).not.toHaveBeenCalled();

        t.res.shownMs = 500;
        t.send(key('Enter', 'Enter', 13));
        expect(t.start).toHaveBeenCalledWith('Game', newRun());
    });

    it('starts the retry once when the same Enter event is delivered twice', () => {
        const t = setup();
        t.res.shownMs = 500;
        const enter = key('Enter', 'Enter', 13);

        t.send(enter);
        t.send(enter);

        expect(t.start).toHaveBeenCalledTimes(1);
        expect(t.start).toHaveBeenCalledWith('Game', newRun());
    });

    it('starts the retry once on repeated fresh presses and Space after a press', () => {
        const t = setup();
        t.res.shownMs = 500;

        t.send(key('Enter', 'Enter', 13));
        t.send(key('Enter', 'Enter', 13));
        t.send(key(' ', 'Space', 32));

        expect(t.start).toHaveBeenCalledTimes(1);
    });

    it('goes to Title once on Escape, even when the event is delivered twice or pressed again', () => {
        const t = setup();
        t.res.shownMs = 500;
        const escape = key('Escape', 'Escape', 27);

        t.send(escape);
        t.send(escape);
        t.send(key('Escape', 'Escape', 27));

        expect(t.start).toHaveBeenCalledTimes(1);
        expect(t.start).toHaveBeenCalledWith('Title');
    });

    it('ignores auto-repeat and Ctrl combinations, and starts the retry on Space', () => {
        const t = setup();
        t.res.shownMs = 500;

        t.send(key('Enter', 'Enter', 13, { repeat: true }));
        t.send(key('Enter', 'Enter', 13, { ctrlKey: true }));
        expect(t.start).not.toHaveBeenCalled();

        t.send(key(' ', 'Space', 32));
        expect(t.start).toHaveBeenCalledWith('Game', newRun());
    });

    it('stops listening to keys on shutdown', () => {
        const t = setup();
        t.res.shownMs = 500;
        t.shutDown();

        t.send(key('Enter', 'Enter', 13));

        expect(t.start).not.toHaveBeenCalled();
    });
});
