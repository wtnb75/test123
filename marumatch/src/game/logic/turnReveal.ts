import { CPU_DELAY_MS, START_REVEAL_MS } from '../params';
import { CPU, other, type Owner } from './rules';

/** The side that moves first in the next game: the other side from this game's first. */
export const nextFirst = (first: Owner): Owner => other(first);

/**
 * When the opening of a game lets play happen, in ms after the game starts: the start reveal
 * blocks the board until `revealEndMs`, and the CPU first moves only after the reveal and its wait.
 */
export const opening = (first: Owner) => ({
    /** The start reveal ends: its mark is cleared, the board is shown and the player may act. */
    revealEndMs: START_REVEAL_MS,
    /** The CPU's first move when the CPU is first; null when the player is first. */
    cpuFirstMoveMs: first === CPU ? START_REVEAL_MS + CPU_DELAY_MS : null,
});
