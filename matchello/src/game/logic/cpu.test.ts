import { describe, expect, it } from 'vitest';
import { chooseCpuMove, lookaheadScore, scoreMove } from './cpu';
import { at, atOf, board, boardFrom, boardOf, seeded, stateOf } from './fixtures';
import { applyMove, BLACK, initialState, legalMoves, Move, State, WHITE } from './rules';

const place = (cell: number): Move => ({ type: 'place', at: cell });
const swap = (from: number, to: number): Move => ({ type: 'swap', from, to });

/** A random source that returns the given values in order. */
const rolls = (...values: number[]): () => number => {
    let i = 0;
    return () => values[i++];
};

/** The chooser before the levels, to prove that normal keeps its moves and its random stream. */
const oldChoose = (state: State, random: () => number): Move => {
    let best: Move[] = [];
    let bestScore = -Infinity;
    for (const move of legalMoves(state.board, state.turn, state.used)) {
        const score = scoreMove(state, move);
        if (score > bestScore) {
            best = [];
            bestScore = score;
        }
        if (score === bestScore) best.push(move);
    }
    return best[Math.floor(random() * best.length)];
};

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

// On this 4x4 board placing at 0 scores 10 greedily but lets the reply score 9; placing at 3 scores 9 and
// the best reply scores 2, so reading the reply turns 10 into 1 and 9 into 8.
const DISJOINT_4 = () => stateOf(boardOf(4, '....', 'BBB.', '.WBB', '.WWW'), WHITE);

describe('CPU levels', () => {
    it('has weak, normal and strong, with normal as the default', () => {
        const state = DISJOINT_4();
        expect(chooseCpuMove(state, () => 0, 'normal')).toEqual(chooseCpuMove(state, () => 0));
    });

    describe('weak', () => {
        it('takes any legal move when the roll is below 0.5 and scores the moves otherwise', () => {
            const state = DISJOINT_4();
            const moves = legalMoves(state.board, state.turn, state.used);
            expect(moves).toHaveLength(7);
            expect(chooseCpuMove(state, rolls(0.49, 0.99), 'weak')).toEqual(moves[6]);
            expect(chooseCpuMove(state, rolls(0.49, 0), 'weak')).toEqual(moves[0]);
            // 0.5 is not below the rate: the roll goes to the scored pick, which takes the best move at 0.
            expect(chooseCpuMove(state, rolls(0.5, 0.99), 'weak')).toEqual(moves[0]);
            expect(chooseCpuMove(state, rolls(0.99, 0.99), 'weak')).toEqual(moves[0]);
        });

        it('picks among tied scored moves with the injected random number when the roll is not below the rate', () => {
            const state = initialState();
            expect(chooseCpuMove(state, rolls(0.5, 0), 'weak')).toEqual(chooseCpuMove(state, () => 0, 'normal'));
            expect(chooseCpuMove(state, rolls(0.5, 0.99), 'weak')).toEqual(chooseCpuMove(state, () => 0.99, 'normal'));
        });
    });

    describe('normal', () => {
        it('plays the same moves as before for the same random stream', () => {
            for (const size of [4, 8] as const) {
                const before = seeded(20261231 + size);
                const explicit = seeded(20261231 + size);
                const fallback = seeded(20261231 + size);
                let state = initialState(size);
                let plies = 0;
                while (!state.result) {
                    const expected = oldChoose(state, before);
                    expect(chooseCpuMove(state, explicit, 'normal')).toEqual(expected);
                    expect(chooseCpuMove(state, fallback)).toEqual(expected);
                    state = applyMove(state, expected).state;
                    plies++;
                }
                expect(plies).toBeGreaterThan(0);
            }
        });
    });

    describe('strong', () => {
        it('scores a move by its own value minus the best opponent reply', () => {
            const state = DISJOINT_4();
            expect(scoreMove(state, place(0))).toBe(10);
            expect(lookaheadScore(state, place(0))).toBe(1);
            expect(lookaheadScore(state, place(3))).toBe(8);
        });

        it('takes the reply-reading move over the greedy one on a 4x4 board', () => {
            const state = DISJOINT_4();
            expect(chooseCpuMove(state, () => 0, 'normal')).toEqual(place(0));
            expect(chooseCpuMove(state, () => 0, 'strong')).toEqual(place(3));
        });

        it('takes the reply-reading move over the greedy one on an 8x8 board', () => {
            const state = stateOf(boardOf(
                8, '........', '........', '..W.....', '..WWB...', '..WBBB..', '........', '........', '........',
            ), BLACK);
            expect(chooseCpuMove(state, () => 0, 'normal')).toEqual(place(9));
            expect(chooseCpuMove(state, () => 0, 'strong')).toEqual(place(33));
        });

        it('prefers a win at once over a move that scores more', () => {
            const state = stateOf(boardOf(4, 'WWWB', 'BWW.', 'BBWW', 'BBBB'), BLACK, [14, 15, 8, 12]);
            // Swapping 4 and 0 scores 12; placing at 7 ends the game with a black win.
            expect(chooseCpuMove(state, () => 0, 'normal')).toEqual(swap(4, 0));
            expect(lookaheadScore(state, place(7))).toBe(Infinity);
            expect(chooseCpuMove(state, () => 0, 'strong')).toEqual(place(7));
        });

        it('avoids a move that loses at once even when it scores high', () => {
            const state = stateOf(boardOf(4, 'BBBW', 'BBWB', 'WBBB', '.BBB'), WHITE, [10, 11, 6, 7]);
            expect(scoreMove(state, place(12))).toBe(9);
            expect(lookaheadScore(state, place(12))).toBe(-Infinity);
            expect(chooseCpuMove(state, () => 0, 'strong')).toEqual(swap(8, 4));
        });

        it('counts a draw at once as zero', () => {
            const state = stateOf(boardOf(4, 'WBBB', 'BBBW', 'WBBW', '.BBW'), WHITE);
            expect(lookaheadScore(state, place(12))).toBe(0);
            expect(chooseCpuMove(state, () => 0, 'strong')).toEqual(swap(7, 3));
        });

        it('adds no reply penalty when the opponent has to pass', () => {
            const state = stateOf(boardOf(4, 'WWWW', 'BBWB', 'BBB.', 'B.B.'), WHITE, [10, 9, 6, 2]);
            expect(lookaheadScore(state, place(11))).toBe(scoreMove(state, place(11)));
        });

        it('breaks ties with the injected random number', () => {
            const state = stateOf(boardOf(4, 'WWWW', 'BBWB', 'BBB.', 'B.B.'), WHITE, [10, 9, 6, 2]);
            expect(chooseCpuMove(state, () => 0, 'strong')).toEqual(place(11));
            expect(chooseCpuMove(state, () => 0.99, 'strong')).toEqual(place(15));
        });
    });
});
