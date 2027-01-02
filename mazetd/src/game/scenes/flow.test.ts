// The Title -> Game -> Result flow, driven through the real Scenes with Phaser replaced by a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_H, CANVAS_W, CELL, COINS_START, START_INPUT_DELAY } from '../logic/config';
import { RESULT_INPUT_MS } from 'input';
import { getCell, getTowerLevel, setCell } from '../logic/board';
import { MAPS, createMapGame, DEFAULT_MAP_ID } from '../logic/maps';
import { MAP_CARDS, RESULT_BUTTONS, TITLE_START } from '../logic/menu';
import { BOARD_RECT, BUTTONS, TOWER_BUTTONS, type Rect } from '../logic/layout';
import type { GameState } from '../logic/world';
import StartGame from '../main';
import { Game, type ResultData } from './Game';
import { Result } from './Result';
import { Title } from './Title';

vi.mock('phaser', () => ({
    Scene: class {},
    AUTO: 0,
    Scale: { FIT: 1, CENTER_BOTH: 1, Events: { RESIZE: 'resize' } },
    Game: class {
        constructor(readonly config: unknown) {}
    }
}));
vi.mock('game-list-link', () => ({ showGameListLink: vi.fn() }));

/** Any method of a display object: does nothing and returns another stand-in, so chains work. */
function stub(texts?: string[]): never {
    const target = () => undefined;
    const proxy: unknown = new Proxy(target, {
        get: (_t, prop) => {
            if (prop === 'then') return undefined;
            if (prop === 'width') return 100;
            if (prop === 'text' && texts) {
                return (_x: number, _y: number, text: string) => {
                    texts.push(text);
                    return proxy;
                };
            }
            return () => proxy;
        }
    });
    return proxy as never;
}

interface Harness {
    start: ReturnType<typeof vi.fn>;
    tap: (rect: Rect) => void;
    advance: (ms: number) => void;
    /** Changes the viewport size and fires the Scale RESIZE event, as the browser does. */
    resize: (width: number, height: number) => void;
    /** Fires a game event such as 'hidden' or 'blur'. */
    emit: (event: string) => void;
}

/** Gives a Scene the parts of Phaser it uses and returns handles to drive it. */
function mount(scene: object, texts?: string[]): Harness {
    type Listener = (p: { x: number; y: number }) => void;
    const listeners = new Map<Listener, Listener>();
    const timers: { ms: number; fn: () => void }[] = [];
    const resizeListeners: { fn: () => void; context?: unknown }[] = [];
    const start = vi.fn();
    const gameListeners = new Map<string, () => void>();
    const scale = {
        gameSize: { width: CANVAS_W, height: CANVAS_H },
        parentSize: { width: 390, height: 844 },
        on: (_e: string, fn: () => void, context?: unknown) => resizeListeners.push({ fn, context }),
        off: (_e: string, fn: () => void) => {
            const i = resizeListeners.findIndex((l) => l.fn === fn);
            if (i >= 0) resizeListeners.splice(i, 1);
        }
    };
    Object.assign(scene, {
        add: stub(texts),
        make: stub(),
        cameras: { main: stub() },
        events: { once: () => undefined },
        scale,
        input: {
            on: (_e: string, fn: Listener, context?: unknown) => listeners.set(fn, fn.bind(context)),
            off: (_e: string, fn: Listener) => listeners.delete(fn)
        },
        time: { paused: false, delayedCall: (ms: number, fn: () => void) => timers.push({ ms, fn }) },
        scene: { start },
        game: {
            events: {
                on: (event: string, fn: () => void) => gameListeners.set(event, fn),
                off: (event: string) => gameListeners.delete(event)
            }
        }
    });
    return {
        start,
        emit: (event) => gameListeners.get(event)?.(),
        tap: (r) => [...listeners.values()].forEach((fn) => fn({ x: r.x + r.w / 2, y: r.y + r.h / 2 })),
        advance: (ms) => {
            // Result counts its own time in update().
            if (scene instanceof Result) scene.update(0, ms);
            for (const t of timers.splice(0)) {
                if (t.ms <= ms) t.fn();
                else timers.push({ ms: t.ms - ms, fn: t.fn });
            }
        },
        resize: (width, height) => {
            scale.parentSize.width = width;
            scale.parentSize.height = height;
            for (const l of [...resizeListeners]) l.fn.call(l.context);
        }
    };
}

const guardActive = (): boolean | undefined => (window as unknown as { __qa?: { guard?: boolean } }).__qa?.guard;

function startGame(data: { mapId?: string }) {
    const game = new Game();
    const harness = mount(game);
    game.create(data as never);
    return { ...harness, game, state: (game as unknown as { state: GameState }).state };
}

function openTitle(data: { mapId?: string } = {}) {
    const title = new Title();
    const harness = mount(title);
    title.create(data as never);
    return harness;
}

const result: ResultData = { cleared: false, kills: 3, bossKills: 0, lives: 0, wave: 2, mapId: MAPS[2].id };

function openResult(data: ResultData = result) {
    const scene = new Result();
    const harness = mount(scene);
    scene.create(data);
    return harness;
}

beforeEach(() => {
    vi.stubGlobal('window', { location: { search: '' } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('boot', () => {
    it('starts on Title', () => {
        const booted = StartGame('game-container') as unknown as { config: { scene: unknown[] } };
        expect(booted.config.scene[0]).toBe(Title);
    });
});

describe('Title to Game', () => {
    it.each(MAPS.map((m, i) => [m.id, i] as const))('START begins the Game of the selected map %s', (id, i) => {
        const title = openTitle();
        title.tap(MAP_CARDS[i]);
        title.tap(TITLE_START);
        expect(title.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: id });

        const { state } = startGame({ mapId: id });
        const expected = createMapGame(id);
        expect(state.board.start).toEqual(expected.board.start);
        expect(state.board.goal).toEqual(expected.board.goal);
        expect(state.board.terrain).toEqual(expected.board.terrain);
    });

    it('starts the default map when nothing was chosen', () => {
        const title = openTitle();
        title.tap(TITLE_START);
        expect(title.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: DEFAULT_MAP_ID });
    });

    it('does not start on a card tap or a tap on empty space', () => {
        const title = openTitle();
        title.tap(MAP_CARDS[1]);
        title.tap({ x: 0, y: 0, w: 2, h: 2 });
        expect(title.start).not.toHaveBeenCalled();
    });

    it('starts only once for a burst of START taps', () => {
        const title = openTitle();
        title.tap(TITLE_START);
        title.tap(TITLE_START);
        expect(title.start).toHaveBeenCalledTimes(1);
    });

    it('selects a tower on the board, upgrades it with the upgrade button, and closes the tower panel', () => {
        const { tap, advance, state } = startGame({});
        advance(START_INPUT_DELAY * 1000);
        setCell(state.board, 5, 5, 'turret');
        state.coins = 100;
        const cell = { x: BOARD_RECT.x + 5 * CELL, y: BOARD_RECT.y + 5 * CELL, w: CELL, h: CELL };
        tap(cell);
        expect(state.selected).toEqual({ col: 5, row: 5 });
        tap(TOWER_BUTTONS.upgrade);
        expect(state.coins).toBe(100 - 20);
        expect(getTowerLevel(state.board, 5, 5)).toBe(2);
        expect(state.selected).toEqual({ col: 5, row: 5 });
        tap(TOWER_BUTTONS.close);
        expect(state.selected).toBeNull();
        expect(getCell(state.board, 5, 5)).toBe('turret');
    });

    it('redraws and clears the tower panel when an ignored cell tap deselects the tower', () => {
        const { tap, advance, game, state } = startGame({});
        advance(START_INPUT_DELAY * 1000);
        setCell(state.board, 5, 5, 'turret');
        setCell(state.board, 6, 5, 'wall');
        const cellAt = (col: number) => ({ x: BOARD_RECT.x + col * CELL, y: BOARD_RECT.y + 5 * CELL, w: CELL, h: CELL });
        tap(cellAt(5));
        expect(state.selected).toEqual({ col: 5, row: 5 });
        const redraw = vi.spyOn(game as unknown as { redrawStatic: () => void }, 'redrawStatic');
        tap(cellAt(6));
        expect(state.selected).toBeNull();
        expect(redraw).toHaveBeenCalledTimes(1);
        redraw.mockRestore();
    });

    it('carries the map of the Game into the Result data', () => {
        const game = new Game();
        const harness = mount(game);
        let done: () => void = () => undefined;
        Object.assign(game, {
            cameras: {
                main: {
                    setBackgroundColor: () => undefined,
                    fadeOut: () => done(),
                    once: (_e: string, fn: () => void) => (done = fn)
                }
            }
        });
        game.create({ mapId: MAPS[1].id });
        (game as unknown as { beginEnding: (cleared: boolean) => void }).beginEnding(false);
        expect(harness.start).toHaveBeenCalledWith('Result', expect.objectContaining({ mapId: MAPS[1].id }));
    });
});

describe('Game start tap guard', () => {
    const delay = START_INPUT_DELAY * 1000;
    const cellAt = (col: number, row: number) => ({ x: BOARD_RECT.x + col * CELL, y: BOARD_RECT.y + row * CELL, w: CELL, h: CELL });

    it('ignores board, tool and start taps for less than START_INPUT_DELAY, then accepts them as before', () => {
        const { tap, advance, state } = startGame({});
        advance(delay - 1);
        tap(cellAt(0, 1));
        expect(getCell(state.board, 0, 1)).toBe('empty');
        expect(state.coins).toBe(COINS_START);
        tap(BUTTONS.turret);
        expect(state.tool).toBe('wall');
        tap(BUTTONS.start);
        expect(state.phase).toBe('build');

        advance(1);
        tap(BUTTONS.turret);
        expect(state.tool).toBe('turret');
        tap(cellAt(0, 1));
        expect(getCell(state.board, 0, 1)).toBe('turret');
        tap(BUTTONS.start);
        expect(state.phase).toBe('wave');
    });

    it('ignores the speed button until START_INPUT_DELAY has passed', () => {
        const { tap, advance, state } = startGame({});
        // A wave is the only phase where the speed button reacts, so put the game in it to observe the guard.
        state.phase = 'wave';
        advance(delay - 1);
        tap(BUTTONS.speed);
        expect(state.speed).toBe(1);
        advance(1);
        tap(BUTTONS.speed);
        expect(state.speed).toBe(2);
    });

    it('restarts the delay when the Game scene is started again (such as Result retry)', () => {
        const game = new Game();
        const harness = mount(game);
        const stateOf = () => (game as unknown as { state: GameState }).state;
        game.create({});
        harness.advance(delay);
        harness.tap(cellAt(0, 1));
        expect(getCell(stateOf().board, 0, 1)).toBe('wall');

        game.create({ mapId: MAPS[0].id });
        harness.tap(cellAt(0, 2));
        expect(getCell(stateOf().board, 0, 2)).toBe('empty');
        expect(stateOf().coins).toBe(COINS_START);
        harness.advance(delay - 1);
        harness.tap(cellAt(0, 2));
        expect(getCell(stateOf().board, 0, 2)).toBe('empty');
        harness.advance(1);
        harness.tap(cellAt(0, 2));
        expect(getCell(stateOf().board, 0, 2)).toBe('wall');
    });
});

describe('Result', () => {
    const delay = RESULT_INPUT_MS;

    it('retries the same map', () => {
        const scene = openResult();
        scene.advance(delay);
        scene.tap(RESULT_BUTTONS.retry);
        expect(scene.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: MAPS[2].id });
    });

    it('goes back to Title, where the map is still selected', () => {
        const scene = openResult();
        scene.advance(delay);
        scene.tap(RESULT_BUTTONS.title);
        expect(scene.start).toHaveBeenCalledExactlyOnceWith('Title', { mapId: MAPS[2].id });

        const title = openTitle({ mapId: MAPS[2].id });
        title.tap(TITLE_START);
        expect(title.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: MAPS[2].id });
    });

    it.each(['retry', 'title'] as const)('ignores the %s button until RESULT_INPUT_MS has passed', (button) => {
        const scene = openResult();
        scene.tap(RESULT_BUTTONS[button]);
        scene.advance(delay - 1);
        scene.tap(RESULT_BUTTONS[button]);
        expect(scene.start).not.toHaveBeenCalled();
        scene.advance(1);
        scene.tap(RESULT_BUTTONS[button]);
        expect(scene.start).toHaveBeenCalledTimes(1);
    });

    it('does nothing for a tap outside the buttons and reacts only once', () => {
        const scene = openResult();
        scene.advance(delay);
        scene.tap({ x: 0, y: 0, w: 2, h: 2 });
        expect(scene.start).not.toHaveBeenCalled();
        scene.tap(RESULT_BUTTONS.retry);
        scene.tap(RESULT_BUTTONS.title);
        expect(scene.start).toHaveBeenCalledTimes(1);
    });

    it('shows BEST and NEW BEST! and keeps working when storage throws', () => {
        const denied = () => {
            throw new Error('denied');
        };
        vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
        const texts: string[] = [];
        const scene = new Result();
        const harness = mount(scene, texts);
        expect(() => scene.create({ ...result, mapId: MAPS[1].id, kills: 1000 })).not.toThrow();
        expect(texts).toContain('BEST 10000');
        expect(texts).toContain('NEW BEST!');
        harness.advance(delay);
        harness.tap(RESULT_BUTTONS.retry);
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: MAPS[1].id });
    });

    it('shows BEST without NEW BEST! when the score does not beat the map record', () => {
        const first: string[] = [];
        const firstScene = new Result();
        mount(firstScene, first);
        firstScene.create({ ...result, mapId: MAPS[0].id, kills: 2000 });
        expect(first).toContain('NEW BEST!');

        const texts: string[] = [];
        const scene = new Result();
        mount(scene, texts);
        scene.create({ ...result, mapId: MAPS[0].id, kills: 1 });
        expect(texts).toContain('BEST 20000');
        expect(texts).not.toContain('NEW BEST!');
    });
});

describe('Rotate notice', () => {
    it('shows in Title on a small landscape viewport and ignores taps until the viewport is portrait again', () => {
        const title = new Title();
        const harness = mount(title);
        harness.resize(667, 310);
        title.create({});
        expect(guardActive()).toBe(true);
        harness.tap(MAP_CARDS[1]);
        harness.tap(TITLE_START);
        expect(harness.start).not.toHaveBeenCalled();

        harness.resize(375, 550);
        expect(guardActive()).toBe(false);
        harness.tap(MAP_CARDS[1]);
        harness.tap(TITLE_START);
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: MAPS[1].id });
    });

    it('holds the Game clock, wave and taps under the notice and continues from where it stopped', () => {
        const game = new Game();
        const harness = mount(game);
        harness.resize(667, 310);
        game.create({});
        const internals = game as unknown as { time: { paused: boolean }; state: GameState };
        harness.advance(START_INPUT_DELAY * 1000);
        expect(internals.time.paused).toBe(true);
        harness.tap(BUTTONS.start);
        expect(internals.state.phase).toBe('build');

        // Back in portrait the notice goes away: the start button works and the wave begins.
        harness.resize(375, 550);
        expect(internals.time.paused).toBe(false);
        harness.tap(BUTTONS.start);
        expect(internals.state.phase).toBe('wave');
        game.update(0, 100);
        expect(internals.state.enemies).toHaveLength(1);

        // The notice appearing again stops the wave where it is and swallows the speed button.
        harness.resize(667, 310);
        const before = internals.state.enemies.map((e) => e.traveled);
        game.update(0, 5000);
        expect(internals.state.enemies.map((e) => e.traveled)).toEqual(before);
        harness.tap(BUTTONS.speed);
        expect(internals.state.speed).toBe(1);

        // Portrait again: the wave continues from the stopped position.
        harness.resize(375, 550);
        game.update(0, 100);
        expect(internals.state.enemies[0].traveled).toBeGreaterThan(before[0]);
        harness.tap(BUTTONS.speed);
        expect(internals.state.speed).toBe(2);
    });

    it('ignores Result buttons under the notice and accepts them in portrait', () => {
        const scene = new Result();
        const harness = mount(scene);
        harness.resize(667, 310);
        scene.create(result);
        expect(guardActive()).toBe(true);
        harness.advance(RESULT_INPUT_MS);
        harness.tap(RESULT_BUTTONS.retry);
        harness.tap(RESULT_BUTTONS.title);
        expect(harness.start).not.toHaveBeenCalled();

        harness.resize(375, 550);
        expect(guardActive()).toBe(false);
        harness.tap(RESULT_BUTTONS.retry);
        expect(harness.start).toHaveBeenCalledExactlyOnceWith('Game', { mapId: result.mapId });
    });
});

describe('wordless screens and legacy records', () => {
    const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

    it('shows no Japanese on Title, Game or Result, even with a saved Japanese best record', () => {
        const legacy = JSON.stringify({ score: 999999, label: '草原 999999', date: '2026-01-01' });
        const store = new Map<string, string>([
            ['mazetd.best.meadow', legacy],
            ['mazetd.best', legacy]
        ]);
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, value: string) => store.set(key, value)
        });

        const titleTexts: string[] = [];
        const title = new Title();
        mount(title, titleTexts);
        title.create({});
        expect(titleTexts.filter((t) => JAPANESE.test(t))).toEqual([]);
        expect(titleTexts).toContain('Maze TD');
        expect(titleTexts).toContain('START');

        const gameTexts: string[] = [];
        const game = new Game();
        mount(game, gameTexts);
        game.create({ mapId: MAPS[0].id });
        expect(gameTexts.filter((t) => JAPANESE.test(t))).toEqual([]);
        expect(gameTexts).toContain('PAUSED');

        const resultTexts: string[] = [];
        const scene = new Result();
        mount(scene, resultTexts);
        scene.create({ ...result, mapId: MAPS[0].id, kills: 0 });
        expect(resultTexts.filter((t) => JAPANESE.test(t))).toEqual([]);
        expect(resultTexts).toContain('BEST 999999');
        expect(resultTexts).toContain('RETRY');
        expect(resultTexts).toContain('TITLE');
    });
});

describe('auto-pause', () => {
    function startedWave() {
        const scene = startGame({});
        scene.advance(START_INPUT_DELAY * 1000);
        scene.tap(BUTTONS.start);
        const frame = () => scene.game.update(0, 16);
        for (let i = 0; i < 30; i++) frame();
        const enemies = () => JSON.stringify(scene.state.enemies);
        return { ...scene, frame, enemies };
    }

    it.each(['hidden', 'blur'])('freezes the wave on %s until a tap', (event) => {
        const { emit, frame, enemies, tap, state } = startedWave();
        emit(event);
        const frozen = enemies();
        for (let i = 0; i < 100; i++) frame();
        expect(enemies()).toBe(frozen);
        const coins = state.coins;
        // The resume tap is over a free cell: it must not build there.
        tap({ x: BOARD_RECT.x, y: BOARD_RECT.y + 5 * CELL, w: CELL, h: CELL });
        expect(state.coins).toBe(coins);
        expect(getCell(state.board, 0, 5)).not.toBe('wall');
        frame();
        expect(enemies()).not.toBe(frozen);
    });

    it('does not pause while building, so the first tap builds as usual', () => {
        const { emit, advance, tap, game, state } = startGame({});
        advance(START_INPUT_DELAY * 1000);
        emit('blur');
        game.update(0, 16);
        const coins = state.coins;
        tap({ x: BOARD_RECT.x, y: BOARD_RECT.y + 5 * CELL, w: CELL, h: CELL });
        expect(state.coins).toBeLessThan(coins);
    });

    it('shows the veil only while paused', () => {
        const { emit, frame, tap, game } = startedWave();
        const setVisible = vi.fn();
        (game as unknown as { pauseLayer: unknown }).pauseLayer = { setVisible };
        emit('blur');
        frame();
        expect(setVisible).toHaveBeenLastCalledWith(true);
        tap(BUTTONS.start);
        frame();
        expect(setVisible).toHaveBeenLastCalledWith(false);
    });
});
