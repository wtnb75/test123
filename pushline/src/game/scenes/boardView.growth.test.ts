// The growth effect as the view draws it, on a fake Scene that records what is drawn (no Phaser).
import { describe, expect, it, vi } from 'vitest';
import type { Scene } from 'phaser';
import { PORTRAIT, LANDSCAPE } from '../logic/layout';
import { NEXT_EFFECT_MS } from '../logic/staging';
import { PARAMS } from '../params';
import { FIXED, type Grid, type MoveResult } from '../logic/types';
import { BoardView } from './boardView';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } } }));

interface Box { x: number; y: number; w: number; h: number; alpha?: number }

function fakeRect(x: number, y: number, w: number, h: number) {
    const rect = {
        x, y, w, h, destroyed: false,
        setDepth: () => rect,
        setScale: () => rect,
        setAlpha: () => rect,
        setFillStyle: () => rect,
        setPosition: (nx: number, ny: number) => Object.assign(rect, { x: nx, y: ny }),
        setSize: (nw: number, nh: number) => Object.assign(rect, { w: nw, h: nh }),
        destroy: () => { rect.destroyed = true; },
    };
    return rect;
}

function setup() {
    const cells: Box[] = [];
    const rects: ReturnType<typeof fakeRect>[] = [];
    const dot = { x: 0, y: 0, radius: 0 };
    let alpha = 1;
    /** Start points of the lines of the cross drawn on its own Graphics (a completed fixed pop-in). */
    const mark: { x: number; y: number }[] = [];
    const markGraphics = {
        setDepth: () => markGraphics,
        clear: () => { mark.length = 0; return markGraphics; },
        lineStyle: () => markGraphics,
        lineBetween: (x: number, y: number) => { mark.push({ x, y }); return markGraphics; },
        destroy: () => {},
    };
    let graphicsMade = 0;
    const graphics = {
        setDepth: () => graphics,
        clear: () => { cells.length = 0; return graphics; },
        fillStyle: (_: number, a = 1) => { alpha = a; return graphics; },
        fillRect: (x: number, y: number, w: number, h: number) => { cells.push({ x, y, w, h, alpha }); return graphics; },
    };
    const circle = {
        setDepth: () => circle,
        setRadius: (r: number) => { dot.radius = r; return circle; },
        setPosition: (x: number, y: number) => { Object.assign(dot, { x, y }); return circle; },
    };
    const time = { now: 0 };
    const scene = {
        time,
        add: {
            // the board's own Graphics first, then the cross marks
            graphics: () => (graphicsMade++ === 0 ? graphics : markGraphics),
            circle: () => circle,
            rectangle: (x: number, y: number, w: number, h: number) => {
                const r = fakeRect(x, y, w, h);
                rects.push(r);
                return r;
            },
        },
        tweens: { add: () => {}, chain: () => {}, killTweensOf: () => {} },
    } as unknown as Scene;
    return { view: new BoardView(scene, PORTRAIT), time, cells, rects, dot, mark };
}

const grid = (cols: number, rows: number): Grid => Array.from({ length: rows }, () => Array(cols).fill(0));
const state = { grid: grid(6, 6), px: 2, py: 5 };
const cleared: MoveResult = {
    moved: true, pushed: true, clearedRows: [0], clearedCols: [], cleared: [{ x: 1, y: 1, kind: 1 }],
    spawned: [], pruned: [], relocated: [], recovered: 0, bonus: false,
};

/** A 5 x 6 board growing to 6 x 6, with the effects of the clear. */
function growing() {
    const s = setup();
    s.view.grow({ cols: 5, rows: 6 }, 6);
    s.view.playBlockEffects(cleared);
    s.view.render(state);
    const at = (t: number) => {
        s.time.now = t;
        s.view.update();
        if (s.view.takeDirty()) s.view.render(state);
    };
    return { ...s, at };
}

/** The cell drawn at (x, y) of a 6-column board. */
const drawn = (cells: Box[], x: number, y: number): Box => cells[y * 6 + x];
const inset = PARAMS.cellInset;

describe('BoardView growth', () => {
    it.each([
        [0, 80, 0],
        [PARAMS.glowMs, 80, 0],
        [PARAMS.glowMs + PARAMS.clearMs / 2, 73, 0],
        [NEXT_EFFECT_MS, 66, 0],
        [NEXT_EFFECT_MS + PARAMS.growFadeMs / 2, 66, 0.5],
        [NEXT_EFFECT_MS + PARAMS.growFadeMs, 66, 1],
    ])('at %i ms draws cells, character and effects at %f px', (t, cell, addedAlpha) => {
        const { at, cells, dot, rects } = growing();
        at(t);
        const old = drawn(cells, 2, 3);
        expect(old.x).toBeCloseTo(PORTRAIT.boardX + 2 * cell + inset);
        expect(old.y).toBeCloseTo(PORTRAIT.boardY + 3 * cell + inset);
        expect(old.w).toBeCloseTo(cell - 2 * inset);
        expect(old.alpha).toBe(1);
        expect(drawn(cells, 5, 0).alpha).toBeCloseTo(addedAlpha);
        expect(dot.x).toBeCloseTo(PORTRAIT.boardX + 2.5 * cell);
        expect(dot.y).toBeCloseTo(PORTRAIT.boardY + 5.5 * cell);
        expect(dot.radius).toBeCloseTo(cell * PARAMS.playerRadiusRatio);
        for (const r of rects) {
            expect(r.x).toBeCloseTo(PORTRAIT.boardX + 1.5 * cell);
            expect(r.w).toBeCloseTo(cell - 2 * inset);
        }
    });

    it('keeps the effects of an earlier clear and moves them to the new cell size', () => {
        const { view, rects, mark, time } = setup();
        view.setCols(5);
        view.playBlockEffects({ ...cleared, pruned: [{ x: 3, y: 3, kind: 1 }], spawned: [{ x: 2, y: 2, kind: FIXED }] });
        view.completeStaging(); // the input of the next clear
        time.now = 100;
        view.grow({ cols: 5, rows: 6 }, 6);
        time.now = 100 + NEXT_EFFECT_MS;
        view.update();
        expect(rects.length).toBeGreaterThan(0);
        expect(rects.every((r) => !r.destroyed && r.w === 66 - 2 * inset)).toBe(true);
        expect(mark[0]).toEqual({
            x: PORTRAIT.boardX + 2 * 66 + PARAMS.crossInset,
            y: PORTRAIT.boardY + 2 * 66 + PARAMS.crossInset,
        });
    });

    it('keeps the logical cell size final from the start', () => {
        expect(growing().view.cellSize).toBe(66);
    });

    it('is not restarted or cut by the size check of a redraw', () => {
        const { view, rects } = growing();
        view.setCols(6);
        expect(rects.some((r) => r.destroyed)).toBe(false);
    });

    it('fades in an added row even when the cell size does not change', () => {
        const s = setup();
        s.view.setCols(6);
        s.view.grow({ cols: 6, rows: 6 }, 6);
        s.view.render({ grid: grid(6, 7), px: 2, py: 5 });
        expect(drawn(s.cells, 0, 6).alpha).toBe(0);
        expect(drawn(s.cells, 0, 5).alpha).toBe(1);
    });

    it('is completed by an input', () => {
        const { view, cells, rects } = growing();
        view.completeStaging();
        expect(view.takeDirty()).toBe(true);
        view.render(state);
        expect(drawn(cells, 5, 0)).toMatchObject({ x: PORTRAIT.boardX + 5 * 66 + inset, w: 66 - 2 * inset, alpha: 1 });
        expect(rects.every((r) => r.w === 66 - 2 * inset && !r.destroyed)).toBe(true);
        view.update();
        expect(view.takeDirty()).toBe(false);
    });

    // Quit and the move to Result call discardEffects; an orientation change calls setLayout.
    it.each([
        ['Quit / Result', (v: BoardView) => v.discardEffects(), PORTRAIT],
        ['an orientation change', (v: BoardView) => v.setLayout(LANDSCAPE), LANDSCAPE],
    ])('leaves nothing behind on %s', (_, leave, layout) => {
        const { view, cells, rects, time } = growing();
        leave(view);
        expect(rects.every((r) => r.destroyed)).toBe(true);
        view.render(state);
        expect(drawn(cells, 5, 0)).toMatchObject({ x: layout.boardX + 5 * 66 + inset, alpha: 1 });
        view.takeDirty();
        time.now = 100;
        view.update();
        expect(view.takeDirty()).toBe(false);
    });
});
