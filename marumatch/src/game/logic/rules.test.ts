import { describe, expect, it } from 'vitest';
import { board, points, stateOf } from './fixtures';
import { applyMove, type Cell, CPU, isSwappable, legalMoves, LINES, newState, PLAYER, type State } from './rules';

const place = (state: State, at: number) => applyMove(state, { kind: 'place', at }).state;

describe('newState', () => {
    it('starts empty with the given side to move', () => {
        const state = newState(CPU);
        expect(state.board).toEqual(board('... ... ...'));
        expect([state.turn, state.first, state.turns, state.result]).toEqual([CPU, CPU, 0, null]);
    });
});

describe('legal moves', () => {
    it('allows swapping differing stones side by side or above each other only', () => {
        const state = stateOf('ox. xo. ...');
        expect(isSwappable(state, 0, 1)).toBe(true);
        expect(isSwappable(state, 0, 3)).toBe(true);
        expect(isSwappable(state, 0, 4)).toBe(false); // same owner, diagonal
        expect(isSwappable(state, 1, 3)).toBe(false); // diagonal
        expect(isSwappable(state, 1, 2)).toBe(false); // empty cell
    });

    it.each([
        ['diagonally', 'o.. .x. ...', 0, 4],
        ['along the other diagonal', '..o .x. ...', 2, 4],
        ['between stones of one owner', 'oo. ... ...', 0, 1],
    ])('refuses a swap %s', (_, text, a, b) => {
        expect(isSwappable(stateOf(text), a, b)).toBe(false);
    });

    it('does not wrap a swap around the end of a row', () => {
        expect(isSwappable(stateOf('..o x.. ...'), 2, 3)).toBe(false);
    });

    it('forbids undoing the previous swap until another move is made', () => {
        const start = stateOf('ox. ... ...');
        const swapped = applyMove(start, { kind: 'swap', a: 0, b: 1 }).state;
        expect(isSwappable(swapped, 0, 1)).toBe(false);
        expect(isSwappable(swapped, 1, 0)).toBe(false);
        expect(isSwappable(place(swapped, 8), 0, 1)).toBe(true);
    });

    it('lists placements and each swap once', () => {
        expect(legalMoves(stateOf('ox. ... ...'))).toEqual([
            ...[2, 3, 4, 5, 6, 7, 8].map((at) => ({ kind: 'place', at })),
            { kind: 'swap', a: 0, b: 1 },
        ]);
    });
});

describe('scoring', () => {
    it.each(LINES.map((cells) => [cells.join(','), cells]))('scores the line %s and removes it', (_, cells) => {
        const cellsNow = new Array<Cell>(9).fill(0);
        const [a, b, c] = cells as number[];
        cellsNow[a] = PLAYER;
        cellsNow[b] = PLAYER;
        const next = applyMove({ ...newState(), board: cellsNow }, { kind: 'place', at: c });
        expect(next.state.scores).toEqual(points(1, 0));
        expect(next.state.board.every((cell) => cell === 0)).toBe(true);
        expect(next.placed.filter(Boolean)).toHaveLength(3);
        expect(next.lines).toEqual([{ owner: PLAYER, cells }]);
    });

    it('scores two points for two lines that share a stone', () => {
        const next = applyMove(stateOf('.oo o.. o..'), { kind: 'place', at: 0 }).state;
        expect(next.scores).toEqual(points(2, 0));
        expect(next.board).toEqual(board('... ... ...'));
    });

    it('lists rows before columns, the order the score slots fill in', () => {
        const { lines } = applyMove(stateOf('.oo o.. o..'), { kind: 'place', at: 0 });
        expect(lines.map((line) => line.cells)).toEqual([[0, 1, 2], [0, 3, 6]]);
    });

    it('gives the opponent the point when a swap completes their line', () => {
        const next = applyMove(stateOf('xxo ..x ...'), { kind: 'swap', a: 2, b: 5 }).state;
        expect(next.scores).toEqual(points(0, 1));
        expect(next.board).toEqual(board('... ..o ...'));
    });

    it('scores both sides when one swap completes both lines', () => {
        const next = applyMove(stateOf('oox xxo ...'), { kind: 'swap', a: 2, b: 5 }).state;
        expect(next.scores).toEqual(points(1, 1));
    });

    // Every reachable board (no completed line) against a second, coordinate-based line check.
    it('matches a brute-force line count after every move, and always leaves two moves', () => {
        const own = (cells: Cell[], owner: Cell) => {
            const at = (x: number, y: number) => cells[y * 3 + x] === owner;
            let count = 0;
            for (let i = 0; i < 3; i++) {
                if (at(0, i) && at(1, i) && at(2, i)) count++;
                if (at(i, 0) && at(i, 1) && at(i, 2)) count++;
            }
            if (at(0, 0) && at(1, 1) && at(2, 2)) count++;
            if (at(2, 0) && at(1, 1) && at(0, 2)) count++;
            return count;
        };
        const seen = { boards: 0, scored: 0 };
        for (let code = 0; code < 3 ** 9; code++) {
            const cells = Array.from({ length: 9 }, (_, i) => (Math.floor(code / 3 ** i) % 3) as Cell);
            if (own(cells, PLAYER) || own(cells, CPU)) continue;
            seen.boards++;
            const state = { ...newState(), board: cells };
            const moves = legalMoves(state);
            if (moves.length < 2) expect.fail(`fewer than two moves on ${cells}`);
            for (const move of moves) {
                const { placed, state: next } = applyMove(state, move);
                const p = own(placed, PLAYER);
                const c = own(placed, CPU);
                if (p || c) seen.scored++;
                if (next.scores[PLAYER] !== p || next.scores[CPU] !== c || own(next.board, PLAYER) || own(next.board, CPU)) {
                    expect.fail(`wrong score for ${cells} ${JSON.stringify(move)}`);
                }
            }
        }
        expect(seen.boards).toBeGreaterThan(10000);
        expect(seen.scored).toBeGreaterThan(1000);
    });
});

describe('deciding the game', () => {
    for (const [name, first, second, mark, reply] of [
        ['player', PLAYER, CPU, 'o', 'x'],
        ['CPU', CPU, PLAYER, 'x', 'o'],
    ] as const) {
        describe(`when the ${name} moves first`, () => {
            const scores = (a: number, b: number) => (first === PLAYER ? points(a, b) : points(b, a));
            const due = () => place(
                stateOf(`${mark}${mark}. ${reply}${reply}. ...`, { first, turns: 8, scores: scores(2, 2) }), 2);

            it('gives the second mover one reply after the first reaches the goal', () => {
                const state = due();
                expect([state.lastChance, state.result, state.turn]).toEqual([true, null, second]);
            });

            it('is a draw when the reply also reaches the goal', () => {
                expect(place(due(), 5).result).toBe('draw');
            });

            it('is won by the first mover when the reply misses', () => {
                expect(place(due(), 8).result).toBe(first);
            });

            it('fits the reply inside the turn limit', () => {
                const late = place(stateOf(`${mark}${mark}. ... ...`, { first, turns: 38, scores: scores(2, 0) }), 2);
                expect([late.turns, late.result]).toEqual([39, null]);
                expect(place(late, 8)).toMatchObject({ turns: 40, result: first });
            });

            it('ends at once when the second mover reaches the goal', () => {
                const state = stateOf(`${reply}${reply}. ... ...`, { first, turn: second, scores: scores(0, 2) });
                expect(place(state, 2)).toMatchObject({ result: second, lastChance: false });
            });
        });
    }

    it('ends at once when the first mover hands the second the winning point', () => {
        const state = stateOf('xxo ..x ...', { scores: points(0, 2) });
        expect(applyMove(state, { kind: 'swap', a: 2, b: 5 }).state.result).toBe(CPU);
    });

    it('ends at once when the second mover hands the first the winning point', () => {
        const state = stateOf('oox ..o ...', { turn: CPU, scores: points(2, 0) });
        expect(applyMove(state, { kind: 'swap', a: 2, b: 5 }).state.result).toBe(PLAYER);
    });

    it('is a draw when both reach the goal with one move', () => {
        const state = stateOf('oox xxo ...', { scores: points(2, 2) });
        const next = applyMove(state, { kind: 'swap', a: 2, b: 5 }).state;
        expect([next.result, next.lastChance]).toEqual(['draw', false]);
    });

    it.each([
        [points(2, 1), PLAYER],
        [points(0, 1), CPU],
        [points(1, 1), 'draw'],
    ])('decides %j at the turn limit', (scores, result) => {
        expect(place(stateOf('... ... ...', { turns: 39, turn: CPU, scores }), 0).result).toBe(result);
    });

    it('goes on one turn before the limit', () => {
        expect(place(stateOf('... ... ...', { turns: 38, turn: PLAYER }), 0).result).toBeNull();
    });
});

describe('order of simultaneous diagonals', () => {
    it('lists the diagonal from the top left before the one from the top right', () => {
        const state = newState(PLAYER);
        for (const cell of [0, 2, 6, 8]) state.board[cell] = PLAYER;
        const { lines } = applyMove(state, { kind: 'place', at: 4 });
        expect(lines.map(({ cells }) => cells)).toEqual([[0, 4, 8], [2, 4, 6]]);
    });
});
