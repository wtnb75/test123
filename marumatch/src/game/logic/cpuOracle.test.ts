import { describe, expect, it } from 'vitest';
import { rateMove } from './cpu';
import { applyMove, legalMoves, newState, other, type Owner, PLAYER, CPU, type State } from './rules';

const after = (state: State) => legalMoves(state).map((move) => applyMove(state, move).state);

/** Does `side` win from `state` however the opponent answers? Looks through one last reply. */
const surelyWins = (state: State, side: Owner): boolean =>
    state.result === side || (state.lastChance && after(state).every((s) => s.result === side));

const lead = (from: State, to: State, side: Owner) =>
    (to.scores[side] - to.scores[other(side)]) - (from.scores[side] - from.scores[other(side)]);

/** The spec's value of a move, written as "who is sure to win" instead of the implementation's cases. */
const oracle = (state: State, next: State): number => {
    const me = state.turn;
    if (surelyWins(next, me)) return 1000;
    if (next.result === other(me)) return -1000;
    const own = lead(state, next, me) * 10;
    if (next.result || next.lastChance) return own;
    const threats = after(next).map((s) => (surelyWins(s, other(me)) ? 100 : lead(next, s, other(me))));
    return own - Math.max(0, ...threats) * 8;
};

describe('rateMove against an independent reading of the spec', () => {
    it('agrees on every move of positions reached in random games', () => {
        let seed = 7;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        const seen = { sureGoal: 0, drawableGoal: 0, decisiveThreat: 0, answerableThreat: 0, lastReply: 0, lost: 0 };
        for (let game = 0; game < 600; game++) {
            let state = newState(game % 2 ? PLAYER : CPU);
            while (!state.result) {
                const moves = legalMoves(state);
                if (state.lastChance) seen.lastReply++;
                for (const move of moves) {
                    const next = applyMove(state, move).state;
                    const expected = oracle(state, next);
                    if (next.lastChance) seen[expected === 1000 ? 'sureGoal' : 'drawableGoal']++;
                    if (expected <= -700 && expected > -1000) seen.decisiveThreat++;
                    if (expected === -1000) seen.lost++;
                    // The opponent can reach the goal, but the last reply can still draw.
                    if (!next.result && !next.lastChance &&
                        after(next).some((s) => s.lastChance && !surelyWins(s, s.first))) seen.answerableThreat++;
                    const actual = rateMove(state, move);
                    // `+ 0` folds -0 into 0.
                    if (actual + 0 !== expected + 0) {
                        expect.fail(`${JSON.stringify({ state, move })}: ${actual} instead of ${expected}`);
                    }
                }
                state = applyMove(state, moves[Math.floor(random() * moves.length)]).state;
            }
        }
        for (const [name, count] of Object.entries(seen)) expect(count, name).toBeGreaterThan(0);
    });
});
