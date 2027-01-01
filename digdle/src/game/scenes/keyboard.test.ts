// The keyboard wiring of Game: keys go through shared/input's onKeyDown (docs/spec.md "操作仕様").
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ Scene: class {} }));

import { Game } from './Game';

type Listener = (event: KeyboardEvent) => void;

const time = (key: string, extra: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({
        key,
        code: key === 'Backspace' ? 'Backspace' : key === 'Enter' ? 'Enter' : `Digit${key}`,
        keyCode: key === 'Enter' ? 13 : key === 'Backspace' ? 8 : key.charCodeAt(0),
        timeStamp: 2000,
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isComposing: false,
        ...extra,
    }) as KeyboardEvent;

interface Driven {
    input: { keyboard: { on: (name: string, fn: Listener) => void; off: () => void } };
    events: { once: () => void };
    startedAt: number;
    daily: { dateKey: string; digits: number } | null;
    phase: 'playing' | 'won' | 'lost';
    handleToken: ReturnType<typeof vi.fn>;
    beginNextRoundFromTrigger: ReturnType<typeof vi.fn>;
    registerKeyboard(): void;
}

function setup() {
    const listeners: Listener[] = [];
    const game = new Game() as unknown as Driven;
    Object.assign(game, {
        input: {
            keyboard: {
                on: (name: string, fn: Listener) => {
                    if (name === 'keydown') listeners.push(fn);
                },
                off: () => undefined,
            },
        },
        events: { once: () => undefined },
        startedAt: 1000,
        daily: null,
        phase: 'playing',
        handleToken: vi.fn(),
        beginNextRoundFromTrigger: vi.fn(),
    });
    game.registerKeyboard();
    const send = (event: KeyboardEvent) => {
        for (const fn of listeners) fn(event);
    };
    return { game, send };
}

describe('diggle keyboard', () => {
    it('types a digit once when the same event is delivered twice in one frame', () => {
        const { game, send } = setup();
        const event = time('5');

        send(event);
        send(event);

        expect(game.handleToken).toHaveBeenCalledExactlyOnceWith('5');
    });

    it('deletes once on Backspace when the same event is delivered twice in one frame', () => {
        const { game, send } = setup();
        const event = time('Backspace');

        send(event);
        send(event);

        expect(game.handleToken).toHaveBeenCalledExactlyOnceWith('backspace');
    });

    it('keeps auto-repeat as normal input during play (two repeat events type twice)', () => {
        const { game, send } = setup();

        send(time('7', { repeat: true }));
        send(time('7', { repeat: true }));

        expect(game.handleToken).toHaveBeenNthCalledWith(1, '7');
        expect(game.handleToken).toHaveBeenNthCalledWith(2, '7');
    });

    it('ignores a key pressed before the Scene started', () => {
        const { game, send } = setup();

        send(time('5', { timeStamp: 999 }));

        expect(game.handleToken).not.toHaveBeenCalled();
    });

    it('drops auto-repeat on a daily result but lets a fresh key return to the Title', () => {
        const { game, send } = setup();
        game.daily = { dateKey: '2027-01-01', digits: 3 };
        game.phase = 'won';

        send(time('5', { repeat: true }));
        expect(game.beginNextRoundFromTrigger).not.toHaveBeenCalled();

        send(time('5'));
        expect(game.beginNextRoundFromTrigger).toHaveBeenCalledTimes(1);
    });

    it('ignores Ctrl combinations and Enter that confirms IME text', () => {
        const { game, send } = setup();

        send(time('5', { ctrlKey: true }));
        send(time('Enter', { isComposing: true }));

        expect(game.handleToken).not.toHaveBeenCalled();
    });
});
