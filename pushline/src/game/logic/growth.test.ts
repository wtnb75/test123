import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { growGrid } from './grid';
import { cellAt, cellSizeOf } from './layout';
import { canUndo, createState, growStageAt, move, undo } from './rules';
import { board, depsOf } from './testkit';
import { EMPTY, MOVABLE } from './types';

// One push down completes the row (the same fixture as rules.test.ts "line clears").
const ROW_CLEAR = ['.....', '.....', '.....', '....@', '....o', 'oooo.'];

describe('盤面の広がり: when the board grows (docs/spec.md)', () => {
    it('ライン 9 本のあとに一列を消しても広がらない（5 列のまま）', () => {
        const s = board(ROW_CLEAR, { score: 8 });
        move(s, 'down', depsOf(7));
        expect(s.score).toBe(9);
        expect(s.grid[0].length).toBe(PARAMS.cols);
    });

    it('ライン 10 本目の消去で、盤面が 6 列になる（行はすべて 6 マス）', () => {
        const s = board(ROW_CLEAR, { score: 9 });
        move(s, 'down', depsOf(7));
        expect(s.score).toBe(10);
        expect(s.grid[0].length).toBe(6);
        s.grid.forEach((row) => expect(row.length).toBe(6));
    });

    it('ライン 10 本を超えても、次の段階（20 本）まで 6 × 6 のまま', () => {
        const s = board(ROW_CLEAR, { score: 15 });
        move(s, 'down', depsOf(7));
        expect(s.grid[0].length).toBe(6);
        expect(s.grid.length).toBe(6);
    });

    it('ライン 20 本目の消去で、6 列 × 7 行になる（新しい行は下に足され、すべて空き）', () => {
        const s = board(ROW_CLEAR, { score: 19 });
        growGrid(s.grid, 6, 6);
        s.grid[3][5] = 1;
        s.grid[4][5] = 1;
        s.grid[5][5] = 1;
        move(s, 'down', depsOf(7));
        expect(s.score).toBe(20);
        expect(s.grid.length).toBe(7);
        s.grid.forEach((row) => expect(row.length).toBe(6));
    });

    it('ライン 19 本のあとの消去は 6 × 6 のまま（行は増えない）', () => {
        const s = board(ROW_CLEAR, { score: 17 });
        move(s, 'down', depsOf(7));
        expect(s.score).toBe(18);
        expect(s.grid.length).toBe(6);
    });

    it('ライン 30 本目の消去で、7 列 × 7 行になる。その後は広がらない', () => {
        const s = board(ROW_CLEAR, { score: 29 });
        growGrid(s.grid, 6, 7);
        s.grid[3][5] = 1;
        s.grid[4][5] = 1;
        s.grid[5][5] = 1;
        move(s, 'down', depsOf(7));
        expect(s.score).toBe(30);
        expect(s.grid.length).toBe(7);
        s.grid.forEach((row) => expect(row.length).toBe(7));
    });

    it('7 × 7 の盤面は、ライン 40 本でも 7 × 7 のまま', () => {
        const s = board(ROW_CLEAR, { score: 39 });
        growGrid(s.grid, 7, 7);
        s.grid[3][5] = 1;
        s.grid[3][6] = 1;
        s.grid[4][5] = 1;
        s.grid[4][6] = 1;
        s.grid[5][5] = 1;
        s.grid[5][6] = 1;
        move(s, 'down', depsOf(7));
        expect(s.grid.length).toBe(7);
        expect(s.grid[0].length).toBe(7);
    });

    it('一度に段階を飛び越えても、届いた最後の段階の大きさになる', () => {
        const s = board(ROW_CLEAR, { score: 29 });
        move(s, 'down', depsOf(7));
        expect(s.grid.length).toBe(7);
        expect(s.grid[0].length).toBe(7);
    });

    it('広がったあとも、キャラクターの位置と手数は消去の規則どおりに変わる（広がりで動かない）', () => {
        const s = board(ROW_CLEAR, { score: 9 });
        const before = { px: s.px, py: s.py };
        move(s, 'down', depsOf(7));
        expect(s.px).toBe(before.px);
        expect(s.py).toBe(before.py + 1);
    });
});

describe('盤面の広がり: the grown board', () => {
    it('5 列のマスは 80 px、6 列は 66 px、7 列は 56 px（盤面は 400 × 480・396 × 396・396 × 462・392 × 392）', () => {
        expect(cellSizeOf(5)).toBe(80);
        expect(cellSizeOf(6)).toBe(66);
        expect(cellSizeOf(7)).toBe(56);
        expect(5 * cellSizeOf(5)).toBe(400);
        expect(6 * cellSizeOf(6)).toBe(396);
        expect(7 * cellSizeOf(6)).toBe(462);
        expect(7 * cellSizeOf(7)).toBe(392);
    });

    it('広がる段階の表: 10 本で 6 × 6、20 本で 6 × 7、30 本で 7 × 7（どの盤面も幅 396 以内）', () => {
        expect(PARAMS.growStages.map((st) => [st.lines, st.cols, st.rows])).toEqual([[10, 6, 6], [20, 6, 7], [30, 7, 7]]);
        PARAMS.growStages.forEach((st) => expect(st.cols * st.cellSize).toBeLessThanOrEqual(396));
        expect(growStageAt(9, PARAMS.growStages)).toBeUndefined();
        expect(growStageAt(25, PARAMS.growStages)?.rows).toBe(7);
    });

    it('7 行の盤面では 7 行目（y = 6）まで盤面で、その外は盤面の外', () => {
        const layout = { boardX: 40, boardY: 110 } as Parameters<typeof cellAt>[0];
        expect(cellAt(layout, 45, 110 + 66 * 6 + 1, 6, 7)).toEqual({ x: 0, y: 6 });
        expect(cellAt(layout, 45, 110 + 66 * 7, 6, 7)).toBeNull();
    });

    it('6 列の盤面では、タップの列は 66 px ごとに区切られ、右端の外は盤面の外になる', () => {
        const layout = { boardX: 40, boardY: 110 } as Parameters<typeof cellAt>[0];
        expect(cellAt(layout, 40 + 66 * 5 + 1, 110 + 1, 6)).toEqual({ x: 5, y: 0 });
        expect(cellAt(layout, 40 + 66 * 6, 110 + 1, 6)).toBeNull();
    });

    it('5 列の盤面のタップは、従来どおり 80 px で区切る（広がる前は変えない）', () => {
        const layout = { boardX: 40, boardY: 110 } as Parameters<typeof cellAt>[0];
        expect(cellAt(layout, 40 + 80 * 4 + 1, 110 + 1, 5)).toEqual({ x: 4, y: 0 });
        expect(cellAt(layout, 40 + 80 * 5, 110 + 1, 5)).toBeNull();
    });

    it('広がった盤面の縦は 6 行のままで、6 行目（y = 5）の外は盤面の外', () => {
        const layout = { boardX: 40, boardY: 110 } as Parameters<typeof cellAt>[0];
        expect(cellAt(layout, 45, 110 + 66 * 5 + 1, 6)).toEqual({ x: 0, y: 5 });
        expect(cellAt(layout, 45, 110 + 66 * 6, 6)).toBeNull();
    });
});

describe('盤面の広がり: undo, restart and the Title demo', () => {
    it('広がった消去のあとは戻せない（履歴が空になる）。盤面は 6 列のまま', () => {
        const s = board(ROW_CLEAR, { score: 9 });
        move(s, 'down', depsOf(7));
        expect(canUndo(s)).toBe(false);
        expect(undo(s)).toBe(false);
        expect(s.grid[0].length).toBe(6);
    });

    it('もう一度始めると（新しい盤面は）5 列・6 行で始まる', () => {
        const s = createState(depsOf(1));
        expect(s.grid[0].length).toBe(PARAMS.cols);
        expect(s.grid.length).toBe(PARAMS.rows);
    });

    it('Title のデモ（growLines が無限大）は、ライン 10 本でも広がらない', () => {
        const s = board(ROW_CLEAR, { score: 9 });
        move(s, 'down', { ...depsOf(7), growStages: [] });
        expect(s.score).toBe(10);
        expect(s.grid[0].length).toBe(PARAMS.cols);
    });
});

describe('growGrid', () => {
    it('右側に空きの列、下に空きの行を足し、行の配列は同じものを使い続ける（その場で広げる）', () => {
        const grid = [[MOVABLE, EMPTY], [EMPTY, EMPTY]];
        const firstRow = grid[0];
        growGrid(grid, 4, 3);
        expect(grid[0]).toBe(firstRow);
        expect(grid[0]).toEqual([MOVABLE, EMPTY, EMPTY, EMPTY]);
        expect(grid[1]).toEqual([EMPTY, EMPTY, EMPTY, EMPTY]);
        expect(grid[2]).toEqual([EMPTY, EMPTY, EMPTY, EMPTY]);
    });

    it('すでに指定の大きさならそのまま（何もしない）', () => {
        const grid = [[MOVABLE, EMPTY, EMPTY]];
        growGrid(grid, 3, 1);
        expect(grid).toEqual([[MOVABLE, EMPTY, EMPTY]]);
    });
});
