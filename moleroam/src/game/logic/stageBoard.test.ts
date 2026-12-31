import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { arrowFor, type View } from './arrow';
import { clampScroll, holeCenter, startScroll } from './board';
import { blockedHoles, initHoles, isUsable, stepHoles } from './holes';
import { LANDSCAPE, PORTRAIT, WIDE, portraitLayout, stageLayout } from './layout';
import { lineCandidates, neighborHoles, planSpawn, stepSpawn } from './spawn';
import { stageBoard } from './stage';

const seq = (values: number[]): (() => number) => {
    let i = 0;
    return () => {
        if (i >= values.length) throw new Error(`rand() called more than ${values.length} times`);
        return values[i++];
    };
};

const sorted = (list: number[]): number[] => [...list].sort((a, b) => a - b);
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const openList = (s: { readonly open: readonly boolean[] }): number[] => s.open.flatMap((o, i) => (o ? [i] : []));

describe('stage boards', () => {
    it('gives stage 1 the 8 x 6 landscape / 6 x 8 portrait board and 36 open holes', () => {
        expect(stageBoard(1)).toEqual({ cols: 8, rows: 6, portraitCols: 6, portraitRows: 8, openHoleCount: 36 });
        expect(stageLayout(LANDSCAPE, 1)).toEqual(LANDSCAPE);
        expect(stageLayout(PORTRAIT, 1)).toEqual(PORTRAIT);
        expect(PARAMS.openHoleCount).toBe(36);
    });

    it('gives stage 2 a 10 x 6 landscape board (60 positions, 45 open) and keeps the view', () => {
        expect(stageBoard(2)).toEqual({ cols: 10, rows: 6, portraitCols: 6, portraitRows: 10, openHoleCount: 45 });
        expect(stageLayout(LANDSCAPE, 2)).toEqual({
            viewW: 1024,
            viewH: 768,
            cols: 10,
            rows: 6,
            boardW: 3200,
            boardH: 1920,
        });
    });

    it('gives stage 2 a 6 x 10 portrait board (60 positions, 45 open) for every view height', () => {
        expect(stageLayout(PORTRAIT, 2)).toEqual({
            viewW: 768,
            viewH: 1024,
            cols: 6,
            rows: 10,
            boardW: 1920,
            boardH: 3200,
        });
        expect(stageLayout(portraitLayout(1662), 2)).toEqual({
            viewW: 768,
            viewH: 1662,
            cols: 6,
            rows: 10,
            boardW: 1920,
            boardH: 3200,
        });
    });
    it('gives wide the same stage 1 8 x 6 board and the stage 2 10 x 6 board, keeping the 1664 x 768 view', () => {
        expect(stageLayout(WIDE, 1)).toEqual(WIDE);
        expect(stageLayout(WIDE, 2)).toEqual({
            viewW: 1664,
            viewH: 768,
            cols: 10,
            rows: 6,
            boardW: 3200,
            boardH: 1920,
        });
    });
});

describe('stage 2 geometry', () => {
    const wide = stageLayout(LANDSCAPE, 2);
    const tall = stageLayout(portraitLayout(1662), 2);

    it('centers the landscape view on the 3200 x 1920 board and clamps scroll to both edges', () => {
        expect(startScroll(wide)).toEqual({ x: 1088, y: 576 });
        expect(clampScroll(-5, -5, wide)).toEqual({ x: 0, y: 0 });
        expect(clampScroll(9999, 9999, wide)).toEqual({ x: 2176, y: 1152 });
        expect(clampScroll(2176, 1152, wide)).toEqual({ x: 2176, y: 1152 });
    });

    it('centers the portrait view on the 1920 x 3200 board and clamps scroll to both edges', () => {
        expect(startScroll(tall)).toEqual({ x: 576, y: 769 });
        expect(clampScroll(-5, -5, tall)).toEqual({ x: 0, y: 0 });
        expect(clampScroll(9999, 9999, tall)).toEqual({ x: 1152, y: 1538 });
        expect(startScroll(stageLayout(PORTRAIT, 2))).toEqual({ x: 576, y: 1088 });
        expect(clampScroll(9999, 9999, stageLayout(PORTRAIT, 2))).toEqual({ x: 1152, y: 2176 });
    });

    it('places the last hole at column 9 of row 5 in landscape and column 5 of row 9 in portrait', () => {
        expect(holeCenter(0, wide)).toEqual({ x: 160, y: 160 });
        expect(holeCenter(9, wide)).toEqual({ x: 3040, y: 160 });
        expect(holeCenter(59, wide)).toEqual({ x: 3040, y: 1760 });
        expect(holeCenter(59, tall)).toEqual({ x: 1760, y: 3040 });
    });
});

describe('stage 2 holes', () => {
    const wide = stageLayout(LANDSCAPE, 2);
    const tall = stageLayout(portraitLayout(1662), 2);

    it('opens 45 holes: closes 0..14 when every draw is 0, and 59..45 when every draw is under 1', () => {
        const first = initHoles(() => 0, wide, stageBoard(2).openHoleCount);
        expect(first.open).toHaveLength(60);
        expect(openList(first)).toEqual(range(15, 59));
        const last = initHoles(() => 0.9999, wide, stageBoard(2).openHoleCount);
        expect(openList(last)).toEqual(range(0, 44));
        expect(openList(initHoles(() => 0, tall, stageBoard(2).openHoleCount))).toEqual(range(15, 59));
    });

    it('keeps 45 holes open across shifts and never closes one with a pop', () => {
        const state = initHoles(() => 0, wide, 45); // open 15..59
        const shift = stepHoles(state, 8000, [15, 20], () => 0);
        expect(shift).toEqual({ at: 8000, closed: [16, 17, 18, 19], opened: [0, 1, 2, 3] });
        expect(shift?.closed).not.toContain(15);
        expect(shift?.closed).not.toContain(20);
        expect(openList(state)).toHaveLength(45);
        expect(isUsable(state, 0, 8000)).toBe(false);
        expect(isUsable(state, 0, 8600)).toBe(true);
    });

    it('takes no pop on closed or opening holes: only usable holes are chosen', () => {
        const state = initHoles(() => 0, wide, 45); // open 15..59, closed 0..14
        expect(blockedHoles(state, 0)).toEqual(range(0, 14));
        const freeBlocked = blockedHoles(state, 0);
        // no combo (0.9); free list starts at hole 15; mole (0.9, 0.99, 0.99, 0.99)
        const plan = planSpawn([], seq([0.9, 0, 0.9, 0.99, 0.99, 0.99]), wide, PARAMS.maxActive, freeBlocked);
        expect(plan).toEqual([{ hole: 15, kind: 'mole' }]);
        const step = stepSpawn(500, 500, [], seq([0.9, 0, 0.9, 0.99, 0.99, 0.99]), wide, freeBlocked);
        expect(step.plan).toEqual([{ hole: 15, kind: 'mole' }]);
    });
});

describe('stage 2 combo neighbours and lines', () => {
    const wide = stageLayout(LANDSCAPE, 2);
    const tall = stageLayout(portraitLayout(1662), 2);

    it('never wraps neighbours from the right edge to the next row in the 10-column landscape board', () => {
        expect(sorted(neighborHoles(9, wide))).toEqual([8, 18, 19]);
        expect(sorted(neighborHoles(10, wide))).toEqual([0, 1, 11, 20, 21]);
        expect(sorted(neighborHoles(59, wide))).toEqual([48, 49, 58]);
    });

    it('uses 6 columns and 10 rows in the stage 2 portrait board', () => {
        expect(sorted(neighborHoles(5, tall))).toEqual([4, 10, 11]);
        expect(sorted(neighborHoles(59, tall))).toEqual([52, 53, 58]);
    });

    it('lists 152 straight runs of three on both stage 2 boards, never crossing a row edge', () => {
        const all = range(0, 59);
        for (const layout of [wide, tall]) {
            const runs = lineCandidates(all, layout);
            expect(runs).toHaveLength(152);
        }
        const runs = lineCandidates(all, wide);
        expect(runs).toContainEqual([0, 1, 2]);
        expect(runs).toContainEqual([0, 10, 20]);
        expect(runs).toContainEqual([0, 11, 22]);
        expect(runs).toContainEqual([2, 11, 20]);
        expect(runs).not.toContainEqual([8, 9, 10]);
        expect(lineCandidates(all, tall)).toContainEqual([0, 6, 12]);
        expect(lineCandidates(all, tall)).not.toContainEqual([5, 6, 7]);
    });

    it('builds combo plans from the stage 2 landscape board around its edge hole 9', () => {
        // combo roll, cluster pattern, anchor 9 (9.5/60), neighbours 0 and 0.99, then 3 kinds with clock, bomb and golden rolls
        const draws = [0.1, 0, 9.5 / 60, 0, 0.99, 0.9, 0.99, 0.99, 0.99, 0.9, 0.99, 0.99, 0.99, 0.9, 0.99, 0.99, 0.99];
        const plan = planSpawn([], seq(draws), wide);
        expect(plan).toEqual([
            { hole: 9, kind: 'mole' },
            { hole: 8, kind: 'mole' },
            { hole: 19, kind: 'mole' },
        ]);
    });

    it('builds a straight-line combo from the rows of the 10-column stage 2 board', () => {
        const plan = planSpawn([], seq([0.1, 0.3, 0]), wide);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 1, kind: 'mole' },
            { hole: 2, kind: 'mole' },
        ]);
    });
});

describe('stage 2 arrows', () => {
    it('points from the stage 2 landscape view toward the far corner and hides arrows for holes in view', () => {
        const view: View = { x: 0, y: 0, w: 1024, h: 768 };
        const arrow = arrowFor(holeCenter(59, stageLayout(LANDSCAPE, 2)), view)!;
        expect(arrow.x).toBeCloseTo(984, 9);
        expect(arrow.y).toBeCloseTo(384 + (1376 * 472) / 2528, 9);
        expect(arrow.angle).toBeCloseTo(Math.atan2(1376, 2528), 9);
        expect(arrowFor(holeCenter(0, stageLayout(LANDSCAPE, 2)), view)).toBeNull();
        expect(arrowFor(holeCenter(30, stageLayout(LANDSCAPE, 2)), { x: 1088, y: 576, w: 1024, h: 768 })).not.toBeNull();
    });

    it('points from the stage 2 portrait view toward the far bottom-right corner', () => {
        const view: View = { x: 0, y: 0, w: 768, h: 1662 };
        const arrow = arrowFor(holeCenter(59, stageLayout(portraitLayout(1662), 2)), view)!;
        expect(arrow.x).toBeCloseTo(728, 9);
        expect(arrow.y).toBeCloseTo(831 + (2209 * 344) / 1376, 9);
        expect(arrow.angle).toBeCloseTo(Math.atan2(2209, 1376), 9);
        expect(arrowFor({ x: 384, y: 831 }, { x: 0, y: 0, w: 768, h: 1662 })).toBeNull();
    });
});
