import { describe, expect, it } from 'vitest';
import { BLOCK_BOTTOM, BLOCK_H, BLOCK_TOP, COLS, ROWS } from '../params';
import { isStanding, type Block } from './blocks';
import {
    STAGE_COUNT,
    stageAimRate,
    stageBallCount,
    stageBallSpeed,
    stageBlocks,
    stagePaddleColor,
    stageRows,
    stageTop,
} from './stages';

const CHARS: Record<Block, string> = { empty: '.', normal: '#', hard: 'H', cracked: 'h', explosive: 'X' };
const pattern = (stage: number) =>
    stageBlocks(stage)
        .map((row) => row.map((cell) => CHARS[cell]).join(''))
        .join('/');

describe('stages', () => {
    it('has three stages with different row counts and patterns', () => {
        expect(STAGE_COUNT).toBe(3);
        expect([1, 2, 3].map(stageRows)).toEqual([ROWS, 6, 10]);
        expect(new Set([1, 2, 3].map(pattern)).size).toBe(3);
    });

    it('keeps the first stage as the original full 10 by 8 board', () => {
        const blocks = stageBlocks(1);
        expect(blocks).toHaveLength(ROWS);
        expect(blocks.every((row) => row.length === COLS && row.every((cell) => cell === 'normal'))).toBe(true);
        expect(stageTop(1)).toBe(BLOCK_TOP);
    });

    it('puts hard and explosive blocks on stages 2 and 3 only', () => {
        const count = (stage: number, kind: Block) => stageBlocks(stage).flat().filter((cell) => cell === kind).length;
        expect([count(1, 'hard'), count(1, 'explosive')]).toEqual([0, 0]);
        expect([count(2, 'hard'), count(2, 'explosive')]).toEqual([4, 2]);
        expect([count(3, 'hard'), count(3, 'explosive')]).toEqual([8, 2]);
    });

    it('lines up the bottom of every stage at the bottom of the first', () => {
        for (const stage of [1, 2, 3]) {
            expect(stageTop(stage) + stageBlocks(stage).length * BLOCK_H).toBe(BLOCK_BOTTOM);
            expect(stageBlocks(stage).every((row) => row.length === COLS)).toBe(true);
        }
    });

    it('keeps a block under the player at the start of every stage', () => {
        // The player at x = 270 spans columns 4 and 5.
        for (const stage of [1, 2, 3]) {
            expect(stageBlocks(stage).every((row) => isStanding(row[4]) && isStanding(row[5]))).toBe(true);
        }
    });

    it('gives each stage its own aim rate', () => {
        expect([1, 2, 3].map(stageAimRate)).toEqual([0.15, 0.3, 0.55]);
    });

    it('gives each stage its own ball start count and speed', () => {
        expect([1, 2, 3].map(stageBallCount)).toEqual([1, 2, 2]);
        expect([1, 2, 3].map(stageBallSpeed)).toEqual([240, 270, 300]);
    });

    it('gives each paddle a colour of its own, away from the ball, the player and the background', () => {
        const colors = [1, 2, 3].map(stagePaddleColor);
        expect(new Set(colors).size).toBe(3);
        for (const color of colors) {
            expect([0xffeb3b, 0x00e5ff, 0xff5252, 0x14181f, 0x3b0d0d]).not.toContain(color);
        }
    });
});
