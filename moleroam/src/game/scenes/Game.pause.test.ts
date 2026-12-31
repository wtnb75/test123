// Game's own auto-pause wiring (docs/spec/pause.md): the real input handlers and frame step on a
// Game instance with Phaser replaced by recording stubs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PauseState } from 'pause';
import type { Pt } from '../logic/board';
import { LANDSCAPE, type Layout } from '../logic/layout';
import type { PointerTracker } from '../logic/pointers';
import { Game } from './Game';

vi.mock('phaser', () => ({ Scene: class {}, Math: Math }));

const SPACE = 32;
const ENTER = 13;
const FRAME_MS = 16;
const LEFT = 37;

const arrows = () => {
    const key = (keyCode: number) => ({ isDown: false, keyCode });
    return { left: key(37), right: key(39), up: key(38), down: key(40) };
};

interface FakePointer {
    id: number;
    x: number;
    y: number;
    wasTouch: boolean;
    button: number;
}

interface FakeKeyEvent {
    keyCode: number;
    repeat: boolean;
}

interface TestTweens {
    paused: boolean;
    startTime: number;
    prevTime: number;
    pauseAll(): unknown;
    resumeAll(): unknown;
    add(opts: unknown): unknown;
}

interface TestGame {
    phase: 'playing' | 'ending';
    pause: PauseState;
    pointers: PointerTracker;
    layout: Layout;
    mouse: Pt | null;
    input: {
        keyboard: { resetKeys(): void };
        manager: { pointers: { isDown: boolean }[] };
    };
    cameras: { main: { shakeEffect: { reset(): void } } };
    tweens: TestTweens;
    onPointerDown(p: FakePointer): void;
    onPointerMove(p: FakePointer): void;
    onPointerUp(p: FakePointer): void;
    onEnter(event: FakeKeyEvent): void;
    onSpace(event: FakeKeyEvent): void;
    frameTimeMs(deltaMs: number): number | null;
    strike(x: number, y: number): void;
    scrollBy(delta: Pt): void;
    scrollStep(delta: number): void;
    noteKey(event: FakeKeyEvent): void;
}

afterEach(() => vi.restoreAllMocks());

function setup() {
    const game = new Game() as unknown as TestGame;
    const pointerStates: { isDown: boolean }[] = [];
    const resetKeys = vi.fn();
    const resetShake = vi.fn();
    const pauseAll = vi.fn();
    const resumeAll = vi.fn();
    const strike = vi.fn();
    const scrollBy = vi.fn();
    const tweens: TestTweens = {
        paused: false,
        startTime: 1000,
        prevTime: 2000,
        pauseAll() {
            pauseAll();
            tweens.paused = true;
            return tweens;
        },
        resumeAll() {
            resumeAll();
            tweens.paused = false;
            return tweens;
        },
        add: vi.fn(),
    };
    Object.assign(game, {
        phase: 'playing',
        input: { keyboard: { resetKeys }, manager: { pointers: pointerStates } },
        cameras: { main: { shakeEffect: { reset: resetShake } } },
        tweens,
        add: { ellipse: vi.fn(() => ({ setDepth: () => ({}) })) },
        pauseLayer: null,
        endingText: null,
        strike,
        scrollBy,
    });

    const pointer = (id: number, x: number, y: number, touch = true, button = 0): FakePointer => {
        pointerStates[id] = { isDown: true };
        return { id, x, y, wasTouch: touch, button };
    };
    const down = (p: FakePointer): void => game.onPointerDown(p);
    const move = (p: FakePointer, x: number, y: number): void => {
        p.x = x;
        p.y = y;
        game.onPointerMove(p);
    };
    const up = (p: FakePointer, x = p.x, y = p.y): void => {
        p.x = x;
        p.y = y;
        if (pointerStates[p.id]) pointerStates[p.id].isDown = false;
        game.onPointerUp(p);
    };
    const key = (keyCode: number, repeat = false): FakeKeyEvent => ({ keyCode, repeat });
    const space = (repeat = false): void => game.onSpace(key(SPACE, repeat));
    const enter = (repeat = false): void => game.onEnter(key(ENTER, repeat));
    const startPause = (): void => {
        game.pause.trigger();
        expect(game.frameTimeMs(FRAME_MS)).toBeNull();
    };
    const resumeFrame = (): number | null => game.frameTimeMs(FRAME_MS);

    return {
        game, pointer, down, move, up, space, enter, startPause, resumeFrame,
        tweens, strike, scrollBy, resetKeys, resetShake, pauseAll, resumeAll,
    };
}

describe('Game auto-pause: pointer input', () => {
    it('takes the resume tap so it neither drags nor whacks, and lets a fresh tap whack after', () => {
        const t = setup();
        t.startPause();
        const resumeTap = t.pointer(1, 200, 200);
        t.down(resumeTap);
        expect(t.resumeFrame()).toBeCloseTo(FRAME_MS, 9);
        t.move(resumeTap, 320, 200); // moved 120 px: no scroll
        expect(t.scrollBy).not.toHaveBeenCalled();
        t.up(resumeTap, 320, 200); // lifting the resume tap does not whack
        expect(t.strike).not.toHaveBeenCalled();

        const tap = t.pointer(2, 210, 220);
        t.down(tap);
        t.up(tap, 210, 220);
        expect(t.strike).toHaveBeenCalledWith(210, 220);
    });

    it('drops a drag in flight when the pause begins and ignores its finger and one touched while paused', () => {
        const t = setup();
        const drag = t.pointer(1, 100, 100);
        t.down(drag);
        t.move(drag, 160, 100);
        expect(t.scrollBy).toHaveBeenCalledTimes(1);
        expect(t.scrollBy).toHaveBeenLastCalledWith({ x: -60, y: 0 });

        t.startPause();
        expect(t.resetKeys).toHaveBeenCalled();
        expect(t.resetShake).toHaveBeenCalled();
        expect(t.pauseAll).toHaveBeenCalled();
        expect(t.tweens.paused).toBe(true);

        // While paused the old finger moves and lifts: nothing reaches the game.
        t.move(drag, 300, 100);
        t.up(drag, 300, 100);
        expect(t.scrollBy).toHaveBeenCalledTimes(1);
        expect(t.strike).not.toHaveBeenCalled();

        // A finger touched while paused resumes, and its move and release do not scroll or whack.
        const tap = t.pointer(2, 50, 50);
        t.down(tap);
        expect(t.resumeFrame()).toBeCloseTo(FRAME_MS, 9);
        t.move(tap, 220, 50);
        t.up(tap, 220, 50);
        expect(t.scrollBy).toHaveBeenCalledTimes(1);
        expect(t.strike).not.toHaveBeenCalled();

        // The dragged finger stays forgotten after the resume.
        t.move(drag, 400, 100);
        expect(t.scrollBy).toHaveBeenCalledTimes(1);
    });
});

describe('Game auto-pause: key input', () => {
    it('takes a fresh Space as resume instead of a whack; a repeat never whacks', () => {
        const t = setup();
        t.startPause();
        t.space();
        expect(t.strike).not.toHaveBeenCalled();
        expect(t.resumeFrame()).toBeCloseTo(FRAME_MS, 9);
        expect(t.resumeAll).toHaveBeenCalled();
        expect(t.strike).not.toHaveBeenCalled();
        t.space(true);
        expect(t.strike).not.toHaveBeenCalled();
        t.space();
        expect(t.strike).toHaveBeenCalledTimes(1);
        expect(t.strike).toHaveBeenCalledWith(LANDSCAPE.viewW / 2, LANDSCAPE.viewH / 2);
    });

    it('resumes on a fresh Enter and never on its auto-repeat', () => {
        const t = setup();
        t.startPause();
        t.enter(true);
        expect(t.resumeFrame()).toBeNull();
        t.enter();
        expect(t.resumeFrame()).toBeCloseTo(FRAME_MS, 9);
        expect(t.strike).not.toHaveBeenCalled();
    });

    it('does not whack on Space held through a pause resumed by tap, nor on its auto-repeat', () => {
        const t = setup();
        t.space(); // Space held before the pause: the first press whacks as usual
        expect(t.strike).toHaveBeenCalledTimes(1);

        t.startPause();
        const tap = t.pointer(1, 60, 60);
        t.down(tap);
        expect(t.resumeFrame()).toBeCloseTo(FRAME_MS, 9);
        t.up(tap, 60, 60);
        expect(t.strike).toHaveBeenCalledTimes(1);

        t.space(true); // the still-held Space's auto-repeat never whacks
        expect(t.strike).toHaveBeenCalledTimes(1);

        t.space(); // a fresh press after releasing whacks again
        expect(t.strike).toHaveBeenCalledTimes(2);
    });
});

describe('Game auto-pause: effect tweens', () => {
    it('resumes the tweens from the stopped frame, dropping the paused wall time', () => {
        const t = setup();
        const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
        t.startPause();
        expect(t.pauseAll).toHaveBeenCalled();
        expect(t.tweens.paused).toBe(true);

        // The last tween step was at prevTime; resume after a 60 s pause (past Phaser's 500 ms max lag).
        t.tweens.startTime = 1000;
        t.tweens.prevTime = 2000;
        const tap = t.pointer(1, 50, 50);
        t.down(tap);
        now.mockReturnValue(70_000);
        expect(t.resumeFrame()).toBeCloseTo(FRAME_MS, 9);
        expect(t.resumeAll).toHaveBeenCalled();
        expect(t.tweens.paused).toBe(false);
        expect(t.tweens.prevTime).toBe(70_000);
        expect(t.tweens.startTime).toBe(69_000);
        expect(t.tweens.prevTime - t.tweens.startTime).toBe(1000);
    });
});

describe('Game auto-pause: delayed sequence pops', () => {
    it('releases a waiting pop only when the game clock reaches its start time, standing still through a pause', () => {
        const t = setup();
        const pending = [{ hole: 1, kind: 'mole' as const, spawnedAt: 100 }];
        const stubs = {
            elapsedMs: 0,
            bonusMs: 0,
            blast: null,
            pending,
            live: [],
            scrollStep: vi.fn(),
            updatePops: vi.fn(),
            shiftHoles: vi.fn(),
            spawnStep: vi.fn(),
            updateArrows: vi.fn(),
            updateHud: vi.fn(),
            updateGuide: vi.fn(),
        };
        Object.assign(t.game, stubs);
        const view = t.game as unknown as {
            update(time: number, delta: number): void;
            elapsedMs: number;
            pending: typeof pending;
            live: { pop: unknown }[];
        };

        const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
        t.startPause();
        // While paused, wall time and the frame time advance, but the game clock and the delay stand still.
        now.mockReturnValue(2_000_000);
        view.update(999_999, FRAME_MS);
        expect(view.elapsedMs).toBe(0);
        expect(view.pending).toEqual(pending);
        expect(view.live).toEqual([]);

        // Resumed: the next frame advances the game clock from 0, ignoring wall time and the frame's time.
        const tap = t.pointer(1, 50, 50);
        t.down(tap);
        view.update(999_999, FRAME_MS);
        expect(view.elapsedMs).toBeCloseTo(FRAME_MS, 9);
        expect(view.pending).toEqual(pending);
        expect(view.live).toEqual([]);

        // Five more 16 ms frames reach 96 ms: still before the start time of 100 ms.
        for (let i = 0; i < 5; i++) view.update(999_999, FRAME_MS);
        expect(view.elapsedMs).toBeCloseTo(6 * FRAME_MS, 9);
        expect(view.pending).toEqual(pending);
        expect(view.live).toEqual([]);

        // The next frame passes 100 ms: only then is the pop shown, with its hole and kind intact.
        view.update(999_999, FRAME_MS);
        expect(view.elapsedMs).toBeCloseTo(7 * FRAME_MS, 9);
        expect(view.pending).toEqual([]);
        expect(view.live).toHaveLength(1);
        expect(view.live[0].pop).toEqual(pending[0]);
    });
});

describe('Game auto-pause: arrows held through it', () => {
    it('does not scroll on the auto-repeat of an arrow after the resume, and scrolls once pressed again', () => {
        const t = setup();
        const cursors = arrows();
        Object.assign(t.game, { cursors });
        t.startPause();
        t.space();
        t.resumeFrame();
        cursors.left.isDown = true;
        t.game.noteKey({ keyCode: LEFT, repeat: true });
        t.game.scrollStep(FRAME_MS);
        expect(t.scrollBy).toHaveBeenLastCalledWith({ x: 0, y: 0 }, { x: 0, y: 0 });
        t.game.noteKey({ keyCode: LEFT, repeat: false });
        t.game.scrollStep(FRAME_MS);
        expect(t.scrollBy.mock.lastCall?.[0].x).toBeLessThan(0);
    });
});
