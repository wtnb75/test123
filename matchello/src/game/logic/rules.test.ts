import { describe, expect, it } from 'vitest';
import { at, atOf, board, boardOf, stateOf } from './fixtures';
import {
    applyMove, changedCounts, BLACK, Board, Color, count, EMPTY, flipsFrom, flipsOf, initialState, legalMoves, Move, moveStones,
    opponent, WHITE,
} from './rules';

const sorted = (cells: number[]) => [...cells].sort((a, b) => a - b);
const swap = (from: number, to: number): Move => ({ type: 'swap', from, to });
const place = (cell: number): Move => ({ type: 'place', at: cell });
const isLegal = (cells: ReturnType<typeof board>, move: Move, used: number[] = []) =>
    legalMoves(cells, BLACK, used).some((m) => JSON.stringify(m) === JSON.stringify(move));

describe('initial position', () => {
    it('puts white on the top left and bottom right of the centre, black on the other two', () => {
        expect(initialState()).toEqual(stateOf(board('', '', '', '...WB', '...BW')));
    });

    it('offers black exactly four placements and no swap', () => {
        expect(legalMoves(initialState().board, BLACK, [])).toEqual(
            [at(3, 2), at(2, 3), at(5, 4), at(4, 5)].map(place),
        );
    });
});

describe.each([4, 6, 8] as const)('initial position on a %ix%i board', (size) => {
    const m = size / 2;

    it('centres white on the top left and bottom right, black on the other two', () => {
        const expected: Board = new Array(size * size).fill(EMPTY);
        expected[atOf(size, m - 1, m - 1)] = WHITE;
        expected[atOf(size, m - 1, m)] = BLACK;
        expected[atOf(size, m, m - 1)] = BLACK;
        expected[atOf(size, m, m)] = WHITE;
        expect(initialState(size)).toEqual(stateOf(expected));
    });

    it('offers black exactly four placements around the centre and no swap', () => {
        expect(legalMoves(initialState(size).board, BLACK, [])).toEqual(
            [
                atOf(size, m - 1, m - 2),
                atOf(size, m - 2, m - 1),
                atOf(size, m + 1, m),
                atOf(size, m, m + 1),
            ].map(place),
        );
    });
});

describe('smaller boards', () => {
    it('flips along a 6-wide row and stops at its edge', () => {
        expect(flipsFrom(boardOf(6, 'BWWW.W'), 4, BLACK)).toEqual([3, 2, 1]);
        // The black stone on the next row must not be reached across the row end.
        expect(flipsFrom(boardOf(6, 'WWWWW.', 'B.....'), 5, BLACK)).toEqual([]);
    });

    it('swaps on a 4x4 board inside its own rows and columns', () => {
        const cells = boardOf(4, 'BBW.', '..W.', '..B.', '....');
        const move = swap(atOf(4, 1, 0), atOf(4, 2, 0));
        expect(flipsOf(cells, move, BLACK)).toEqual({ gained: [atOf(4, 2, 1)], lost: [] });
        const { state } = applyMove(stateOf(cells), move);
        expect(state.board).toEqual(boardOf(4, 'BWB.', '..B.', '..B.', '....'));
        expect(state.used).toEqual([atOf(4, 1, 0), atOf(4, 2, 0)]);
    });

    it('keeps a used cell in a 6x6 swap from being swapped again', () => {
        const cells = boardOf(6, '.BBW..', '...W..', '...B..', '......', '......', '......');
        const move = swap(atOf(6, 2, 0), atOf(6, 3, 0));
        expect(legalMoves(cells, BLACK, [])).toContainEqual(move);
        expect(legalMoves(cells, BLACK, [atOf(6, 3, 0)])).not.toContainEqual(move);
    });

    it('ends a full 4x4 board after the last placement and counts the winner', () => {
        const cells = boardOf(4, 'BWW.', 'WWWW', 'WWWW', 'WWWW');
        const { state } = applyMove(stateOf(cells), place(atOf(4, 3, 0)));
        expect(state.board).not.toContain(EMPTY);
        expect(state.board).toEqual(boardOf(4, 'BBBB', 'WWWW', 'WWWW', 'WWWW'));
        expect(state.result).toBe(WHITE);
    });
});

describe('flipsFrom', () => {
    it('flips lines in all eight directions', () => {
        const cells = board(
            'B..B..B',
            '.W.W.W.',
            '..WWW..',
            'BWW.WWB',
            '..WWW..',
            '.W.W.W.',
            'B..B..B',
        );
        expect(flipsFrom(cells, at(3, 3), BLACK)).toHaveLength(16);
    });

    it('flips nothing when the line runs off the board', () => {
        expect(flipsFrom(board('WWW'), at(3, 0), BLACK)).toEqual([]);
    });

    it('flips nothing when an empty cell breaks the line', () => {
        expect(flipsFrom(board('B.W'), at(3, 0), BLACK)).toEqual([]);
    });

    it('does not wrap from one row to the next', () => {
        const cells = board('......WW', 'B');
        expect(flipsFrom(cells, at(5, 0), BLACK)).toEqual([]);
    });
});

describe('swap', () => {
    it('flips the stones sandwiched by either moved stone, judged on the same board', () => {
        const cells = board('.BWWB', '.B', '.W');
        const flips = flipsOf(cells, swap(at(1, 0), at(2, 0)), BLACK);
        expect(flips).toEqual({ gained: [at(3, 0)], lost: [at(1, 1)] });
        const { state, moved, flips: changed } = applyMove(stateOf(cells), swap(at(1, 0), at(2, 0)));
        expect(moved).toEqual(board('.WBWB', '.B', '.W'));
        expect(state.board).toEqual(board('.WBBB', '.W', '.W'));
        expect(sorted(changed)).toEqual([at(3, 0), at(1, 1)]);
    });

    it('does not let one side flip before the other is judged', () => {
        const cells = board('BW', '.W', '.BW');
        expect(flipsOf(cells, swap(0, 1), BLACK)).toEqual({ gained: [at(1, 1)], lost: [] });
        expect(applyMove(stateOf(cells), swap(0, 1)).state.board).toEqual(board('WB', '.B', '.BW'));
    });

    it('lists several swaps of one stone as right, left, down, up', () => {
        const cells = board('..B', '..W', 'BWBWB', '..W', '..B');
        const from = legalMoves(cells, BLACK, []).filter((m) => m.type === 'swap' && m.from === at(2, 2));
        expect(from).toEqual([at(3, 2), at(1, 2), at(2, 3), at(2, 1)].map((to) => swap(at(2, 2), to)));
    });

    it('keeps a swapped stone inside a sandwiched line but flips the rest of the line', () => {
        const cells = board('BWBWB');
        expect(flipsOf(cells, swap(at(2, 0), at(1, 0)), BLACK).gained).toEqual([at(3, 0)]);
        expect(applyMove(stateOf(cells), swap(at(2, 0), at(1, 0))).state.board).toEqual(board('BBWBB'));
    });

    it('is illegal when it gains nothing, even though the opponent would gain', () => {
        const cells = board('.BW', '.B', '.W');
        const move = swap(at(1, 0), at(2, 0));
        expect(flipsOf(cells, move, BLACK)).toEqual({ gained: [], lost: [at(1, 1)] });
        expect(isLegal(cells, move)).toBe(false);
    });

    it('is never offered between two stones of one colour or diagonally', () => {
        const cells = board('BBWWB', 'WBWBW');
        const moves = legalMoves(cells, BLACK, []);
        const swaps = moves.filter((m) => m.type === 'swap');
        expect(swaps.length).toBeGreaterThan(0);
        for (const m of swaps) {
            expect(cells[m.from]).toBe(BLACK);
            expect(cells[m.to]).toBe(WHITE);
            expect(Math.abs((m.from % 8) - (m.to % 8)) + Math.abs(Math.floor(m.from / 8) - Math.floor(m.to / 8))).toBe(1);
        }
    });

    it('moves only the two swapped stones before flipping', () => {
        expect(moveStones(board('BW'), swap(0, 1), BLACK)).toEqual(board('WB'));
        expect(moveStones(board('B'), place(1), WHITE)).toEqual(board('BW'));
    });
});

describe('used cells', () => {
    const cells = board('.BWWB');
    const move = swap(at(1, 0), at(2, 0));

    it('records both cells of a swap and nothing for a placement', () => {
        expect(applyMove(stateOf(cells), move).state.used).toEqual([at(1, 0), at(2, 0)]);
        expect(applyMove(stateOf(board('BW')), place(at(2, 0))).state.used).toEqual([]);
    });

    it('forbids a swap touching a used cell, for either end', () => {
        expect(isLegal(cells, move)).toBe(true);
        expect(isLegal(cells, move, [at(1, 0)])).toBe(false);
        expect(isLegal(cells, move, [at(2, 0)])).toBe(false);
    });

    it('binds the other side too', () => {
        const next = applyMove(stateOf(board('.BWWBW')), move).state;
        const swaps = legalMoves(next.board, WHITE, next.used).filter((m) => m.type === 'swap');
        expect(swaps).toEqual([swap(at(5, 0), at(4, 0))]);
        expect(legalMoves(next.board, WHITE, []).filter((m) => m.type === 'swap').length).toBeGreaterThan(1);
    });

    it('accumulates over swaps and survives placements', () => {
        const earlier = [at(6, 6), at(7, 6)];
        expect(applyMove(stateOf(cells, BLACK, earlier), move).state.used).toEqual([...earlier, at(1, 0), at(2, 0)]);
        expect(applyMove(stateOf(board('BW'), BLACK, earlier), place(at(2, 0))).state.used).toEqual(earlier);
    });

    it('does not stop a stone in a used cell from being flipped by a placement', () => {
        const state = stateOf(board('BW'), BLACK, [at(1, 0)]);
        expect(applyMove(state, place(at(2, 0))).state.board).toEqual(board('BBB'));
    });
});

describe('turns and the end of the game', () => {
    it('passes the turn to the other side', () => {
        const { state } = applyMove(initialState(), place(at(3, 2)));
        expect(state).toMatchObject({ turn: WHITE, passed: null, result: null });
    });

    it('keeps the turn and reports the pass when the other side cannot move', () => {
        // After black takes the first line, white has no move but black still has one.
        const cells = board('BW', '', 'BW');
        const { state } = applyMove(stateOf(cells), place(at(2, 0)));
        expect(state).toMatchObject({ turn: BLACK, passed: WHITE, result: null });
    });

    it('ends when neither side can move', () => {
        const { state } = applyMove(stateOf(board('BW')), place(at(2, 0)));
        expect(state).toMatchObject({ result: BLACK, passed: null });
    });

    it('ends on a full board even though a swap would still be possible', () => {
        const rows = Array.from({ length: 8 }, () => 'WWBBWWBB');
        rows[0] = 'BW.BWWBB';
        const { state } = applyMove(stateOf(board(...rows)), place(at(2, 0)));
        expect(state.board).not.toContain(EMPTY);
        expect(legalMoves(state.board, WHITE, []).length).toBeGreaterThan(0);
        expect(state.result).not.toBeNull();
        expect([count(state.board, BLACK), count(state.board, WHITE)]).toEqual([34, 30]);
        expect(state.result).toBe(BLACK);
    });

    it('reports a draw for equal stones', () => {
        // Black's placement makes three black stones against three white ones.
        const { state } = applyMove(stateOf(board('BW', '', '', '', '', 'WWW')), place(at(2, 0)));
        expect(state.result).toBe('draw');
    });

    it('reports a white win', () => {
        const { state } = applyMove(stateOf(board('BW', '', '', '', '', 'WWWW')), place(at(2, 0)));
        expect(state.result).toBe(WHITE);
    });

    it('swaps the two colours', () => {
        expect([opponent(BLACK), opponent(WHITE)]).toEqual([WHITE, BLACK]);
    });
});

describe('changedCounts', () => {
    const empty = new Array(64).fill(EMPTY);
    const withStones = (...stones: [number, Color][]) => {
        const next = [...empty] as Color[];
        for (const [cell, color] of stones) next[cell] = color;
        return next;
    };

    it('names both colours when a placed stone flips another', () => {
        const before = withStones([0, BLACK], [1, WHITE]);
        const after = withStones([0, BLACK], [1, BLACK], [2, BLACK]);
        expect(changedCounts(before, after)).toEqual([BLACK, WHITE]);
    });

    it('names only the colour that gained', () => {
        expect(changedCounts(withStones([0, BLACK]), withStones([0, BLACK], [1, WHITE]))).toEqual([WHITE]);
    });

    it('names no colour when gains and losses cancel out', () => {
        const before = withStones([0, BLACK], [1, WHITE]);
        const after = withStones([0, WHITE], [1, BLACK]);
        expect(changedCounts(before, after)).toEqual([]);
    });
});
