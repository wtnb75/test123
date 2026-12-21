// Linked blocks (docs/spec/linked-blocks.md): two movable blocks that move, clear and thin out together.
// ASCII boards: `<>` is a horizontal lump, `^` over `v` a vertical one (see testkit).
import { describe, expect, it } from 'vitest';
import { canPush, DIRS, isLump, LINK_DELTA, pushUnit, reachableFrom, unitAt, growGrid } from './grid';
import { hasSingleBlockClear, relocateFixed } from './floor';
import { canUndo, createState, move, tapOutcome, undo } from './rules';
import { minClearLine, minClearMoves, minClearPlan } from './solve';
import {
    board, depsOf, EMPTY_ROWS, generateBlocksPlain, frozenClock, oracleMin, render, renderGrid, seeded, singleClearOracle,
} from './testkit';
import { generateBlocks, pullUnit } from './spawn';
import { takeHint } from './hint';
import { solverPlanner } from './demo';
import { PARAMS } from '../params';
import type { Dir, Grid, State } from './types';

const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;

/** Every lump cell has a partner on the board that points back at it. */
function lumpsWellFormed(grid: Grid): string | null {
    for (let y = 0; y < grid.length; y++) {
        for (let x = 0; x < grid[0].length; x++) {
            const d = LINK_DELTA[grid[y][x]];
            if (!d) continue;
            const q = grid[y + d.y]?.[x + d.x];
            const back = q === undefined ? undefined : LINK_DELTA[q];
            if (!back || back.x !== -d.x || back.y !== -d.y) return `cell ${x},${y} has no partner`;
        }
    }
    return null;
}

const hasLump = (grid: Grid): boolean => grid.flat().some(isLump);

// A horizontal lump at (1,3)-(2,3) with nothing else on the board; the character stands in `rows`.
const base = (player: string): string[] => {
    const rows = ['.....', '.....', '.....', '.<>..', '.....', '.....'];
    return rows.map((r, y) => (y === Number(player[1]) ? r.slice(0, Number(player[0])) + '@' + r.slice(Number(player[0]) + 1) : r));
};

const push = (rows: string[], dir: Dir) => {
    const s = board(rows);
    const res = move(s, dir, depsOf(1));
    return { s, res };
};

describe('pushing a lump', () => {
    it('moves both cells one step when pushed along its length (from the left)', () => {
        const { s, res } = push(['.....', '.....', '.....', '@<>..', '.....', '.....'], 'right');
        expect(res.moved).toBe(true);
        expect(render(s)[3]).toBe('.@<>.');
        expect(s.moves).toBe(19);
    });

    it('moves both cells one step when pushed along its length (from the right)', () => {
        const { s } = push(['.....', '.....', '.....', '.<>@.', '.....', '.....'], 'left');
        expect(render(s)[3]).toBe('<>@..');
    });

    it.each([1, 2])('moves both cells when pushed up from below the cell at column %i', (x) => {
        const rows = base(`${x}4`);
        const { s, res } = push(rows, 'up');
        expect(res.moved).toBe(true);
        expect(render(s)[2]).toBe('.<>..');
        expect(render(s)[3]).toBe(x === 1 ? '.@...' : '..@..');
        expect(render(s)[4]).toBe('.....');
    });

    it.each([1, 2])('moves both cells when pushed down from above the cell at column %i', (x) => {
        const { s } = push(base(`${x}2`), 'down');
        expect(render(s)[4]).toBe('.<>..');
        expect(render(s)[3]).toBe(x === 1 ? '.@...' : '..@..');
    });

    it('moves a vertical lump along its length and across it', () => {
        const rows = ['.....', '..@..', '..^..', '..v..', '.....', '.....'];
        const down = push(rows, 'down');
        expect(render(down.s).slice(1, 5)).toEqual(['.....', '..@..', '..^..', '..v..']);
        const side = push(['.....', '.....', '..^..', '.@v..', '.....', '.....'].map((r) => r), 'right');
        // the character at (1,3) pushes the lower cell (2,3) to the right: both cells follow
        expect(render(side.s).slice(2, 4)).toEqual(['...^.', '..@v.']);
    });

    it('does not move when a cell it would enter is taken (one free target is not enough)', () => {
        const { s, res } = push(['.....', '.....', '..o..', '.<>..', '.@...', '.....'], 'up');
        expect(res.moved).toBe(false);
        expect(s.moves).toBe(20);
        expect(render(s)[3]).toBe('.<>..');
    });

    it.each([
        ['a single block', '@<>o.'],
        ['a fixed block', '@<>x.'],
        ['another lump', '@<><>'],
    ])('does not move along its length when %s is next in line', (_n, row) => {
        const rows = ['.....', '.....', '.....', row, '.....', '.....'];
        const { s, res } = push(rows, 'right');
        expect(res.moved).toBe(false);
        expect(render(s)).toEqual(rows);
    });

    it('does not move into the edge of the board', () => {
        const { res } = push(['.....', '.....', '.....', '..@<>', '.....', '.....'], 'right');
        expect(res.moved).toBe(false);
    });

    it('does not drag the neighbouring lump along', () => {
        const rows = ['.....', '.....', '.....', '@<><>', '.....', '.....'];
        const { s } = push(rows, 'right');
        expect(render(s)).toEqual(rows);
    });

    it('counts the push as one move and one history entry', () => {
        const { s } = push(['.....', '.....', '.....', '@<>..', '.....', '.....'], 'right');
        expect(s.history).toHaveLength(1);
        expect(s.spent).toBe(1);
    });

    it('is undone in one step: both cells and the character come back', () => {
        const rows = ['.....', '.....', '.....', '@<>..', '.....', '.....'];
        const s = board(rows);
        move(s, 'right', depsOf(1));
        expect(canUndo(s)).toBe(true);
        expect(undo(s)).toBe(true);
        expect(render(s)).toEqual(rows);
        expect(s.moves).toBe(20);
    });

    it('leaves a lump its own unit: canPush / unitAt see both cells', () => {
        const s = board(['.....', '.....', '.....', '@<>..', '.....', '.....']);
        expect(unitAt(s.grid, 1, 3).map(key)).toEqual(['1,3', '2,3']);
        expect(unitAt(s.grid, 2, 3).map(key)).toEqual(['2,3', '1,3']);
        expect(canPush(s.grid, 1, 3, DIRS.right)).toBe(true);
        expect(canPush(s.grid, 1, 3, DIRS.up)).toBe(true);
        const blocked = board(['.....', '.....', '.....', '@<>o.', '.....', '.....']);
        expect(canPush(blocked.grid, 1, 3, DIRS.right)).toBe(false);
    });
});

describe('tapping a lump', () => {
    const tap = (rows: string[], x: number, y: number) => tapOutcome(board(rows), x, y);

    it('pushes when the tapped cell is next to the character and the lump can move', () => {
        expect(tap(['.....', '.....', '.....', '@<>..', '.....', '.....'], 1, 3)).toEqual({ kind: 'push', dir: 'right' });
        expect(tap(['.....', '.....', '.....', '.<>..', '..@..', '.....'], 2, 3)).toEqual({ kind: 'push', dir: 'up' });
    });

    it('fails on the far cell of the lump (not next to the character)', () => {
        expect(tap(['.....', '.....', '.....', '@<>..', '.....', '.....'], 2, 3).kind).toBe('fail');
    });

    it('fails when the lump cannot move', () => {
        expect(tap(['.....', '.....', '.....', '@<>o.', '.....', '.....'], 1, 3).kind).toBe('fail');
        expect(tap(['.....', '.....', '..o..', '.<>..', '.@...', '.....'], 1, 3).kind).toBe('fail');
    });
});

describe('clearing a line with a lump', () => {
    it('removes the whole lump, also the cell outside the cleared line', () => {
        const s = board(['.....', '..@..', '..^..', '..v..', 'oo.oo', '.....']);
        const res = move(s, 'down', depsOf(1));
        expect(res.clearedRows).toEqual([4]);
        expect(res.clearedCols).toEqual([]);
        expect(res.cleared.map(key).sort()).toEqual(['0,4', '1,4', '2,3', '2,4', '3,4', '4,4']);
        expect(res.cleared.find((p) => key(p) === '2,3')?.kind).toBe(4); // the cell outside the line is reported with its lump kind (its partner is below)
        expect(s.score).toBe(1);
        expect(res.recovered).toBeGreaterThan(0);
        expect([s.px, s.py]).toEqual([2, 2]);
    });

    it('gives no way back after a clear that took a lump (the history is empty)', () => {
        const s = board(['.....', '..@..', '..^..', '..v..', 'oo.oo', '.....']);
        move(s, 'down', depsOf(1));
        expect(s.history).toEqual([]);
        expect(canUndo(s)).toBe(false);
    });

    it('recovers one line of moves, plus the shortest bonus when cleared in the shortest way', () => {
        const rows = ['...o.', '...o.', '...o.', '@<>..', '...o.', '...o.'];
        const bonus = board(rows, { moves: 20, shortest: 1 });
        const res = move(bonus, 'right', depsOf(1));
        expect(res.bonus).toBe(true);
        expect(res.recovered).toBe(PARAMS.movesPerLine + PARAMS.shortestBonus);
        const plain = board(rows, { moves: 20, shortest: 0 });
        expect(move(plain, 'right', depsOf(1)).recovered).toBe(PARAMS.movesPerLine);
    });

    it('removes a horizontal lump whole when one of its cells completes a column', () => {
        const s = board(['...o.', '...o.', '...o.', '@<>..', '...o.', '...o.']);
        const res = move(s, 'right', depsOf(1));
        expect(res.clearedCols).toEqual([3]);
        expect(res.clearedRows).toEqual([]);
        expect(res.cleared.map(key).sort()).toEqual(['2,3', '3,0', '3,1', '3,2', '3,3', '3,4', '3,5']);
        expect(s.score).toBe(1);
    });

    it('keeps a lump that is entirely outside the cleared line', () => {
        const s = board(['.....', '<>@..', '..^..', '..v..', 'oo.oo', '.....']);
        const res = move(s, 'down', depsOf(1));
        expect(res.clearedRows).toEqual([4]);
        expect(s.grid[1][0]).toBe(6);
        expect(s.grid[1][1]).toBe(5);
        expect(res.cleared.some((p) => p.y === 1)).toBe(false);
    });

    it('scores one line however many cells vanish, and never completes two lines in one push', () => {
        let pushes = 0;
        let lumpPushes = 0;
        for (let seed = 1; seed <= 30; seed++) {
            const deps = { ...depsOf(seed), lumpRate: 0.5 };
            const s = createState(deps);
            const rng = seeded(seed + 1000);
            for (let i = 0; i < 150; i++) {
                s.moves = 999;
                const dir = ['up', 'down', 'left', 'right'][Math.floor(rng() * 4)] as Dir;
                const target = s.grid[s.py + DIRS[dir].y]?.[s.px + DIRS[dir].x];
                const before = s.score;
                const res = move(s, dir, deps);
                if (res.pushed) {
                    pushes++;
                    if (target !== undefined && isLump(target)) lumpPushes++;
                }
                if (res.clearedRows.length + res.clearedCols.length > 1) expect.fail(`seed ${seed}: two lines in one push`);
                if (s.score - before !== res.clearedRows.length + res.clearedCols.length) expect.fail(`seed ${seed}: score step`);
                const bad = lumpsWellFormed(s.grid);
                if (bad) expect.fail(`seed ${seed}, move ${i}: ${bad}`);
            }
        }
        expect(pushes).toBeGreaterThan(0);
        expect(lumpPushes).toBeGreaterThan(0); // the run exercised lump pushes
    });
});

describe('the hint and the demo with lumps', () => {
    it('lights the line a lump completes, and the demo plan is that push', () => {
        const s = board(['...o.', '...o.', '...o.', '@<>..', '...o.', '...o.']);
        expect(takeHint(s)).toEqual({ kind: 'used', line: { horizontal: false, index: 3 } });
        expect(solverPlanner(board(['...o.', '...o.', '...o.', '@<>..', '...o.', '...o.']))).toEqual(['right']);
    });
});

describe('playing the shortest way with lumps', () => {
    it('never completes more than one line in a push, and takes lumps away whole', () => {
        let lumpClears = 0;
        // each line clear regenerates the board (~6 ms), so keep the seed count small enough to stay well under the CI timeout
        for (let seed = 1; seed <= 30; seed++) {
            const deps = { ...depsOf(seed), lumpRate: 0.5 };
            const s = createState(deps);
            for (let round = 1; round <= 4; round++) {
                s.moves = 999;
                const plan = minClearPlan(s.grid, s.px, s.py, 60);
                if (!plan) break;
                for (const dir of plan) {
                    const res = move(s, dir, deps);
                    const lines = res.clearedRows.length + res.clearedCols.length;
                    if (lines > 1) expect.fail(`seed ${seed}: ${lines} lines in one push`);
                    if (lines === 1 && res.cleared.some((p) => isLump(p.kind))) {
                        lumpClears++;
                        // both cells of every lump that was taken are listed
                        const listed = new Set(res.cleared.map(key));
                        res.cleared.filter((p) => isLump(p.kind)).forEach((p) => {
                            const d = LINK_DELTA[p.kind];
                            if (!d || !listed.has(key({ x: p.x + d.x, y: p.y + d.y }))) expect.fail(`seed ${seed}: half a lump was cleared`);
                        });
                    }
                }
            }
        }
        expect(lumpClears).toBeGreaterThan(0);
    });
});

describe('relocating fixed blocks around lumps', () => {
    it('never moves a lump, never puts a fixed block on one and keeps the reachable cells', () => {
        let relocated = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const s = board(['.....', '.x...', '.....', '.<>x.', '.....', '@.x..']);
            const before = renderGrid(s.grid);
            const reach = reachableFrom(s.grid, s.px, s.py);
            const res = relocateFixed(s.grid, s.px, s.py, seeded(seed), new Set(), new Set());
            if (!res) continue;
            const after = renderGrid(res.grid);
            expect(after[3].slice(1, 3)).toBe('<>');
            res.moves.forEach((m) => {
                relocated++;
                expect(before[m.to.y][m.to.x]).toBe('.');
                reach.delete(key(m.from));
                reach.delete(key(m.to));
            });
            const now = reachableFrom(res.grid, s.px, s.py);
            reach.forEach((k) => expect(now.has(k)).toBe(true));
        }
        expect(relocated).toBeGreaterThan(0);
    });

    it('counts a lump as a wall when it seals the character in', () => {
        // the character at (0,5) is closed in by the lump above and the fixed block beside it
        const s = board(['.....', '.....', '.....', '.....', '<>...', '@x...']);
        const res = relocateFixed(s.grid, s.px, s.py, seeded(1), new Set(), new Set());
        expect(res).not.toBeNull();
        expect(renderGrid(res?.grid ?? s.grid)[4].slice(0, 2)).toBe('<>');
    });
});

describe('pulling a unit back (the reverse of a push)', () => {
    it('moves both cells of a lump and marks them fresh', () => {
        const s = board(['.....', '.....', '.....', '..<>.', '.....', '@....']);
        const fresh = new Set(['2,3', '3,3']);
        expect(pullUnit(s.grid, 2, 3, { x: 1, y: 0 }, fresh)).toBe(true);
        expect(renderGrid(s.grid)[3]).toBe('.<>..');
        expect([...fresh].sort()).toEqual(['1,3', '2,3']);
    });

    it('does nothing and says so when either cell would land on a block', () => {
        // pulling the lump up needs (2,2) and (3,2) free: (3,2) holds a block
        const s = board(['.....', '.....', '...o.', '..<>.', '.....', '@....']);
        const rows = renderGrid(s.grid);
        const fresh = new Set(['2,3', '3,3']);
        expect(pullUnit(s.grid, 2, 3, { x: 0, y: 1 }, fresh)).toBe(false);
        expect(renderGrid(s.grid)).toEqual(rows);
        expect(fresh.size).toBe(2);
    });

    it('is undone by pushing forward again', () => {
        const s = board(['.....', '.....', '.....', '.^...', '.v...', '@....']);
        const fresh = new Set(['1,3', '1,4']);
        const rows = renderGrid(s.grid);
        expect(pullUnit(s.grid, 1, 3, { x: 0, y: 1 }, fresh)).toBe(true); // pulled back along +y: moves up
        expect(renderGrid(s.grid)).not.toEqual(rows);
        pushUnit(s.grid, 1, 2, DIRS.down);
        expect(renderGrid(s.grid)).toEqual(rows);
    });
});

describe('thinning leftovers with lumps', () => {
    it('counts a lump as one block and removes it whole', () => {
        let lumpGone = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const s = board(['<>...', '.....', 'o....', '.....', '..o..', '..@..']);
            const res = generateBlocksPlain(s, seeded(seed), [], frozenClock);
            const removed = new Set(res.removed.map(key));
            // 3 units -> 2: exactly one unit goes, so two removed cells mean the lump and one cell the single
            expect(res.removed).toHaveLength(removed.has('0,0') ? 2 : 1);
            if (removed.has('0,0') !== removed.has('1,0')) expect.fail(`seed ${seed}: half a lump was thinned`);
            if (removed.has('0,0')) lumpGone++;
            expect(lumpsWellFormed(s.grid)).toBeNull();
        }
        expect(lumpGone).toBeGreaterThan(0);
        expect(lumpGone).toBeLessThan(40);
    });

    it('does not thin two leftover units, even when one is a lump', () => {
        const s = board(['<>...', '.....', '.....', '.....', '..o..', '..@..']);
        const res = generateBlocksPlain(s, seeded(1), [], frozenClock);
        expect(res.removed).toEqual([]);
        expect(s.grid[0][0]).toBe(6);
    });
});

describe('searching with lumps', () => {
    const colRows = ['...o.', '...o.', '...o.', '@<>..', '...o.', '...o.'];

    it('finds the one-push clear and lights its line', () => {
        const s = board(colRows);
        expect(minClearMoves(s.grid, s.px, s.py, 40)).toBe(1);
        expect(minClearPlan(s.grid, s.px, s.py, 40)).toEqual(['right']);
        expect(minClearLine(s.grid, s.px, s.py, 40)).toEqual({ horizontal: false, index: 3 });
        expect(oracleMin(colRows, 40)).toBe(1);
    });

    it('agrees with the independent oracle on generated boards that contain lumps', () => {
        let compared = 0;
        let withLump = 0;
        for (let seed = 1; seed <= 60; seed++) {
            const s = createState({ ...depsOf(seed), lumpRate: 1 });
            if (hasLump(s.grid)) withLump++;
            const mine = minClearMoves(s.grid, s.px, s.py, 40);
            if (mine === null) continue;
            compared++;
            expect(oracleMin(render(s), 40, 3000000)).toBe(mine);
        }
        expect(withLump).toBeGreaterThan(30);
        expect(compared).toBeGreaterThan(30);
    });

    it('(B) a lump that clears a line on its own is "single"; with a second block needed it is not', () => {
        const alone = board(colRows);
        expect(hasSingleBlockClear(alone.grid, alone.px, alone.py)).toBe(true);
        expect(singleClearOracle(colRows)).toBe(true);

        // column 3 also misses (3,0): the lump alone cannot fill both holes
        const rows = ['@....', '...o.', '...o.', '.<>..', '...o.', '...o.'];
        const two = board(rows);
        expect(hasSingleBlockClear(two.grid, two.px, two.py)).toBe(false);
        expect(singleClearOracle(rows)).toBe(false);
    });

    it('(B) a wall beside the lump stops it from clearing alone', () => {
        const rows = ['...o.', '...o.', '...o.', '@<>x.', '...o.', '...o.'];
        const s = board(rows);
        expect(hasSingleBlockClear(s.grid, s.px, s.py)).toBe(false);
        expect(singleClearOracle(rows)).toBe(false);
    });

    it('(B) agrees with the oracle on generated boards that contain lumps', () => {
        for (let seed = 1; seed <= 40; seed++) {
            const s = createState({ ...depsOf(seed), lumpRate: 1 });
            expect(hasSingleBlockClear(s.grid, s.px, s.py)).toBe(singleClearOracle(render(s)));
        }
    });
});

describe('generating boards with lumps', () => {
    it.each([0.2, 0.5, 1])('at rate %s every board is well formed and can be cleared', (lumpRate) => {
        let withLump = 0;
        for (let seed = 1; seed <= 60; seed++) {
            const s = createState({ ...depsOf(seed), lumpRate });
            const bad = lumpsWellFormed(s.grid);
            if (bad) expect.fail(`seed ${seed}: ${bad}`);
            if (s.grid[s.py][s.px] !== 0) expect.fail(`seed ${seed}: a block on the character`);
            if (oracleMin(render(s), 60, 3000000) === null) expect.fail(`seed ${seed}: cannot be cleared\n${render(s).join('\n')}`);
            if (hasLump(s.grid)) withLump++;
        }
        expect(withLump).toBeGreaterThan(0);
    });

    it('makes no lump at rate 0', () => {
        for (let seed = 1; seed <= 40; seed++) {
            expect(hasLump(createState({ ...depsOf(seed), lumpRate: 0 }).grid)).toBe(false);
        }
    });

    it('turns every block it places into a lump at rate 1, except the feeder (which stays single)', () => {
        let singles = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const s = createState({ ...depsOf(seed), lumpRate: 1 });
            const n = s.grid.flat().filter((c) => c === 1).length;
            if (n < 1 || n > 3) expect.fail(`seed ${seed}: ${n} single blocks at rate 1`); // the feeder, plus at most a few that had no room
            singles += n;
        }
        expect(singles).toBeGreaterThanOrEqual(40); // every board keeps at least its feeder as a single block
    });

    it('keeps boards clearable through whole runs, with leftover lumps in the way', () => {
        let leftoverLumps = 0;
        for (let seed = 1; seed <= 25; seed++) {
            const deps = { ...depsOf(seed), lumpRate: 0.5 };
            const s: State = createState(deps);
            for (let round = 1; round <= 8; round++) {
                s.moves = 999;
                const plan = minClearPlan(s.grid, s.px, s.py, 60);
                if (!plan) expect.fail(`seed ${seed}, round ${round}: no clear\n${render(s).join('\n')}`);
                if (hasLump(s.grid)) leftoverLumps++;
                if (oracleMin(render(s), 60, 3000000) === null) expect.fail(`seed ${seed}, round ${round}: oracle finds no clear`);
                for (const dir of plan) move(s, dir, deps);
                const bad = lumpsWellFormed(s.grid);
                if (bad) expect.fail(`seed ${seed}, round ${round}: ${bad}`);
            }
        }
        expect(leftoverLumps).toBeGreaterThan(20);
    });

    it('never picks a leftover lump as the feeder (the pushed block would drag its other cell)', () => {
        // a board whose only block next to the target lines is a lump: whatever is generated must stay clearable
        for (let seed = 1; seed <= 40; seed++) {
            const s = board(['.....', '<>...', '.....', '.....', '.....', '..@..']);
            generateBlocks(s, seeded(seed), [], frozenClock, [], 0.5);
            expect(oracleMin(render(s), 60, 3000000)).not.toBeNull();
        }
    });

    it('leaves the fixed blocks alone: lumps only add movable cells', () => {
        const s = board(EMPTY_ROWS);
        const before = renderGrid(s.grid);
        generateBlocks(s, seeded(3), [], frozenClock, [], 1);
        expect(renderGrid(s.grid).join('').split('x').length).toBe(before.join('').split('x').length);
    });
});

describe('the board growing with lumps on it', () => {
    it('adds a column on the right without moving or splitting lumps', () => {
        const s = board(['.....', '.....', '.....', '@<>..', '..^..', '..v<>']);
        growGrid(s.grid, 6, s.grid.length);
        expect(renderGrid(s.grid)).toEqual(['......', '......', '......', '.<>...', '..^...', '..v<>.']);
        expect(lumpsWellFormed(s.grid)).toBeNull();
    });
});
