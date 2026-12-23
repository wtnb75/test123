// The diagonal stage (docs/spec/stages.md): stage 4 swaps with the diagonal neighbours only.
import { describe, expect, it } from 'vitest';
import {
    createBoard,
    diagonalPartners,
    findMatches,
    findMove,
    hasMove,
    isDiagonalRule,
    normalKinds,
    shuffleBoard,
    swapPartners,
    type Board,
} from './board';
import { findHint } from './hint';
import { initialInput, pressKey, swipe, tapStone, type InputState } from './input';
import { Round } from './round';
import { STAGES } from './stages';
import { controlled, pos, seeded, setBoard, stamp, uniqueBoard } from './testing';

const cells = (list: [number, number][]) => list.map(([r, c]) => pos(r, c));

/** Only a neighbour swap makes a clear: (6,2) down to (7,2) completes row 7. */
const orthogonalOnly = () => stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 2]]);
/** Only a diagonal swap makes a clear: (6,1) down-right to (7,2) completes row 7. */
const diagonalOnly = () => stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 1]]);

const stageFour = (ctl = controlled(3)) => new Round(ctl.rng, { index: 3 });

describe('diagonalPartners', () => {
    it('lists the four diagonal neighbours: down-right, down-left, up-left, up-right', () => {
        expect(diagonalPartners(pos(3, 3), 8, 8)).toEqual(cells([[4, 4], [4, 2], [2, 2], [2, 4]]));
    });

    it('keeps only the cells on the board', () => {
        expect(diagonalPartners(pos(0, 0), 8, 8)).toEqual(cells([[1, 1]]));
        expect(diagonalPartners(pos(7, 3), 8, 8)).toEqual(cells([[6, 2], [6, 4]]));
    });

    it('is told apart from the neighbour rule', () => {
        expect(isDiagonalRule(diagonalPartners)).toBe(true);
        expect(isDiagonalRule(swapPartners)).toBe(false);
    });
});

describe('stage 4 swaps only with diagonal neighbours', () => {
    it('refuses every neighbour swap and accepts a diagonal one', () => {
        const round = stageFour();
        setBoard(round.board, orthogonalOnly());
        expect(round.swap(pos(6, 2), pos(7, 2))).toEqual({ accepted: false });
        expect(round.moves).toBe(STAGES[3].moves);
        setBoard(round.board, diagonalOnly());
        expect(round.swap(pos(6, 1), pos(7, 2))).toMatchObject({ accepted: true });
        expect(round.moves).toBe(STAGES[3].moves - 1);
    });

    it('exposes the rule of its stage', () => {
        expect(stageFour().partners).toBe(diagonalPartners);
        expect(new Round(seeded(1)).partners).toBe(swapPartners);
    });
});

describe('hint and stuck board follow the diagonal rule', () => {
    const kinds = normalKinds(8, 8);

    it('finds no hint and no move where only a neighbour swap clears', () => {
        const board = orthogonalOnly();
        expect(findHint(board, kinds, diagonalPartners)).toBeNull();
        expect(findMove(board, diagonalPartners)).toBeNull();
        expect(hasMove(board, diagonalPartners)).toBe(false);
        expect(hasMove(board)).toBe(true);
    });

    it('finds the diagonal move, which the neighbour rule does not see', () => {
        const board = diagonalOnly();
        expect(findHint(board, kinds, diagonalPartners)).toEqual([pos(6, 1), pos(7, 2)]);
        expect(findMove(board, diagonalPartners)).toEqual([pos(6, 1), pos(7, 2)]);
        expect(findHint(board, kinds)).toBeNull();
        expect(hasMove(board)).toBe(false);
    });

    it('sees a move to the down-left too', () => {
        const board = stamp(uniqueBoard(8, 8), 9, [[7, 1], [7, 2], [6, 1]]);
        // (6,1) down-left to (7,0) makes the row 7 run.
        expect(findHint(board, kinds, diagonalPartners)).toEqual([pos(6, 1), pos(7, 0)]);
    });

    it('asks for a shuffle when the turn leaves no diagonal move', () => {
        const ctl = controlled(3);
        const round = new Round(ctl.rng, { stages: [{ goal: 100000, moves: 5, swapPartners: diagonalPartners }] });
        // A neighbour move away from the refilled columns: (6,7) down to (7,7) completes row 7.
        setBoard(round.board, stamp(diagonalOnly(), 8, [[7, 5], [7, 6], [6, 7]]));
        // Refills that match nothing: the refilled row gets colours 0, 1, 2 (rng = colour / 6).
        ctl.next(0, 0.2, 0.4);
        const out = round.swap(pos(6, 1), pos(7, 2));
        expect(out.accepted).toBe(true);
        expect(findMatches(round.board)).toEqual([]);
        expect(hasMove(round.board)).toBe(true);
        expect(hasMove(round.board, diagonalPartners)).toBe(false);
        expect(out).toMatchObject({ next: 'shuffle' });
    });

    it('rearranges and builds boards that have a diagonal move', () => {
        for (let seed = 1; seed <= 100; seed++) {
            const made: Board = createBoard(8, 8, 6, seeded(seed), diagonalPartners);
            if (!hasMove(made, diagonalPartners)) expect.fail(`seed ${seed}: created without a diagonal move`);
            const round = stageFour(controlled(seed));
            if (!hasMove(round.board, diagonalPartners)) expect.fail(`seed ${seed}: the stage starts stuck`);
            setBoard(round.board, orthogonalOnly());
            round.reshuffle();
            if (!hasMove(round.board, diagonalPartners) || findMatches(round.board).length > 0) {
                expect.fail(`seed ${seed}: bad board after a reshuffle`);
            }
        }
    });

    it('passes the rule on to the board it builds, when the default board would be stuck', () => {
        // Such seeds are rare (found by scanning): the neighbour rule accepts a board with no diagonal move.
        const seed = 84289;
        expect(hasMove(createBoard(8, 8, 6, seeded(seed)), diagonalPartners)).toBe(false);
        const rebuilt = uniqueBoard(8, 8);
        shuffleBoard(rebuilt, 6, seeded(seed), 0, undefined, diagonalPartners);
        const boards = [
            createBoard(8, 8, 6, seeded(seed), diagonalPartners),
            new Round(seeded(seed), { index: 3 }).board,
            rebuilt,
        ];
        for (const board of boards) expect(hasMove(board, diagonalPartners)).toBe(true);
    });

    it('keeps the rule when a shuffle has to build the board anew', () => {
        for (let seed = 1; seed <= 50; seed++) {
            const board = uniqueBoard(8, 8);
            expect(shuffleBoard(board, 6, seeded(seed), 0, undefined, diagonalPartners)).toBe(true);
            if (!hasMove(board, diagonalPartners)) expect.fail(`seed ${seed}: rebuilt without a diagonal move`);
        }
    });
});

describe('input on the diagonal stage', () => {
    const at = (selected: InputState['selected'], cursor = selected ?? pos(3, 3)): InputState => ({
        ...initialInput(),
        selected,
        cursor,
        cursorVisible: true,
    });

    it('swaps on a tap on a diagonal neighbour and reselects on any other stone', () => {
        const state = { ...initialInput(), selected: pos(3, 3) };
        expect(tapStone(state, pos(4, 4), diagonalPartners).swap).toEqual([pos(3, 3), pos(4, 4)]);
        const beside = tapStone(state, pos(3, 4), diagonalPartners);
        expect(beside.swap).toBeUndefined();
        expect(beside.state.selected).toEqual(pos(3, 4));
    });

    it('swipes diagonally once both axes moved far enough', () => {
        const from = pos(3, 3);
        expect(swipe(from, 18, 18, diagonalPartners)).toEqual({ to: pos(4, 4) });
        expect(swipe(from, -20, 18, diagonalPartners)).toEqual({ to: pos(4, 2) });
        expect(swipe(from, -18, -30, diagonalPartners)).toEqual({ to: pos(2, 2) });
        expect(swipe(from, 30, -18, diagonalPartners)).toEqual({ to: pos(2, 4) });
    });

    it('waits while only one axis moved (CELL x SWIPE_RATIO = 17.6 on both)', () => {
        expect(swipe(pos(3, 3), 100, 0, diagonalPartners)).toBe('pending');
        expect(swipe(pos(3, 3), 40, 17.5, diagonalPartners)).toBe('pending');
        expect(swipe(pos(3, 3), 17.6, 17.6, diagonalPartners)).toEqual({ to: pos(4, 4) });
    });

    it('swipes off the board to nowhere', () => {
        expect(swipe(pos(0, 3), 20, -20, diagonalPartners)).toEqual({ to: null });
    });

    it('moves the cursor with arrows while a stone is selected, and swaps with Space on a diagonal neighbour', () => {
        let state = at(pos(3, 3));
        state = pressKey(state, 'ArrowDown', diagonalPartners).state;
        const moved = pressKey(state, 'ArrowRight', diagonalPartners);
        expect(moved.swap).toBeUndefined();
        expect(moved.state.selected).toEqual(pos(3, 3));
        expect(moved.state.cursor).toEqual(pos(4, 4));
        for (const key of [' ', 'Enter']) {
            const out = pressKey(moved.state, key, diagonalPartners);
            expect(out.swap).toEqual([pos(3, 3), pos(4, 4)]);
            expect(out.state.selected).toBeNull();
            expect(out.state.cursor).toEqual(pos(3, 3));
        }
    });

    it('unselects on the selected stone and reselects on a stone that is not diagonal', () => {
        expect(pressKey(at(pos(3, 3)), ' ', diagonalPartners).state.selected).toBeNull();
        const out = pressKey(at(pos(3, 3), pos(3, 4)), ' ', diagonalPartners);
        expect(out.swap).toBeUndefined();
        expect(out.state.selected).toEqual(pos(3, 4));
    });

    it('selects with Space when nothing is selected, stops at the edge and unselects with Escape', () => {
        expect(pressKey(at(null, pos(2, 2)), ' ', diagonalPartners).state.selected).toEqual(pos(2, 2));
        expect(pressKey(at(pos(0, 0)), 'ArrowUp', diagonalPartners).state.cursor).toEqual(pos(0, 0));
        expect(pressKey(at(pos(3, 3), pos(4, 4)), 'Escape', diagonalPartners).state.selected).toBeNull();
    });
});
