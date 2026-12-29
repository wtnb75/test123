import { describe, expect, it } from 'vitest';
import { chooseCpuMove, rateMove } from './cpu';
import { points, stateOf } from './fixtures';
import { applyMove, CPU, legalMoves, newState, type Owner, PLAYER } from './rules';

/** Returns the given values in turn, then repeats the last one. */
const sequence = (...values: number[]) => {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
};

describe('rateMove', () => {
    it('values a winning move as decided', () => {
        const state = stateOf('xx. ... ...', { turn: CPU, scores: points(0, 2) });
        expect(rateMove(state, { kind: 'place', at: 2 })).toBe(1000);
    });

    it('values handing the player the winning point as decided the other way', () => {
        const state = stateOf('oox ..o ...', { turn: CPU, scores: points(2, 0) });
        expect(rateMove(state, { kind: 'swap', a: 2, b: 5 })).toBe(-1000);
    });

    it('values a move that draws by its score gain only', () => {
        const state = stateOf('oox xxo ...', { turn: CPU, first: CPU, scores: points(2, 2) });
        expect(rateMove(state, { kind: 'swap', a: 2, b: 5 })).toBe(0);
    });

    it('treats reaching the goal first as certain when the reply cannot draw', () => {
        const state = stateOf('xx. ... ...', { turn: CPU, first: CPU, scores: points(0, 2) });
        expect(rateMove(state, { kind: 'place', at: 2 })).toBe(1000);
    });

    it('does not penalise reaching the goal first when the reply can draw', () => {
        const state = stateOf('xx. oo. ...', { turn: CPU, first: CPU, scores: points(2, 2) });
        expect(rateMove(state, { kind: 'place', at: 2 })).toBe(10);
    });

    it('penalises leaving the first mover a goal that cannot be answered', () => {
        const state = stateOf('oo. ... ...', { turn: CPU, scores: points(2, 0) });
        expect(rateMove(state, { kind: 'place', at: 8 })).toBe(-800);
        expect(rateMove(state, { kind: 'place', at: 2 })).toBe(0);
    });

    it('penalises leaving the second mover a winning move', () => {
        const state = stateOf('oo. ... ...', { turn: CPU, first: CPU, scores: points(2, 0) });
        expect(rateMove(state, { kind: 'place', at: 8 })).toBe(-800);
    });

    it('subtracts the point the opponent can get next', () => {
        const state = stateOf('oo. ... ...', { turn: CPU });
        expect(rateMove(state, { kind: 'place', at: 8 })).toBe(-8);
    });
});

describe('chooseCpuMove', () => {
    it('takes the winning move', () => {
        const state = stateOf('xx. ... ...', { turn: CPU, scores: points(0, 2) });
        expect(chooseCpuMove(state, sequence(0.5, 0.999))).toEqual({ kind: 'place', at: 2 });
    });

    it.each<Owner>([PLAYER, CPU])('blocks the winning cell when side %i moved first', (first) => {
        const state = stateOf('oo. ... ...', { turn: CPU, first, scores: points(2, 0) });
        // The highest tie value: equal ratings would pick the last move instead.
        expect(chooseCpuMove(state, sequence(0.5, 0.999))).toEqual({ kind: 'place', at: 2 });
    });

    it('picks any legal move without rating it on a miss', () => {
        const state = stateOf('xx. ... ...', { turn: CPU, scores: points(0, 2) });
        const moves = legalMoves(state);
        expect(chooseCpuMove(state, sequence(0.19, 0.999))).toEqual(moves[moves.length - 1]);
    });

    it('rates the moves from the miss rate on', () => {
        const state = stateOf('xx. ... ...', { turn: CPU, scores: points(0, 2) });
        expect(chooseCpuMove(state, sequence(0.2, 0.999))).toEqual({ kind: 'place', at: 2 });
    });

    it('breaks ties with the random value', () => {
        const state = newState(CPU);
        expect(chooseCpuMove(state, sequence(0.5, 0))).toEqual({ kind: 'place', at: 0 });
        expect(chooseCpuMove(state, sequence(0.5, 0.999))).toEqual({ kind: 'place', at: 8 });
    });

    it('finishes every seeded game against itself', () => {
        let seed = 1;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        const results = new Set<unknown>();
        for (let game = 0; game < 200; game++) {
            let state = newState(game % 2 ? PLAYER : CPU);
            for (let turn = 0; turn < 40 && !state.result; turn++) {
                state = applyMove(state, chooseCpuMove(state, random)).state;
            }
            if (!state.result) expect.fail(`game ${game} did not finish`);
            results.add(state.result);
        }
        expect(results.size).toBe(3);
    });
});
