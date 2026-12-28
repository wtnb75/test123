// The fixed stages: their row counts and block patterns (pure; no Phaser).
import { BLOCK_BOTTOM, BLOCK_H, COLS, ROWS } from '../params';

/** Rows from top to bottom; '#' is a block and '.' is a gap. Every row is COLS wide. */
const STAGE_PATTERNS: readonly (readonly string[])[] = [
    Array.from({ length: ROWS }, () => '#'.repeat(COLS)),
    [
        '##########',
        '##..##..##',
        '##########',
        '..######..',
        '##########',
        '##..##..##',
    ],
    [
        '##########',
        '##########',
        '##..##..##',
        '##########',
        '##########',
        '..#.####..',
        '##########',
        '##########',
        '##..##..##',
        '##########',
    ],
];

export const STAGE_COUNT = STAGE_PATTERNS.length;

export function stageRows(stage: number): number {
    return STAGE_PATTERNS[stage - 1].length;
}

/** Top y of a block grid; every stage's grid ends at BLOCK_BOTTOM. */
export function blocksTop(blocks: readonly (readonly boolean[])[]): number {
    return BLOCK_BOTTOM - blocks.length * BLOCK_H;
}

export function stageTop(stage: number): number {
    return BLOCK_BOTTOM - stageRows(stage) * BLOCK_H;
}

export function stageBlocks(stage: number): boolean[][] {
    return STAGE_PATTERNS[stage - 1].map((line) => Array.from(line, (cell) => cell === '#'));
}
