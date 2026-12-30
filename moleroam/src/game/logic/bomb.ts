import { PARAMS } from '../params';
import { isInView, type View } from './arrow';
import { holeCenter } from './board';
import { LANDSCAPE, type Layout } from './layout';
import { popState, type Pop } from './pop';

/** What the blast of a hit bomb does (docs/spec/items.md bomb): what it clears and the score it adds. */
export interface BombSweep {
    /** Score gained from the cleared moles (`scoreMole`) and golden moles (`scoreGolden`), with no multiplier. */
    gained: number;
    /** Score after adding `gained`. */
    score: number;
    /** The pops that disappear: up moles, golden moles and cats in view. The bomb itself is not included. */
    cleared: Pop[];
}

/**
 * Hit `bomb` at `now`: every pop whose hole center is in `view` (the border counts as inside) and that is up
 * is cleared when it is a mole, a golden mole or a cat. Moles and golden moles add their fixed score (never
 * multiplied), cats add nothing. Pops off screen or still telegraphing, clocks and other bombs stay, and the
 * streak is not part of this (the caller leaves it unchanged).
 */
export const sweepBomb = (
    bomb: Pop,
    pops: readonly Pop[],
    score: number,
    now: number,
    view: View,
    layout: Layout = LANDSCAPE,
): BombSweep => {
    const cleared: Pop[] = [];
    let gained = 0;
    for (const pop of pops) {
        if (pop === bomb) continue;
        if (popState(pop, now) !== 'up') continue;
        if (pop.kind === 'clock' || pop.kind === 'bomb') continue;
        if (!isInView(holeCenter(pop.hole, layout), view)) continue;
        cleared.push(pop);
        if (pop.kind === 'mole') gained += PARAMS.scoreMole;
        else if (pop.kind === 'golden') gained += PARAMS.scoreGolden;
    }
    return { gained, score: score + gained, cleared };
};
