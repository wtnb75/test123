import { describe, expect, it } from 'vitest';
import { chooseCpuMove, scoreMove } from './cpu';
import { at, atOf, board, boardFrom, stateOf } from './fixtures';
import { BLACK, initialState, legalMoves, Move, WHITE } from './rules';

const place = (cell: number): Move => ({ type: 'place', at: cell });

describe('scoreMove', () => {
    it('counts the flipped stones but not the placed one', () => {
        expect(scoreMove(stateOf(board('BWW')), place(at(3, 0)))).toBe(2);
    });

    it('subtracts the stones lost by a swap', () => {
        const state = stateOf(board('.BWWB', '.B', '.B', '.W'));
        expect(scoreMove(state, { type: 'swap', from: at(1, 0), to: at(2, 0) })).toBe(-1);
    });

    it.each([
        ['top left', board('.WB'), at(0, 0)],
        ['top right', board('.....BW'), at(7, 0)],
        ['bottom left', board('', '', '', '', '', '', '', '.WB'), at(0, 7)],
        ['bottom right', board('', '', '', '', '', '', '', '.....BW'), at(7, 7)],
    ])('adds the bonus for the %s corner', (_name, cells, corner) => {
        expect(scoreMove(stateOf(cells), place(corner))).toBe(9);
    });

    it('judges the corner of a swap by where the own stone goes', () => {
        // Neither swap flips anything, so the score is the bonus alone.
        expect(scoreMove(stateOf(board('WB')), { type: 'swap', from: at(1, 0), to: at(0, 0) })).toBe(8);
        expect(scoreMove(stateOf(board('BW')), { type: 'swap', from: at(0, 0), to: at(1, 0) })).toBe(0);
    });
});

describe.each([4, 6, 8] as const)('corner bonus on a %ix%i board', (size) => {
    const corners: [string, number, number, number, number][] = [
        ['top left', 0, 0, 1, 0],
        ['top right', size - 1, 0, -1, 0],
        ['bottom left', 0, size - 1, 1, 0],
        ['bottom right', size - 1, size - 1, -1, 0],
    ];

    it.each(corners)('adds the bonus for a placement on the %s corner', (_name, x, y, sx, sy) => {
        // A white stone between the corner and the own stone so the placement flips one.
        const cells = boardFrom(size, [
            [x + sx, y + sy, WHITE],
            [x + 2 * sx, y + 2 * sy, BLACK],
        ]);
        expect(scoreMove(stateOf(cells), place(atOf(size, x, y)))).toBe(9);
        expect(scoreMove(stateOf(cells), place(atOf(size, x + sx, y + sy)))).toBe(0);
    });

    it.each(corners)('adds the bonus when a swap moves the own stone onto the %s corner', (_name, x, y, sx, sy) => {
        const cells = boardFrom(size, [
            [x, y, WHITE],
            [x + sx, y + sy, BLACK],
        ]);
        expect(scoreMove(stateOf(cells), { type: 'swap', from: atOf(size, x + sx, y + sy), to: atOf(size, x, y) })).toBe(8);
        expect(scoreMove(stateOf(cells), { type: 'swap', from: atOf(size, x, y), to: atOf(size, x + sx, y + sy) })).toBe(0);
    });

    it('does not give the bonus to an edge cell that is not a corner', () => {
        // A placement on the right edge of the second row is not a corner.
        const cells = boardFrom(size, [[size - 2, 1, WHITE], [size - 3, 1, BLACK]]);
        expect(scoreMove(stateOf(cells), place(atOf(size, size - 1, 1)))).toBe(1);
    });

    it('picks among the four opening moves with the injected random number', () => {
        const moves = legalMoves(initialState(size).board, BLACK, []);
        expect(moves).toHaveLength(4);
        expect(chooseCpuMove(initialState(size), () => 0)).toEqual(moves[0]);
        expect(chooseCpuMove(initialState(size), () => 0.99)).toEqual(moves[3]);
    });
});

describe('chooseCpuMove', () => {
    it('takes the move with the highest score', () => {
        // Placing at (3, 0) flips two stones, placing at (2, 2) flips one.
        const state = stateOf(board('BWW', '', 'BW'));
        expect(chooseCpuMove(state, () => 0.99)).toEqual(place(at(3, 0)));
    });

    it('picks among equal moves with the injected random number', () => {
        expect(chooseCpuMove(initialState(), () => 0)).toEqual(place(at(3, 2)));
        expect(chooseCpuMove(initialState(), () => 0.99)).toEqual(place(at(4, 5)));
    });

    it('still returns a move when every legal move scores below zero', () => {
        // A late position in which the only move gains less than it loses.
        const state = stateOf(
            board('BB.BBBBB', 'WWBBBBBB', 'WWWBBBBB', 'WWWBWWBW', 'WWWWBBBW', 'WWWBWWBW', 'WWWWBBBW', 'WWWWWWWW'),
            BLACK,
            [0, 8, 10, 11, 12, 13, 14, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 35, 37, 38, 40, 41, 42, 43, 44, 45, 46,
                50, 51, 52, 53, 54, 61, 62],
        );
        const only: Move = { type: 'swap', from: 1, to: 9 };
        expect(legalMoves(state.board, BLACK, state.used)).toEqual([only]);
        expect(scoreMove(state, only)).toBe(-1);
        expect(chooseCpuMove(state, () => 0)).toEqual(only);
    });

    it('uses Math.random by default', () => {
        expect(chooseCpuMove(initialState()).type).toBe('place');
    });
});
