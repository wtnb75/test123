// When and where effects happen (pure; no Phaser).
import { MISS_RESULT_DELAY, SHARD_MAX, SHARD_MS } from '../params';
import { isStanding, type Block } from './blocks';
import type { State } from './state';

/** Seconds after the run ends before its result panel appears. */
export function resultDelay(result: State['result']): number {
    return result === 'hit' ? MISS_RESULT_DELAY : 0;
}

/** `age` is the time since the run ended, the same clock that opens the retry input. */
export function resultVisible(result: State['result'], age: number): boolean {
    return result !== null && age >= resultDelay(result);
}

/** How the block fragments fly; the emitter drops any beyond the cap. */
export const SHARD_EMITTER = {
    speed: { min: 60, max: 180 },
    gravityY: 600,
    lifespan: SHARD_MS,
    alpha: { start: 1, end: 0 },
    maxAliveParticles: SHARD_MAX,
    emitting: false,
};

/**
 * Calls `visit` once for every block that stood in `seen` and is gone from `blocks`, with the kind it had when it
 * stood, and brings `seen` up to date. A hard block that only cracked is still standing, so it is not reported.
 */
export function takeBroken(
    seen: Block[][],
    blocks: Block[][],
    visit: (row: number, col: number, block: Block) => void,
): void {
    for (let row = 0; row < blocks.length; row++) {
        for (let col = 0; col < blocks[row].length; col++) {
            if (!isStanding(seen[row][col]) || isStanding(blocks[row][col])) continue;
            const broken = seen[row][col];
            seen[row][col] = blocks[row][col];
            visit(row, col, broken);
        }
    }
}
