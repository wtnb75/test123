// The fixed stages: their row counts and block patterns (pure; no Phaser).
import { BLOCK_BOTTOM, BLOCK_H, COLS, ROWS } from '../params';
import type { Block } from './blocks';

/** Rows from top to bottom; '.', '#', 'H', 'X' are a gap, a normal, a hard and an explosive block. Every row is COLS wide. */
const STAGE_PATTERNS: readonly (readonly string[])[] = [
    Array.from({ length: ROWS }, () => '#'.repeat(COLS)),
    [
        '##########',
        '##..##..##',
        '##HH##HH##',
        '..##XX##..',
        '##########',
        '##..##..##',
    ],
    [
        '##########',
        '##HH##HH##',
        '##..##..##',
        '##########',
        '####XX####',
        '..#.####..',
        '#HH####HH#',
        '##########',
        '##..##..##',
        '##########',
    ],
];

const CELLS: Record<string, Block> = { '.': 'empty', '#': 'normal', H: 'hard', X: 'explosive' };

export const STAGE_COUNT = STAGE_PATTERNS.length;

/** Chance that the paddle aims at the player, by stage. */
const STAGE_AIM_RATES = [0.15, 0.3, 0.55];

/** Paddle colour by stage, distinct from the ball, the player and the background. */
const STAGE_PADDLE_COLORS = [0xffffff, 0x00e676, 0xff4081];

/** Balls at the start of each stage, whatever time was spent in the earlier stages. */
const STAGE_BALL_COUNTS = [1, 2, 2];

/** Ball speed in px/s at the start of each stage. */
const STAGE_BALL_SPEEDS = [240, 270, 300];

export function stageAimRate(stage: number): number {
    return STAGE_AIM_RATES[stage - 1];
}

export function stageBallCount(stage: number): number {
    return STAGE_BALL_COUNTS[stage - 1];
}

export function stageBallSpeed(stage: number): number {
    return STAGE_BALL_SPEEDS[stage - 1];
}

export function stagePaddleColor(stage: number): number {
    return STAGE_PADDLE_COLORS[stage - 1];
}

export function stageRows(stage: number): number {
    return STAGE_PATTERNS[stage - 1].length;
}

/** Top y of a block grid; every stage's grid ends at BLOCK_BOTTOM. */
export function blocksTop(blocks: readonly (readonly Block[])[]): number {
    return BLOCK_BOTTOM - blocks.length * BLOCK_H;
}

export function stageTop(stage: number): number {
    return BLOCK_BOTTOM - stageRows(stage) * BLOCK_H;
}

export function stageBlocks(stage: number): Block[][] {
    return STAGE_PATTERNS[stage - 1].map((line) => Array.from(line, (cell) => CELLS[cell]));
}
