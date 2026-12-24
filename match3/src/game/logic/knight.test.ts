// The knight stages (docs/spec/stages.md): stages 7-9 swap with the knight's positions only.
import { describe, expect, it } from 'vitest';
import {
    createBoard,
    diagonalPartners,
    findMatches,
    findMove,
    hasMove,
    isDiagonalRule,
    isKnightRule,
    knightPartners,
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
/** Only a knight swap makes a clear: (5,1) down 2 right 1 to (7,2) completes row 7. */
const knightOnly = () => stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [5, 1]]);

const stageSeven = (ctl = controlled(3)) => new Round(ctl.rng, { index: 6 });

describe('knightPartners', () => {
    it('lists the eight knight positions: down 2 right 1 first, through up 2 left 1', () => {
        expect(knightPartners(pos(3, 3), 8, 8)).toEqual(
            cells([[5, 4], [5, 2], [4, 5], [4, 1], [2, 5], [2, 1], [1, 4], [1, 2]]),
        );
    });

    it('keeps only the cells on the board', () => {
        expect(knightPartners(pos(0, 0), 8, 8)).toEqual(cells([[2, 1], [1, 2]]));
        expect(knightPartners(pos(7, 3), 8, 8)).toEqual(cells([[6, 5], [6, 1], [5, 4], [5, 2]]));
        expect(knightPartners(pos(1, 1), 3, 3)).toEqual([]);
    });

    it('is told apart from the neighbour and diagonal rules', () => {
        expect(isKnightRule(knightPartners)).toBe(true);
        expect(isKnightRule(diagonalPartners)).toBe(false);
        expect(isKnightRule(swapPartners)).toBe(false);
        expect(isDiagonalRule(knightPartners)).toBe(false);
        expect(isDiagonalRule(diagonalPartners)).toBe(true);
    });
});

describe('the knight stages swap only with knight positions', () => {
    it('refuses a neighbour swap and accepts a knight one on stage 7', () => {
        const round = stageSeven();
        setBoard(round.board, orthogonalOnly());
        expect(round.swap(pos(6, 2), pos(7, 2))).toEqual({ accepted: false });
        expect(round.moves).toBe(STAGES[6].moves);
        setBoard(round.board, knightOnly());
        expect(round.swap(pos(5, 1), pos(7, 2))).toMatchObject({ accepted: true });
        expect(round.moves).toBe(STAGES[6].moves - 1);
    });

    it('exposes the rule of its stage: 4-6 diagonal, 7-9 knight, the default neighbours', () => {
        const rule = (index: number) => new Round(seeded(1), { index }).partners;
        expect(rule(3)).toBe(diagonalPartners);
        expect(rule(4)).toBe(diagonalPartners);
        expect(rule(5)).toBe(diagonalPartners);
        expect(rule(6)).toBe(knightPartners);
        expect(rule(7)).toBe(knightPartners);
        expect(rule(8)).toBe(knightPartners);
        expect(rule(0)).toBe(swapPartners);
        expect(new Round(seeded(1)).partners).toBe(swapPartners);
    });
});

describe('hint and stuck board follow the knight rule', () => {
    const kinds = normalKinds(8, 8);

    it('finds no hint and no move where only a neighbour swap clears', () => {
        const board = orthogonalOnly();
        expect(findHint(board, kinds, knightPartners)).toBeNull();
        expect(findMove(board, knightPartners)).toBeNull();
        expect(hasMove(board, knightPartners)).toBe(false);
        expect(hasMove(board)).toBe(true);
    });

    it('finds the knight move, which the neighbour rule does not see', () => {
        const board = knightOnly();
        expect(findHint(board, kinds, knightPartners)).toEqual([pos(5, 1), pos(7, 2)]);
        expect(findMove(board, knightPartners)).toEqual([pos(5, 1), pos(7, 2)]);
        expect(findHint(board, kinds)).toBeNull();
        expect(hasMove(board)).toBe(false);
    });

    it('sees a move to the down-left too', () => {
        const board = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [5, 3]]);
        // (5,3) down-left (down 2, left 1) to (7,2) makes the row 7 run.
        expect(findHint(board, kinds, knightPartners)).toEqual([pos(5, 3), pos(7, 2)]);
    });

    it('asks for a shuffle when the turn leaves no knight move', () => {
        const ctl = controlled(3);
        const round = new Round(ctl.rng, { stages: [{ goal: 100000, moves: 5, swapPartners: knightPartners }] });
        // A neighbour move away from the cleared cells: (6,7) down to (7,7) completes row 7.
        setBoard(round.board, stamp(knightOnly(), 8, [[7, 5], [7, 6], [6, 7]]));
        // Refills that match nothing: the refilled row gets colours 0, 1, 2 (rng = colour / 6).
        ctl.next(0, 0.2, 0.4);
        const out = round.swap(pos(5, 1), pos(7, 2));
        expect(out.accepted).toBe(true);
        expect(findMatches(round.board)).toEqual([]);
        expect(hasMove(round.board)).toBe(true);
        expect(hasMove(round.board, knightPartners)).toBe(false);
        expect(out).toMatchObject({ next: 'shuffle' });
    });

    it('rearranges and builds boards that have a knight move', () => {
        for (let seed = 1; seed <= 50; seed++) {
            const made: Board = createBoard(8, 8, 6, seeded(seed), knightPartners);
            if (!hasMove(made, knightPartners)) expect.fail(`seed ${seed}: created without a knight move`);
            const round = stageSeven(controlled(seed));
            if (!hasMove(round.board, knightPartners)) expect.fail(`seed ${seed}: the stage starts stuck`);
            setBoard(round.board, orthogonalOnly());
            round.reshuffle();
            if (!hasMove(round.board, knightPartners) || findMatches(round.board).length > 0) {
                expect.fail(`seed ${seed}: bad board after a reshuffle`);
            }
        }
    });

    it('keeps the rule when a shuffle has to build the board anew', () => {
        for (let seed = 1; seed <= 50; seed++) {
            const board = uniqueBoard(8, 8);
            expect(shuffleBoard(board, 6, seeded(seed), 0, undefined, knightPartners)).toBe(true);
            if (!hasMove(board, knightPartners)) expect.fail(`seed ${seed}: rebuilt without a knight move`);
        }
    });
});

describe('input on the knight stages', () => {
    const at = (selected: InputState['selected'], cursor = selected ?? pos(3, 3)): InputState => ({
        ...initialInput(),
        selected,
        cursor,
        cursorVisible: true,
    });

    it('swaps on a tap on a knight partner and reselects on any other stone', () => {
        const state = { ...initialInput(), selected: pos(3, 3) };
        expect(tapStone(state, pos(5, 4), knightPartners).swap).toEqual([pos(3, 3), pos(5, 4)]);
        const beside = tapStone(state, pos(3, 4), knightPartners);
        expect(beside.swap).toBeUndefined();
        expect(beside.state.selected).toEqual(pos(3, 4));
    });

    it('never swaps on a swipe: it stays pending so releasing it acts as a tap', () => {
        expect(swipe(pos(3, 3), 30, 60, knightPartners)).toBe('pending');
        expect(swipe(pos(3, 3), -100, 100, knightPartners)).toBe('pending');
        expect(swipe(pos(3, 3), 0, 0, knightPartners)).toBe('pending');
    });

    it('moves the cursor with arrows while selected and swaps with Space / Enter on a knight partner', () => {
        let state = pressKey(at(pos(3, 3)), 'ArrowDown', knightPartners).state;
        expect(state.selected).toEqual(pos(3, 3));
        expect(state.cursor).toEqual(pos(4, 3));
        state = pressKey(state, 'ArrowDown', knightPartners).state;
        const moved = pressKey(state, 'ArrowRight', knightPartners);
        expect(moved.swap).toBeUndefined();
        expect(moved.state.selected).toEqual(pos(3, 3));
        expect(moved.state.cursor).toEqual(pos(5, 4));
        for (const key of [' ', 'Enter']) {
            const out = pressKey(moved.state, key, knightPartners);
            expect(out.swap).toEqual([pos(3, 3), pos(5, 4)]);
            expect(out.state.selected).toBeNull();
            expect(out.state.cursor).toEqual(pos(3, 3));
        }
    });

    it('unselects on the selected stone and reselects on a stone that is not a knight partner', () => {
        expect(pressKey(at(pos(3, 3), pos(3, 3)), ' ', knightPartners).state.selected).toBeNull();
        const out = pressKey(at(pos(3, 3), pos(3, 4)), ' ', knightPartners);
        expect(out.swap).toBeUndefined();
        expect(out.state.selected).toEqual(pos(3, 4));
    });
});
