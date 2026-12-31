// Seeded matches of the strong CPU against the normal one, with the two sides swapped for each seed.
import { describe, expect, it } from 'vitest';
import type { CpuLevel } from '../params';
import { chooseCpuMove } from './cpu';
import { seeded } from './fixtures';
import { applyMove, BLACK, Color, initialState, State, WHITE } from './rules';

const play = (
    size: 4 | 6 | 8,
    black: CpuLevel,
    white: CpuLevel,
    seedBlack: number,
    seedWhite: number,
): State => {
    const randoms: Record<Color, () => number> = { [BLACK]: seeded(seedBlack), [WHITE]: seeded(seedWhite) };
    let state = initialState(size);
    while (!state.result) {
        const level = state.turn === BLACK ? black : white;
        const move = chooseCpuMove(state, randoms[state.turn], level);
        state = applyMove(state, move).state;
    }
    return state;
};

/** Both sides play every seed once as Black and once as White with the same two random streams. */
const tally = (size: 4 | 6 | 8, seeds: number) => {
    const score = { strong: 0, normal: 0, draws: 0 };
    for (let s = 1; s <= seeds; s++) {
        const seedBlack = 1000 * size + 2 * s;
        const seedWhite = 1000 * size + 2 * s + 1;
        const asBlack = play(size, 'strong', 'normal', seedBlack, seedWhite).result;
        if (asBlack === BLACK) score.strong++;
        else if (asBlack === WHITE) score.normal++;
        else score.draws++;
        const asWhite = play(size, 'normal', 'strong', seedBlack, seedWhite).result;
        if (asWhite === WHITE) score.strong++;
        else if (asWhite === BLACK) score.normal++;
        else score.draws++;
    }
    return score;
};

describe.each([
    [4, 100],
    [6, 40],
    [8, 10],
] as const)('strong against normal on a %ix%i board', (size, seeds) => {
    it('wins more games than normal with the sides swapped', () => {
        const { strong, normal } = tally(size, seeds);
        expect(strong).toBeGreaterThan(normal);
    });
});
