// Game's auto-pause wiring (docs/spec/pause.md): the real input handlers and update on a Game
// instance with Phaser replaced by recording stubs.
import { describe, expect, it, vi } from 'vitest';
import type { PauseState } from 'pause';
import type { Controls } from '../logic/controls';
import { createGuide } from '../logic/guide';
import { createPause } from '../logic/pause';
import { createState, type State } from '../logic/state';
import { Game } from './Game';

vi.mock('phaser', () => ({ Scene: class {}, Math: { Vector2: class {} } }));

interface FakeKey {
    code: string;
    keyCode: number;
    repeat: boolean;
    preventDefault(): void;
}

interface TestGame {
    state: State;
    pause: PauseState;
    controls: Controls;
    guide: ReturnType<typeof createGuide>;
    update(time: number, delta: number): void;
    onPointerDown(id: number, x: number, y: number, now: number): void;
    onKeyDown(event: FakeKey): void;
}

/** Any method of a display object: does nothing and returns another stand-in, so chains work. */
function stub(): never {
    const proxy: unknown = new Proxy(() => undefined, { get: (_t, prop) => (prop === 'then' ? undefined : () => proxy) });
    return proxy as never;
}

function setup() {
    const game = new Game() as unknown as TestGame;
    const tween = { pause: vi.fn(), resume: vi.fn() };
    const shards = { pause: vi.fn(), resume: vi.fn(), setEmitterFrame: vi.fn(), explode: vi.fn() };
    const resetShake = vi.fn();
    const veil = { setVisible: vi.fn() };
    const state = createState();
    Object.assign(game, {
        state,
        seen: state.blocks.map((line) => [...line]),
        pause: createPause(() => game.state.result !== null && game.state.result !== undefined),
        pauseLayer: veil,
        board: stub(),
        scoreText: stub(),
        stageText: stub(),
        bestText: stub(),
        guide: createGuide(),
        guideView: { draw: vi.fn(), clear: vi.fn() },
        shards,
        tweens: { getTweens: () => [tween], killTweensOf: vi.fn(), add: vi.fn() },
        cameras: { main: { shakeEffect: { reset: resetShake }, shake: vi.fn(), width: 540, height: 960 } },
        scale: { height: 960 },
    });
    const frame = () => game.update(0, 16);
    const pauseNow = () => {
        game.pause.trigger();
        frame();
    };
    const snapshot = () => JSON.stringify([game.state.player, game.state.paddleX, game.state.balls]);
    const key = (code: string, keyCode: number): FakeKey => ({ code, keyCode, repeat: false, preventDefault: () => undefined });
    return { game, tween, shards, resetShake, veil, frame, pauseNow, snapshot, key };
}

describe('Game auto-pause', () => {
    it('freezes the player, paddle and balls and shows the veil', () => {
        const { game, veil, frame, pauseNow, snapshot } = setup();
        for (let i = 0; i < 30; i++) frame();
        game.controls.keyDown('ArrowRight');
        const before = snapshot();
        pauseNow();
        for (let i = 0; i < 200; i++) frame();
        expect(snapshot()).toBe(before);
        expect(veil.setVisible).toHaveBeenLastCalledWith(true);
        expect(game.controls.read()).toEqual({ left: false, right: false, jump: false });
    });

    it('holds tweens, shards and shake while paused and releases them on resume', () => {
        const { game, tween, shards, resetShake, frame, pauseNow } = setup();
        pauseNow();
        expect(tween.pause).toHaveBeenCalled();
        expect(shards.pause).toHaveBeenCalledOnce();
        expect(resetShake).toHaveBeenCalledOnce();
        game.pause.acceptPointerDown();
        frame();
        expect(tween.resume).toHaveBeenCalled();
        expect(shards.resume).toHaveBeenCalledOnce();
    });

    it('does not move or jump with the resume tap', () => {
        const { game, veil, frame, pauseNow } = setup();
        pauseNow();
        game.onPointerDown(1, 270, 500, 0);
        frame();
        game.controls.pointerUp(1, 1);
        expect(game.pause.isPaused).toBe(false);
        expect(game.controls.read().jump).toBe(false);
        expect(veil.setVisible).toHaveBeenLastCalledWith(false);
    });

    it.each([
        ['Space', 32],
        ['Enter', 13],
    ])('resumes on %s without jumping', (code, keyCode) => {
        const { game, frame, pauseNow, key } = setup();
        pauseNow();
        game.onKeyDown(key(code, keyCode));
        frame();
        expect(game.pause.isPaused).toBe(false);
        expect(game.controls.read().jump).toBe(false);
    });

    it('moves with an arrow key pressed while paused and still held after the resume', () => {
        const { game, frame, pauseNow, key } = setup();
        pauseNow();
        game.onKeyDown(key('ArrowRight', 39));
        frame();
        game.onKeyDown(key('Space', 32));
        frame();
        expect(game.controls.read()).toEqual({ left: false, right: true, jump: false });
    });

    it('hides the first-operation guide when a move key is newly pressed while paused', () => {
        const { game, frame, pauseNow, key } = setup();
        expect(game.guide.visible).toBe(true);
        pauseNow();
        game.onKeyDown(key('ArrowRight', 39));
        expect(game.guide.visible).toBe(false);
        frame();
        expect(game.pause.isPaused).toBe(true);
        game.onKeyDown(key('Space', 32));
        frame();
        expect(game.pause.isPaused).toBe(false);
        expect(game.controls.read().right).toBe(true);
        expect(game.guide.visible).toBe(false);
    });

    it('builds the pause veil with PAUSED and the play badge, centred and with no hint text', () => {
        const chain = () => {
            const object = {
                setOrigin: vi.fn(),
                setScrollFactor: vi.fn(),
                setDepth: vi.fn(),
                setVisible: vi.fn(),
                setPosition: vi.fn(),
                add: vi.fn(),
                lineStyle: vi.fn(),
                strokeCircle: vi.fn(),
                fillStyle: vi.fn(),
                fillTriangle: vi.fn(),
            };
            for (const fn of Object.values(object)) fn.mockReturnValue(object);
            return object;
        };
        const veil = chain();
        const title = chain();
        const hint = chain();
        const overlay = chain();
        const badge = chain();
        const graphics = chain();
        const add = {
            rectangle: vi.fn().mockReturnValue(veil),
            text: vi.fn().mockReturnValueOnce(title).mockReturnValueOnce(hint),
            container: vi.fn().mockReturnValueOnce(overlay).mockReturnValueOnce(badge),
            graphics: vi.fn().mockReturnValue(graphics),
        };
        const game = new Game() as unknown as TestGame & { createPauseLayer(): void };
        const gameEvents = { on: vi.fn(), off: vi.fn() };
        Object.assign(game, {
            state: createState(),
            scale: { height: 960 },
            add,
            events: { once: vi.fn() },
            game: { events: gameEvents },
        });
        game.createPauseLayer();

        expect(add.rectangle).toHaveBeenCalledWith(270, 480, 540, 960, 0x000000, 0.6);
        expect(add.text).toHaveBeenNthCalledWith(1, 270, 440, 'PAUSED', {
            fontFamily: 'sans-serif',
            fontSize: '64px',
            color: '#ffffff',
        });
        expect(add.text).toHaveBeenNthCalledWith(2, 270, 520, '', {
            fontFamily: 'sans-serif',
            fontSize: '1px',
            color: '#ffffff',
        });
        expect(title.setOrigin).toHaveBeenCalledWith(0.5);
        expect(hint.setOrigin).toHaveBeenCalledWith(0.5);
        expect(add.container).toHaveBeenNthCalledWith(1, 0, 0, [veil, title, hint]);
        expect(overlay.setScrollFactor).toHaveBeenCalledWith(0);
        expect(overlay.setDepth).toHaveBeenCalledWith(10);
        expect(overlay.setVisible).toHaveBeenCalledWith(false);
        expect(add.container).toHaveBeenNthCalledWith(2, 0, 0);
        expect(add.graphics).toHaveBeenCalledOnce();
        expect(graphics.strokeCircle).toHaveBeenCalledWith(0, 0, 24);
        expect(graphics.fillTriangle).toHaveBeenCalled();
        expect(badge.add).toHaveBeenCalledWith(graphics);
        expect(badge.setPosition).toHaveBeenCalledWith(270, 520);
        expect(overlay.add).toHaveBeenCalledWith(badge);
        expect(gameEvents.on).toHaveBeenCalledWith('hidden', expect.any(Function));
        expect(gameEvents.on).toHaveBeenCalledWith('blur', expect.any(Function));
    });

    it('does not move with the auto-repeat of an arrow key held from before the pause', () => {
        const { game, pauseNow, key } = setup();
        pauseNow();
        game.onKeyDown({ ...key('ArrowRight', 39), repeat: true });
        expect(game.controls.read().right).toBe(false);
    });

    it('gives a key press to the player while running', () => {
        const { game, key } = setup();
        game.onKeyDown(key('Space', 32));
        expect(game.controls.read().jump).toBe(true);
    });
});
