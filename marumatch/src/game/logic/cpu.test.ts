import { describe, expect, it } from 'vitest';
import { chooseCpuMove, rateMove, rateMoveDeep } from './cpu';
import { points, stateOf } from './fixtures';
import { applyMove, CPU, legalMoves, type Move, newState, type Owner, PLAYER, type State } from './rules';

/** Linear congruential generator: the same fixed random stream for each test. */
const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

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
        const random = seeded(1);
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

describe('CPU strengths', () => {
    it('uses the random move rate of each strength', () => {
        const state = stateOf('xx. ... ...', { turn: CPU, scores: points(0, 2) });
        const moves = legalMoves(state);
        const last = moves[moves.length - 1];
        // Weak: a miss below 0.5; from 0.5 on it rates.
        expect(chooseCpuMove(state, sequence(0.49, 0.999), 'weak')).toEqual(last);
        expect(chooseCpuMove(state, sequence(0.5, 0.999), 'weak')).toEqual({ kind: 'place', at: 2 });
        // Normal: a miss below 0.2; from 0.2 on it rates.
        expect(chooseCpuMove(state, sequence(0.19, 0.999), 'normal')).toEqual(last);
        expect(chooseCpuMove(state, sequence(0.2, 0.999), 'normal')).toEqual({ kind: 'place', at: 2 });
        // Strong: never a miss, even when the random value is 0. A miss would pick the last move (place 8).
        const deepState = stateOf('.xxo.x.x.', { turn: CPU, first: CPU, scores: points(2, 1), turns: 16 });
        expect(chooseCpuMove(deepState, sequence(0, 0.999), 'strong')).toEqual({ kind: 'place', at: 6 });
    });

    it('keeps the normal choices of the fixed random stream from before the strengths', () => {
        // Recorded with the single-strength CPU: first CPU, 20 moves, CPU wins.
        const golden: Move[] = [
            { kind: 'place', at: 6 }, { kind: 'place', at: 8 }, { kind: 'place', at: 5 }, { kind: 'place', at: 2 },
            { kind: 'place', at: 7 }, { kind: 'swap', a: 7, b: 8 }, { kind: 'place', at: 0 }, { kind: 'place', at: 1 },
            { kind: 'place', at: 4 }, { kind: 'swap', a: 2, b: 5 }, { kind: 'place', at: 4 }, { kind: 'place', at: 4 },
            { kind: 'place', at: 1 }, { kind: 'place', at: 7 }, { kind: 'place', at: 6 }, { kind: 'place', at: 4 },
            { kind: 'place', at: 3 }, { kind: 'swap', a: 6, b: 7 }, { kind: 'swap', a: 3, b: 4 }, { kind: 'place', at: 8 },
        ];
        for (const level of [undefined, 'normal'] as const) {
            const random = seeded(12345);
            let state = newState(CPU);
            const played: Move[] = [];
            for (let turn = 0; turn < 40 && !state.result; turn++) {
                const move = chooseCpuMove(state, random, level);
                played.push(move);
                state = applyMove(state, move).state;
            }
            expect(played).toEqual(golden);
            expect(state.result).toBe(CPU);
        }
    });

    it('reads one move deeper for the strong strength', () => {
        // Every normal value is 10 (place 0, 4, 8); the deep value sees that place 6 leaves a better reply.
        const state = stateOf('.xxo.x.x.', { turn: CPU, first: CPU, scores: points(2, 1), turns: 16 });
        expect(rateMove(state, { kind: 'place', at: 0 })).toBe(10);
        expect(rateMove(state, { kind: 'place', at: 4 })).toBe(10);
        expect(rateMove(state, { kind: 'place', at: 6 })).toBe(0);
        expect(rateMove(state, { kind: 'place', at: 8 })).toBe(10);
        expect(rateMoveDeep(state, { kind: 'place', at: 0 })).toBe(10);
        expect(rateMoveDeep(state, { kind: 'place', at: 6 })).toBe(20);
        expect(chooseCpuMove(state, sequence(0.5, 0), 'normal')).toEqual({ kind: 'place', at: 0 });
        expect(chooseCpuMove(state, sequence(0.5, 0), 'strong')).toEqual({ kind: 'place', at: 6 });
    });

    it.each<[string, string, Partial<State>, Move, number, number]>([
        ['a winning move', 'xx. ... ...', { turn: CPU, scores: points(0, 2) }, { kind: 'place', at: 2 }, 1000, 1000],
        ['a losing move', 'oox ..o ...', { turn: CPU, scores: points(2, 0) }, { kind: 'swap', a: 2, b: 5 }, -1000, -1000],
        ['a drawing move', 'oox xxo ...', { turn: CPU, first: CPU, scores: points(2, 2) }, { kind: 'swap', a: 2, b: 5 }, 0, 0],
        ['a goal the reply can draw', 'xx. oo. ...', { turn: CPU, first: CPU, scores: points(2, 2) }, { kind: 'place', at: 2 }, 10, 10],
        ['a goal the reply cannot draw', 'xx. ... ...', { turn: CPU, first: CPU, scores: points(0, 2) }, { kind: 'place', at: 2 }, 1000, 1000],
        ['leaving a decisive threat', 'oo. ... ...', { turn: CPU, scores: points(2, 0) }, { kind: 'place', at: 8 }, -800, -1000],
        ['a move whose follow-up the reply exploits', 'oo. ... ...', { turn: CPU, scores: points(2, 0) }, { kind: 'place', at: 2 }, 0, -800],
    ])('rates %s with rateMove and rateMoveDeep', (_name, text, patch, move, normal, deep) => {
        const state = stateOf(text, patch);
        expect(rateMove(state, move)).toBe(normal);
        expect(rateMoveDeep(state, move)).toBe(deep);
    });

    it('wins more than it loses against normal over 200 seeded games with the first side swapped', () => {
        const result = { strongWins: 0, normalWins: 0, draws: 0 };
        const play = (seed: number, first: Owner, strongSide: Owner) => {
            const random = seeded(seed);
            let state = newState(first);
            for (let turn = 0; turn < 40 && !state.result; turn++) {
                const level = state.turn === strongSide ? 'strong' : 'normal';
                state = applyMove(state, chooseCpuMove(state, random, level)).state;
            }
            if (state.result === 'draw') result.draws++;
            else if (state.result === strongSide) result.strongWins++;
            else result.normalWins++;
        };
        for (let seed = 1; seed <= 100; seed++) {
            play(seed, PLAYER, PLAYER);
            play(seed, PLAYER, CPU);
        }
        expect(result.strongWins + result.normalWins + result.draws).toBe(200);
        expect(result.strongWins, JSON.stringify(result)).toBeGreaterThan(result.normalWins);
    });
});
