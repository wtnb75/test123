// Compares the rules with a separately written coordinate-based version over reachable games.
import { describe, expect, it } from 'vitest';
import { chooseCpuMove, scoreMove } from './cpu';
import { seeded } from './fixtures';
import { applyMove, Board, Color, initialState, legalMoves, Move, State } from './rules';

type Grid = number[][];

const toGrid = (cells: Board): Grid => Array.from({ length: 8 }, (_, y) => cells.slice(y * 8, y * 8 + 8));
const xy = (cell: number): [number, number] => [cell % 8, Math.floor(cell / 8)];

/** Cells that the stone at (x, y) sandwiches: for every ray, look for the nearest own stone. */
const sandwiched = (grid: Grid, x: number, y: number): [number, number][] => {
    const own = grid[y][x];
    const found: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const ray: [number, number][] = [];
            for (let k = 1; k < 8; k++) ray.push([x + dx * k, y + dy * k]);
            const onBoard = ray.filter(([cx, cy]) => cx >= 0 && cx < 8 && cy >= 0 && cy < 8);
            const end = onBoard.findIndex(([cx, cy]) => grid[cy][cx] === own);
            const between = onBoard.slice(0, Math.max(end, 0));
            if (between.length > 0 && between.every(([cx, cy]) => grid[cy][cx] === 3 - own)) found.push(...between);
        }
    }
    return found;
};

/** The board after a candidate move, or null when the rules forbid it. */
const resolve = (grid: Grid, move: Move, mover: Color, used: number[]): Grid | null => {
    const next = grid.map((row) => [...row]);
    const origins: [number, number][] = [];
    if (move.type === 'place') {
        const [x, y] = xy(move.at);
        if (next[y][x] !== 0) return null;
        next[y][x] = mover;
        origins.push([x, y]);
    } else {
        const [ax, ay] = xy(move.from);
        const [bx, by] = xy(move.to);
        const adjacent = Math.abs(ax - bx) + Math.abs(ay - by) === 1;
        if (!adjacent || grid[ay][ax] !== mover || grid[by][bx] !== 3 - mover) return null;
        if (used.includes(move.from) || used.includes(move.to)) return null;
        next[ay][ax] = 3 - mover;
        next[by][bx] = mover;
        origins.push([ax, ay], [bx, by]);
    }
    const fixed = origins.map(([x, y]) => `${x},${y}`);
    const changes: [number, number, number][] = [];
    for (const [x, y] of origins) {
        for (const [cx, cy] of sandwiched(next, x, y)) {
            if (!fixed.includes(`${cx},${cy}`)) changes.push([cx, cy, next[y][x]]);
        }
    }
    if (!changes.some(([, , colour]) => colour === mover)) return null;
    for (const [x, y, colour] of changes) next[y][x] = colour;
    return next;
};

const allCandidates = (): Move[] => {
    const moves: Move[] = [];
    for (let a = 0; a < 64; a++) {
        moves.push({ type: 'place', at: a });
        for (const d of [-8, -1, 1, 8]) if (a + d >= 0 && a + d < 64) moves.push({ type: 'swap', from: a, to: a + d });
    }
    return moves;
};
const candidates = allCandidates();
const key = (m: Move) => (m.type === 'place' ? `p${m.at}` : `s${m.from}-${m.to}`);

describe('rules against an independent oracle', () => {
    it('agrees on legal moves, resulting boards, passes and endings', () => {
        const random = seeded(7);
        const seen = { swaps: 0, losses: 0, passes: 0, ends: 0, onlyNegative: 0 };
        for (let game = 0; game < 40; game++) {
            let state: State = initialState();
            let plies = 0;
            // Kept by the test itself, so that the implementation's bookkeeping is checked too.
            let turn: Color = 1;
            const used: number[] = [];
            while (!state.result) {
                expect(state.turn).toBe(turn);
                expect(state.used).toEqual(used);
                const grid = toGrid(state.board);
                const expected = candidates.filter((m) => resolve(grid, m, state.turn, state.used));
                const actual = legalMoves(state.board, state.turn, state.used);
                if (actual.map(key).sort().join() !== expected.map(key).sort().join()) {
                    expect.fail(`legal moves differ in game ${game} at ply ${plies}`);
                }
                if (actual.every((m) => scoreMove(state, m) < 0)) {
                    seen.onlyNegative++;
                    expect(actual).toContainEqual(chooseCpuMove(state, random));
                }
                // Half greedy and half random play reaches more kinds of positions.
                const move = game % 2 ? chooseCpuMove(state, random) : actual[Math.floor(random() * actual.length)];
                const outcome = applyMove(state, move);
                expect(toGrid(outcome.state.board)).toEqual(resolve(grid, move, state.turn, state.used));
                if (move.type === 'swap') {
                    seen.swaps++;
                    used.push(move.from, move.to);
                }
                const after = toGrid(outcome.state.board);
                const canMove = (side: Color) => candidates.some((m) => resolve(after, m, side, used));
                const other = (3 - turn) as Color;
                const full = after.every((row) => row.every((cell) => cell !== 0));
                const over = full || (!canMove(other) && !canMove(turn));
                const passed = !over && !canMove(other) ? other : null;
                const cells = after.flat();
                const margin = cells.filter((c) => c === 1).length - cells.filter((c) => c === 2).length;
                expect(outcome.state.passed).toBe(passed);
                expect(outcome.state.result).toBe(over ? (margin === 0 ? 'draw' : margin > 0 ? 1 : 2) : null);
                if (!over && !passed) turn = other;
                if (outcome.flips.some((c) => outcome.state.board[c] !== state.turn)) seen.losses++;
                if (outcome.state.passed) seen.passes++;
                state = outcome.state;
                plies++;
            }
            seen.ends++;
            // 60 placements and at most 32 swaps.
            expect(plies).toBeLessThanOrEqual(92);
        }
        expect(seen.ends).toBe(40);
        expect(seen.swaps).toBeGreaterThan(0);
        expect(seen.losses).toBeGreaterThan(0);
        expect(seen.passes).toBeGreaterThan(0);
        expect(seen.onlyNegative).toBeGreaterThan(0);
    });
});
