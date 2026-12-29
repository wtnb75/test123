// Game's auto-pause wiring (docs/spec/pause.md): the real input handlers and update on a Game
// instance with Phaser replaced by recording stubs.
import { describe, expect, it, vi } from 'vitest';
import type { PauseState } from 'pause';
import { createPause } from '../logic/pause';
import { PointerTracker } from '../logic/pointers';
import { createRun, type Run } from '../logic/run';
import { stageShape } from '../logic/stage';
import { Game } from './Game';

vi.mock('phaser', () => ({ Scene: class {} }));

interface FakePointer {
    id: number;
    x: number;
    y: number;
    wasTouch: boolean;
    button: number;
    wasCanceled: boolean;
}

interface TestGame {
    run: Run;
    pause: PauseState;
    update(time: number, delta: number): void;
    onDown(p: FakePointer): void;
    onMove(p: FakePointer): void;
    onUp(p: FakePointer, overCanvas: boolean): void;
    onKey(event: { keyCode: number; repeat: boolean }): void;
    doTap(x: number, y: number): void;
}

const SPACE = 32;
const ENTER = 13;
const LEFT = 37;

const arrows = () => {
    const key = (keyCode: number) => ({ isDown: false, keyCode });
    return { left: key(37), right: key(39), up: key(38), down: key(40) };
};

function setup() {
    const game = new Game() as unknown as TestGame;
    const tween = { pause: vi.fn(), resume: vi.fn() };
    const veil = { setVisible: vi.fn() };
    const resetKeys = vi.fn();
    const resetShake = vi.fn();
    const doTap = vi.fn();
    const key = { isDown: false };
    const text = { setText: () => text, setColor: () => text, setScale: () => text };
    Object.assign(game, {
        run: createRun(1),
        shape: stageShape(1),
        view: { draw: vi.fn() },
        tracker: new PointerTracker(),
        origin: { x: 270, y: 480 },
        cursors: { left: key, right: key, up: key, down: key },
        hudProgress: text,
        hudTime: text,
        pause: createPause(),
        pauseLayer: veil,
        tweens: { getTweens: () => [tween], killTweensOf: vi.fn(), add: vi.fn() },
        cameras: { main: { shakeEffect: { reset: resetShake } } },
        input: { keyboard: { resetKeys }, manager: { pointers: [{ wasTouch: true, isDown: true }] } },
        scale: { gameSize: { width: 540, height: 960 } },
        doTap,
    });
    const pointer = (x = 270, y = 480): FakePointer => ({ id: 0, x, y, wasTouch: true, button: 0, wasCanceled: false });
    const frame = () => game.update(0, 16);
    const pauseNow = () => {
        game.pause.trigger();
        frame();
    };
    return { game, tween, veil, resetKeys, resetShake, doTap, pointer, frame, pauseNow };
}

describe('Game auto-pause', () => {
    it('freezes the time left and the pops, and shows the veil', () => {
        const { game, veil, frame, pauseNow } = setup();
        for (let i = 0; i < 200; i++) frame();
        const before = JSON.stringify([game.run.timeLeft, game.run.pops]);
        pauseNow();
        for (let i = 0; i < 500; i++) frame();
        expect(JSON.stringify([game.run.timeLeft, game.run.pops])).toBe(before);
        expect(veil.setVisible).toHaveBeenLastCalledWith(true);
    });

    it('drops the input in flight and holds effects when the pause begins, and releases them on resume', () => {
        const { game, tween, resetKeys, resetShake, frame, pauseNow } = setup();
        pauseNow();
        expect(resetKeys).toHaveBeenCalledOnce();
        expect(resetShake).toHaveBeenCalledOnce();
        expect(tween.pause).toHaveBeenCalled();
        game.pause.acceptPointerDown();
        frame();
        expect(tween.resume).toHaveBeenCalled();
    });

    it('does not rotate or whack with the resume tap, and hides the veil', () => {
        const { game, veil, doTap, pointer, frame, pauseNow } = setup();
        pauseNow();
        const rot = JSON.stringify(game.run.rot);
        const p = pointer();
        game.onDown(p);
        frame();
        game.onMove({ ...p, x: p.x + 100 });
        game.onUp({ ...p, x: p.x + 100 }, true);
        expect(JSON.stringify(game.run.rot)).toBe(rot);
        expect(doTap).not.toHaveBeenCalled();
        expect(veil.setVisible).toHaveBeenLastCalledWith(false);
    });

    it('does not resume on a right or middle click', () => {
        const { game, pointer, frame, pauseNow } = setup();
        pauseNow();
        game.onDown({ ...pointer(), wasTouch: false, button: 2 });
        game.onDown({ ...pointer(), wasTouch: false, button: 1 });
        frame();
        expect(game.pause.isPaused).toBe(true);
    });

    it('does not whack when a finger already down is lifted after the trigger', () => {
        const { game, doTap, pointer } = setup();
        const p = pointer();
        game.onDown(p);
        game.pause.trigger();
        game.onUp(p, true);
        expect(doTap).not.toHaveBeenCalled();
    });

    it('can be resumed by tap when it began while the stage was ending', () => {
        const { game, pointer, frame, pauseNow } = setup();
        game.run.phase = 'ending';
        game.run.endingLeft = 10;
        pauseNow();
        game.onDown(pointer());
        frame();
        expect(game.pause.isPaused).toBe(false);
    });

    it.each([SPACE, ENTER])('resumes on key code %i without whacking', (keyCode) => {
        const { game, doTap, frame, pauseNow } = setup();
        pauseNow();
        game.onKey({ keyCode, repeat: false });
        frame();
        expect(game.pause.isPaused).toBe(false);
        expect(doTap).not.toHaveBeenCalled();
    });

    it('whacks the centre on a fresh Space while running, and not on auto-repeat or Enter', () => {
        const { game, doTap } = setup();
        game.onKey({ keyCode: SPACE, repeat: true });
        game.onKey({ keyCode: ENTER, repeat: false });
        expect(doTap).not.toHaveBeenCalled();
        game.onKey({ keyCode: SPACE, repeat: false });
        expect(doTap).toHaveBeenCalledWith(270, 480);
    });
});

describe('Game auto-pause: arrows held through it', () => {
    it('does not rotate on the auto-repeat of an arrow after the resume, and rotates once pressed again', () => {
        const { game, frame, pauseNow } = setup();
        const cursors = arrows();
        Object.assign(game, { cursors });
        pauseNow();
        game.onKey({ keyCode: SPACE, repeat: false });
        frame();
        const rot = JSON.stringify(game.run.rot);
        cursors.left.isDown = true;
        game.onKey({ keyCode: LEFT, repeat: true });
        for (let i = 0; i < 10; i++) frame();
        expect(JSON.stringify(game.run.rot)).toBe(rot);
        game.onKey({ keyCode: LEFT, repeat: false });
        frame();
        expect(JSON.stringify(game.run.rot)).not.toBe(rot);
    });

    it('rotates on a held arrow when there was no pause, even from auto-repeat alone', () => {
        const { game, frame } = setup();
        const cursors = arrows();
        Object.assign(game, { cursors });
        const rot = JSON.stringify(game.run.rot);
        cursors.left.isDown = true;
        game.onKey({ keyCode: LEFT, repeat: true });
        frame();
        expect(JSON.stringify(game.run.rot)).not.toBe(rot);
    });
});
