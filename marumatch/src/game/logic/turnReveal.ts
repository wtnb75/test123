import { CPU_DELAY_MS, START_REVEAL_MS } from '../params';
import { CPU, other, type Owner } from './rules';

/** The side that moves first in the next game: the other side from this game's first. */
export const nextFirst = (first: Owner): Owner => other(first);

/** What the opening allows `elapsed` ms after the game starts, during and after the start reveal. */
export const opening = (first: Owner, elapsed: number) => {
    const revealing = elapsed < START_REVEAL_MS;
    return {
        revealing,
        /** The board accepts the player's input once the reveal is over. */
        inputOpen: !revealing,
        cpuDue: first === CPU && elapsed >= START_REVEAL_MS + CPU_DELAY_MS,
    };
};
