// The Game scene's pointer handling on a press: the handlers are called directly, without Phaser.
import { describe, expect, it, vi } from 'vitest';
import { RAINBOW } from '../logic/board';
import { cellCenter } from '../logic/layout';
import { Round } from '../logic/round';
import { Game } from './Game';

vi.hoisted(() => {
    Object.assign(globalThis, { window: { location: { search: '' } } });
});
vi.mock('phaser', () => ({ Scene: class {} }));
vi.mock('./ui', () => ({ COLOR: { noticeBg: 0 }, bestStore: { load: () => 0 } }));
vi.mock('./gemTextures', () => ({ makeGemTextures: () => {} }));

const rect = { x: 0, y: 0, w: 352, h: 352 };

const frame = () => {
    const f = {
        visible: false,
        setVisible: (v: boolean) => ((f.visible = v), f),
        setPosition: () => f,
    };
    return f;
};

/** A scene on stage `index + 1` with the drawing and the swap itself replaced by stubs. */
function scene(index: number) {
    const stubs = {
        round: new Round(Math.random, { index }),
        rect,
        phase: 'idle',
        guard: { active: false },
        selection: frame(),
        cursor: frame(),
        notice: frame(),
        attempt: vi.fn(async () => {}),
        clearHint: vi.fn(),
        scheduleHint: vi.fn(),
        wait: vi.fn(async () => {}),
        showNotice: vi.fn(),
        buildGems: vi.fn(),
        refreshHud: vi.fn(),
    };
    // The handlers are private: the test reaches them on purpose.
    const game = Object.assign(new Game(), stubs) as unknown as {
        round: Round;
        down: unknown;
        onDown(p: unknown): void;
        onMove(p: unknown): void;
        onUp(p: unknown): void;
        cancelDown(p: unknown): void;
        onGameOut(): void;
        nextStage(): Promise<void>;
    };
    return { game, stubs };
}

const pointer = (r: number, c: number, state: { isDown?: boolean; buttons?: number } = {}) => {
    const { x, y } = cellCenter(rect, { r, c });
    const buttons = state.buttons ?? 1;
    return { id: 1, x, y, isDown: state.isDown ?? true, buttons, noButtonDown: () => buttons === 0, wasCanceled: false };
};
const released = (r: number, c: number) => pointer(r, c, { isDown: false, buttons: 0 });

/** Stage 7 is the first knight stage; (3,3) to (5,4) is a knight move. */
const KNIGHT = 6;

describe('a drag on a knight stage', () => {
    it('swaps when the finger is lifted on a knight position', () => {
        const { game, stubs } = scene(KNIGHT);
        game.onDown(pointer(3, 3));
        game.onMove(pointer(5, 4));
        expect(stubs.attempt).not.toHaveBeenCalled();
        game.onUp(released(5, 4));
        expect(stubs.attempt).toHaveBeenCalledWith({ r: 3, c: 3 }, { r: 5, c: 4 });
    });

    it('goes on while another button is still held, inside and outside the canvas', () => {
        const { game, stubs } = scene(KNIGHT);
        game.onDown(pointer(3, 3));
        game.onUp(pointer(5, 4, { buttons: 1 }));
        game.cancelDown(pointer(5, 4, { buttons: 1 }));
        expect(stubs.attempt).not.toHaveBeenCalled();
        expect(game.down).not.toBeNull();
    });

    it('is dropped when the pointer moves with no button held', () => {
        const { game, stubs } = scene(KNIGHT);
        game.onDown(pointer(3, 3));
        game.onMove(pointer(5, 4, { buttons: 0 }));
        expect(game.down).toBeNull();
        expect(stubs.scheduleHint).toHaveBeenCalled();
    });

    it('starts over when the same pointer presses again after a lost release', () => {
        const { game, stubs } = scene(KNIGHT);
        game.onDown(pointer(3, 3));
        game.onDown(pointer(5, 4));
        game.onUp(released(5, 4));
        expect(stubs.attempt).not.toHaveBeenCalled();
    });

    it('does not carry a press from the previous stage into a knight stage', async () => {
        const { game, stubs } = scene(KNIGHT - 1);
        game.onDown(pointer(3, 3));
        await game.nextStage();
        game.onUp(released(5, 4));
        expect(stubs.attempt).not.toHaveBeenCalled();
        expect(stubs.selection.visible).toBe(false);
    });

    it('loses its target frame outside the canvas, but a press that has not moved keeps the cursor', () => {
        const { game, stubs } = scene(KNIGHT);
        stubs.cursor.visible = true;
        game.onDown(pointer(3, 3));
        game.onGameOut();
        expect(stubs.cursor.visible).toBe(true);
        game.onMove(pointer(5, 4));
        expect(stubs.cursor.visible).toBe(true);
        game.onGameOut();
        expect(stubs.cursor.visible).toBe(false);
    });
});

describe('moving to the next stage', () => {
    it('carries the special stones of the cleared board over to the new stage', async () => {
        const { game, stubs } = scene(KNIGHT - 1);
        stubs.round.kinds[2][3] = 'rainbow';
        stubs.round.board[2][3] = RAINBOW;
        await game.nextStage();
        expect(game.round.stageNumber).toBe(KNIGHT + 1);
        expect(game.round.kinds[2][3]).toBe('rainbow');
        expect(game.round.board[2][3]).toBe(RAINBOW);
    });
});
