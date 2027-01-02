import { describe, expect, it } from 'vitest';
import { at, board, stateOf } from './fixtures';
import { acceptsInput, cpuToMove, fingerFor, fingerTiming, inSwap, resolveRelease, swapBetween } from './interaction';
import { applyMove, BLACK, initialState, legalMoves, Move, State, WHITE } from './rules';

const place: Move = { type: 'place', at: 20 };
const swap: Move = { type: 'swap', from: 1, to: 2 };
const other: Move = { type: 'swap', from: 10, to: 11 };
const moves = [place, swap, other];

describe('swapBetween / inSwap', () => {
    it('matches a pair in either order', () => {
        expect(swapBetween(moves, 1, 2)).toBe(swap);
        expect(swapBetween(moves, 2, 1)).toBe(swap);
        expect(swapBetween(moves, 1, 11)).toBeNull();
    });

    it('knows both stones of a swap', () => {
        expect([1, 2, 20, 30].map((cell) => inSwap(moves, cell))).toEqual([true, true, false, false]);
    });
});

describe('resolveRelease with a drag', () => {
    it.each([
        [1, 2],
        [2, 1],
    ])('swaps when dragged from %i to %i', (from, to) => {
        expect(resolveRelease(moves, null, from, to)).toEqual({ selected: null, move: swap });
    });

    it('only clears the selection when the pair is not legal', () => {
        expect(resolveRelease(moves, 1, 10, 20)).toEqual({ selected: null, move: null });
    });

    it('does nothing when either end is outside the board', () => {
        expect(resolveRelease(moves, 1, null, 2)).toEqual({ selected: 1, move: null });
        expect(resolveRelease(moves, 1, 2, null)).toEqual({ selected: 1, move: null });
    });
});

describe('resolveRelease with a tap', () => {
    const tap = (selected: number | null, cell: number) => resolveRelease(moves, selected, cell, cell);

    it('swaps with the selected stone', () => {
        expect(tap(1, 2)).toEqual({ selected: null, move: swap });
    });

    it('places on a legal cell, even with a stone selected', () => {
        expect(tap(null, 20)).toEqual({ selected: null, move: place });
        expect(tap(1, 20)).toEqual({ selected: null, move: place });
    });

    it('selects a stone of a swap, of either colour', () => {
        expect(tap(null, 1)).toEqual({ selected: 1, move: null });
        expect(tap(null, 2)).toEqual({ selected: 2, move: null });
    });

    it('deselects the selected stone tapped again', () => {
        expect(tap(1, 1)).toEqual({ selected: null, move: null });
    });

    it('moves the selection to a stone of another pair', () => {
        expect(tap(1, 10)).toEqual({ selected: 10, move: null });
    });

    it('clears the selection on any other cell', () => {
        expect(tap(1, 40)).toEqual({ selected: null, move: null });
    });
});

describe('acceptsInput', () => {
    type Input = Pick<State, 'turn' | 'result'>;
    const mine: Input = { turn: BLACK, result: null };

    it('accepts on the player\'s turn with nothing in the way', () => {
        expect(acceptsInput(mine, false, false)).toBe(true);
    });

    it.each<[string, Input, boolean, boolean]>([
        ['an effect is playing', mine, true, false],
        ['the rotate cover is up', mine, false, true],
        ['it is the CPU turn', { turn: WHITE, result: null }, false, false],
        ['the game is decided', { turn: BLACK, result: BLACK }, false, false],
        ['the game is drawn', { turn: BLACK, result: 'draw' }, false, false],
    ])('refuses while %s', (_name, state, busy, covered) => {
        expect(acceptsInput(state, busy, covered)).toBe(false);
    });

    it('accepts both turns in two-player mode', () => {
        expect(acceptsInput(mine, false, false, true)).toBe(true);
        expect(acceptsInput({ turn: WHITE, result: null }, false, false, true)).toBe(true);
        expect(acceptsInput({ turn: BLACK, result: BLACK }, false, false, true)).toBe(false);
        expect(acceptsInput({ turn: WHITE, result: null }, true, false, true)).toBe(false);
        expect(acceptsInput({ turn: WHITE, result: null }, false, true, true)).toBe(false);
    });
});

describe('cpuToMove', () => {
    it('lets the CPU play only White in a CPU game', () => {
        expect([cpuToMove(BLACK, false), cpuToMove(WHITE, false)]).toEqual([false, true]);
    });

    it('never lets the CPU play when two people share the device', () => {
        expect([cpuToMove(BLACK, true), cpuToMove(WHITE, true)]).toEqual([false, false]);
    });
});

describe('a two-player game', () => {
    it('lets both sides act until the result and never hands a turn to the CPU', () => {
        let state = initialState(4);
        for (let guard = 0; !state.result && guard < 100; guard++) {
            expect(cpuToMove(state.turn, true)).toBe(false);
            const moves = legalMoves(state.board, state.turn, state.used);
            const { state: next } = applyMove(state, moves[0]);
            state = next;
        }
        expect(state.result).not.toBeNull();
    });

    it('passes the turn back to the same side under the same rules as the CPU game', () => {
        const cells = board('BW', '', 'BW');
        const { state } = applyMove(stateOf(cells), { type: 'place', at: at(2, 0) });
        expect(state).toMatchObject({ turn: BLACK, passed: WHITE, result: null });
    });
});

describe('fingerFor', () => {
    const none = { swap: false, place: false };

    it('points at the first swap before any placement', () => {
        expect(fingerFor(moves, none)).toBe(swap);
    });

    it('points at the first placement once the swap was shown', () => {
        expect(fingerFor(moves, { swap: true, place: false })).toBe(place);
    });

    it('points at the placement when there is no swap', () => {
        expect(fingerFor([place], none)).toBe(place);
    });

    it('shows nothing after both were shown', () => {
        expect(fingerFor(moves, { swap: true, place: true })).toBeNull();
    });

    it('shows nothing when only a shown swap is possible', () => {
        expect(fingerFor([swap], { swap: true, place: false })).toBeNull();
    });
});

describe('fingerTiming', () => {
    it('rests at the target stone before a swap hint starts over', () => {
        expect(fingerTiming('swap', 300)).toEqual({ yoyo: false, hold: 300 });
    });

    it('waits after the round trip of a place hint', () => {
        expect(fingerTiming('place', 300)).toEqual({ yoyo: true, repeatDelay: 300 });
    });
});
