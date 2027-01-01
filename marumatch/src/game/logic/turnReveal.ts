import { CPU_DELAY_MS, START_REVEAL_MS } from '../params';
import { CPU, other, type Owner } from './rules';

/** The side that moves first in the next game: the other side from this game's first. */
export const nextFirst = (first: Owner): Owner => other(first);

/**
 * When the opening of a game lets play happen, in ms after the game starts: the start reveal
 * blocks the board until `revealEndMs`, and the CPU first moves only after the reveal and its wait.
 */
export const opening = (first: Owner, twoPlayer = false) => ({
    /** The start reveal ends: its mark is cleared, the board is shown and the first side may act. */
    revealEndMs: START_REVEAL_MS,
    /** The CPU's first move when the CPU is first in the CPU game; null when a person is first. */
    cpuFirstMoveMs: !twoPlayer && first === CPU ? START_REVEAL_MS + CPU_DELAY_MS : null,
});
