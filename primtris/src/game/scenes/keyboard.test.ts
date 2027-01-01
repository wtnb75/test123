// The keyboard wiring of Game: keys go through shared/input's onKeyDown and the pause (docs/spec.md "操作仕様").
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
    Scene: class {},
    Input: {},
    Scenes: { Events: { PRE_UPDATE: 'preupdate' } },
    GameObjects: {},
}));

import { Game } from './Game';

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
    pause: { trigger(): void; frame(deltaMs: number): number; isPaused: boolean };
    currentValueText: { on: (name: string, fn: () => void) => void };
    input: {
        on: (name: string, fn: () => void) => void;
        keyboard: { on: (name: string, fn: Listener) => void; off: () => void };
    };
    events: { once: () => void };
    keyboardStep: number;
    activeBoxes: string[];
    currentX: number;
    isGameOver: boolean;
    isEntering: boolean;
    isResolving: boolean;
    guideMoved: boolean;
    buildInputHandlers(width: number): void;
}

function setup() {
    const listeners: Listener[] = [];
    const game = new Game() as unknown as Driven;
    Object.assign(game, {
        currentValueText: { on: vi.fn() },
        input: {
            on: vi.fn(),
            keyboard: {
                on: (name: string, fn: Listener) => {
                    if (name === 'keydown') listeners.push(fn);
                },
                off: vi.fn(),
            },
        },
        events: { once: vi.fn() },
        keyboardStep: 100,
        activeBoxes: ['2', '3', '4', '5'],
        currentX: 350,
        isGameOver: false,
        isEntering: false,
        isResolving: false,
        guideMoved: false,
    });
    game.buildInputHandlers(400);
    const send = (event: KeyboardEvent) => {
        for (const fn of listeners) fn(event);
    };
    return { game, send };
}

describe('primtris keyboard', () => {
    it('moves left one column when the same ArrowLeft event is delivered twice in one frame', () => {
        const { game, send } = setup();
        const event = key('ArrowLeft', 'ArrowLeft', 37);

        send(event);
        send(event);

        expect(game.currentX).toBe(250);
    });

    it('moves right one column when the same ArrowRight event is delivered twice in one frame', () => {
        const { game, send } = setup();
        game.currentX = 50;
        const event = key('ArrowRight', 'ArrowRight', 39);

        send(event);
        send(event);

        expect(game.currentX).toBe(150);
    });

    it('keeps auto-repeat moving the number (allowRepeat)', () => {
        const { game, send } = setup();

        send(key('ArrowLeft', 'ArrowLeft', 37, { repeat: true }));

        expect(game.currentX).toBe(250);
    });

    it('lets Space resume from pause without moving or dropping, and ignores auto-repeat', () => {
        const { game, send } = setup();
        game.currentX = 250;
        game.pause.trigger();
        expect(game.pause.frame(16)).toBe(0);

        send(key(' ', 'Space', 32));
        expect(game.currentX).toBe(250);
        expect(game.pause.frame(16)).toBeGreaterThan(0);
        expect(game.pause.isPaused).toBe(false);

        game.pause.trigger();
        game.pause.frame(16);
        send(key(' ', 'Space', 32, { repeat: true }));
        expect(game.pause.frame(16)).toBe(0);
        expect(game.pause.isPaused).toBe(true);
    });

    it('lets Enter resume from pause and ignores Ctrl combinations', () => {
        const { game, send } = setup();
        game.pause.trigger();
        game.pause.frame(16);

        send(key('Enter', 'Enter', 13, { ctrlKey: true }));
        expect(game.pause.frame(16)).toBe(0);
        expect(game.pause.isPaused).toBe(true);

        send(key('Enter', 'Enter', 13));
        expect(game.pause.frame(16)).toBeGreaterThan(0);
        expect(game.pause.isPaused).toBe(false);
    });
});
