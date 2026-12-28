import { describe, expect, it } from 'vitest';
import { BLOCK_BOTTOM, BLOCK_H, BLOCK_TOP, COLS, ROWS } from '../params';
import { STAGE_COUNT, stageBlocks, stageRows, stageTop } from './stages';

const pattern = (stage: number) =>
    stageBlocks(stage)
        .map((row) => row.map((cell) => (cell ? '#' : '.')).join(''))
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
        expect(blocks.every((row) => row.length === COLS && row.every(Boolean))).toBe(true);
        expect(stageTop(1)).toBe(BLOCK_TOP);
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
            expect(stageBlocks(stage).every((row) => row[4] && row[5])).toBe(true);
        }
    });
});
