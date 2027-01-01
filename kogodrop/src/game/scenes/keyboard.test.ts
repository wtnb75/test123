// The keyboard wiring of Game and Title: keys go through shared/input's onKeyDown (docs/spec.md "操作仕様").
import { describe, expect, it, vi } from 'vitest';
import { POS_CATEGORY_VALUES } from '../logic/types';

vi.mock('phaser', () => ({
    Scene: class {},
    Geom: { Rectangle: class {} },
    Input: {},
}));

import { Game } from './Game';
import { Title } from './Title';

type Listener = (event: KeyboardEvent) => void;

const key = (name: string, extra: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({
        key: name,
        code: name === ' ' ? 'Space' : name,
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isComposing: false,
        ...extra,
    }) as KeyboardEvent;

function listen(scene: unknown) {
    const listeners: Listener[] = [];
    Object.assign(scene as object, {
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
    });
    const send = (event: KeyboardEvent) => {
        for (const fn of listeners) fn(event);
    };
    return send;
}

interface GameInternals {
    registerKeyboard(): void;
    paused: boolean;
    isEntering: boolean;
    isResolving: boolean;
    rotateGuard: { active: boolean };
    confirmDrop: ReturnType<typeof vi.fn>;
    moveTile: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
}

function setupGame(state: Partial<Pick<GameInternals, 'paused' | 'isEntering' | 'isResolving'>> = {}) {
    const game = new Game() as unknown as GameInternals;
    const send = listen(game);
    const confirmDrop = vi.fn();
    const moveTile = vi.fn();
    const resume = vi.fn();
    Object.assign(game, {
        rotateGuard: { active: false },
        paused: false,
        isEntering: false,
        isResolving: false,
        confirmDrop,
        moveTile,
        resume,
        ...state,
    });
    game.registerKeyboard();
    return { game, send, confirmDrop, moveTile, resume };
}

describe('Game keyboard (shared/input onKeyDown)', () => {
    it('moves left once when the same arrow event is delivered twice in one frame', () => {
        const { send, moveTile } = setupGame();
        const event = key('ArrowLeft');

        send(event);
        send(event);

        expect(moveTile).toHaveBeenCalledExactlyOnceWith(-1);
    });

    it('moves right once when the same arrow event is delivered twice in one frame', () => {
        const { send, moveTile } = setupGame();
        const event = key('ArrowRight');

        send(event);
        send(event);

        expect(moveTile).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('drops once when the same Space event is delivered twice in one frame', () => {
        const { send, confirmDrop } = setupGame();
        const event = key(' ');

        send(event);
        send(event);

        expect(confirmDrop).toHaveBeenCalledTimes(1);
    });

    it('drops once when the same Enter event is delivered twice in one frame', () => {
        const { send, confirmDrop } = setupGame();
        const event = key('Enter');

        send(event);
        send(event);

        expect(confirmDrop).toHaveBeenCalledTimes(1);
    });

    it('keeps auto-repeat for the arrow keys', () => {
        const { send, moveTile } = setupGame();

        send(key('ArrowRight', { repeat: true }));
        send(key('ArrowRight', { repeat: true }));

        expect(moveTile).toHaveBeenCalledTimes(2);
        expect(moveTile).toHaveBeenNthCalledWith(1, 1);
        expect(moveTile).toHaveBeenNthCalledWith(2, 1);
    });

    it('ignores auto-repeat of Space and Enter', () => {
        const { send, confirmDrop } = setupGame();

        send(key(' ', { repeat: true }));
        send(key('Enter', { repeat: true }));

        expect(confirmDrop).not.toHaveBeenCalled();
    });

    it('ignores Ctrl / Alt / Meta combinations and Enter / Space that confirm IME text', () => {
        const { send, moveTile, confirmDrop } = setupGame();

        send(key('ArrowRight', { ctrlKey: true }));
        send(key('ArrowLeft', { metaKey: true }));
        send(key('ArrowRight', { altKey: true }));
        send(key('Enter', { isComposing: true }));
        send(key(' ', { isComposing: true }));

        expect(moveTile).not.toHaveBeenCalled();
        expect(confirmDrop).not.toHaveBeenCalled();
    });

    it('ignores keys it does not handle', () => {
        const { send, moveTile, confirmDrop, resume } = setupGame();

        send(key('a'));
        send(key('ArrowUp'));

        expect(moveTile).not.toHaveBeenCalled();
        expect(confirmDrop).not.toHaveBeenCalled();
        expect(resume).not.toHaveBeenCalled();
    });

    it('does not move while the tile is entering or resolving', () => {
        const entering = setupGame({ isEntering: true });
        entering.send(key('ArrowLeft'));
        expect(entering.moveTile).not.toHaveBeenCalled();

        const resolving = setupGame({ isResolving: true });
        resolving.send(key('ArrowRight'));
        expect(resolving.moveTile).not.toHaveBeenCalled();
    });

    it('does not drop while the tile is entering or resolving', () => {
        const entering = setupGame({ isEntering: true });
        entering.send(key('Enter'));
        expect(entering.confirmDrop).not.toHaveBeenCalled();

        const resolving = setupGame({ isResolving: true });
        resolving.send(key(' '));
        expect(resolving.confirmDrop).not.toHaveBeenCalled();
    });

    it('ignores every key while the rotate notice is up', () => {
        const { game, send, moveTile, confirmDrop, resume } = setupGame();
        game.rotateGuard.active = true;

        send(key('ArrowLeft'));
        send(key('Enter'));
        send(key(' '));

        expect(moveTile).not.toHaveBeenCalled();
        expect(confirmDrop).not.toHaveBeenCalled();
        expect(resume).not.toHaveBeenCalled();
    });

    it('resumes from the pause on Space / Enter without dropping, and does not move', () => {
        const { send, moveTile, confirmDrop, resume } = setupGame({ paused: true });

        send(key('ArrowLeft'));
        expect(moveTile).not.toHaveBeenCalled();

        send(key(' '));
        send(key('Enter'));

        expect(resume).toHaveBeenCalledTimes(2);
        expect(confirmDrop).not.toHaveBeenCalled();
    });
});

interface TitleInternals {
    registerKeyboard(): void;
    rotateGuard: { active: boolean };
    scene: { start: ReturnType<typeof vi.fn> };
}

function setupTitle() {
    const start = vi.fn();
    const title = new Title() as unknown as TitleInternals;
    const send = listen(title);
    Object.assign(title, {
        scene: { start },
        rotateGuard: { active: false },
        selectedTileLang: 'kogo',
        selectedSlotLang: 'jp',
        selectedDifficulty: 'normal',
        selectedCount: 20,
        selectedCategories: [...POS_CATEGORY_VALUES],
        weakOn: true,
    });
    title.registerKeyboard();
    return { title, send, start };
}

describe('Title keyboard (shared/input onKeyDown)', () => {
    it('starts the game once when the same Enter event is delivered twice in one frame', () => {
        const { send, start } = setupTitle();
        const event = key('Enter');

        send(event);
        send(event);

        expect(start).toHaveBeenCalledTimes(1);
        expect(start).toHaveBeenCalledWith('Game', {
            langMode: { tile: 'kogo', slot: 'jp' },
            difficulty: 'normal',
            questionCount: 20,
            categories: [...POS_CATEGORY_VALUES],
            weakWords: true,
        });
    });

    it('ignores auto-repeat of Enter', () => {
        const { send, start } = setupTitle();

        send(key('Enter', { repeat: true }));

        expect(start).not.toHaveBeenCalled();
    });

    it('ignores Ctrl / Alt / Meta Enter and Enter that confirms IME text', () => {
        const { send, start } = setupTitle();

        send(key('Enter', { ctrlKey: true }));
        send(key('Enter', { altKey: true }));
        send(key('Enter', { metaKey: true }));
        send(key('Enter', { isComposing: true }));

        expect(start).not.toHaveBeenCalled();
    });

    it('does not start while the rotate notice is up', () => {
        const { title, send, start } = setupTitle();
        title.rotateGuard.active = true;

        send(key('Enter'));

        expect(start).not.toHaveBeenCalled();
    });
});
