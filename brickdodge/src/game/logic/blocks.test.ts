import { describe, expect, it } from 'vitest';
import { hitBlock, isStanding, type Block } from './blocks';

const BY_CHAR: Record<string, Block> = { '.': 'empty', '#': 'normal', H: 'hard', h: 'cracked', X: 'explosive' };
const BY_BLOCK: Record<Block, string> = { empty: '.', normal: '#', hard: 'H', cracked: 'h', explosive: 'X' };

const grid = (...lines: string[]): Block[][] => lines.map((line) => Array.from(line, (ch) => BY_CHAR[ch]));
const show = (blocks: Block[][]): string => blocks.map((row) => row.map((block) => BY_BLOCK[block]).join('')).join('/');

describe('block kinds', () => {
    it('is standing for every block kind and not for a gap', () => {
        expect([isStanding('empty'), isStanding('normal')]).toEqual([false, true]);
        expect([isStanding('hard'), isStanding('cracked'), isStanding('explosive')]).toEqual([true, true, true]);
    });
});

describe('hitting a block', () => {
    it('breaks a normal block in one hit', () => {
        const blocks = grid('###');
        hitBlock(blocks, 0, 1);
        expect(show(blocks)).toBe('#.#');
    });

    it('only cracks a hard block on the first hit and breaks it on the second', () => {
        const blocks = grid('H');
        hitBlock(blocks, 0, 0);
        expect(blocks[0][0]).toBe('cracked');
        expect(isStanding(blocks[0][0])).toBe(true);
        hitBlock(blocks, 0, 0);
        expect(blocks[0][0]).toBe('empty');
    });

    it('breaks a cracked hard block in one more hit', () => {
        const blocks = grid('h');
        hitBlock(blocks, 0, 0);
        expect(blocks[0][0]).toBe('empty');
    });

    it('does nothing to a gap', () => {
        const blocks = grid('.#.');
        hitBlock(blocks, 0, 0);
        hitBlock(blocks, 0, 2);
        expect(show(blocks)).toBe('.#.');
    });

    it('breaks an explosive block and the eight cells around it, hard blocks included', () => {
        const blocks = grid('H#H', 'HXH', 'H#H', '.#.');
        hitBlock(blocks, 1, 1);
        expect(show(blocks)).toBe('.../.../.../.#.');
    });

    it('chains to an explosive block that is not next to the first one', () => {
        const blocks = grid('XX###', '##X##', '#####');
        hitBlock(blocks, 0, 0);
        // (0,0) breaks (0,1); (0,1) breaks (1,2), which is not next to (0,0); (1,2) clears rows 0..2, columns 1..3.
        expect(show(blocks)).toBe('....#/....#/#...#');
    });

    it('breaks nothing around an explosive block that stands alone in a gap', () => {
        const blocks = grid('...', '.X.', '...');
        hitBlock(blocks, 1, 1);
        expect(show(blocks)).toBe('.../.../...');
    });

    it('does not wrap around the board at the left, right, top or bottom edges', () => {
        const leftTop = grid('X##', '###', '###');
        hitBlock(leftTop, 0, 0);
        expect(show(leftTop)).toBe('..#/..#/###');
        const rightBottom = grid('###', '###', '##X');
        hitBlock(rightBottom, 2, 2);
        expect(show(rightBottom)).toBe('###/#../#..');
        const singleColumn = grid('X', '#', 'X');
        hitBlock(singleColumn, 0, 0);
        expect(show(singleColumn)).toBe('././X');
        const singleRow = grid('X#X');
        hitBlock(singleRow, 0, 0);
        expect(show(singleRow)).toBe('..X');
    });

    it('chains through a long row of adjacent explosive blocks without a repeat or a stack overflow', () => {
        const blocks = grid('.'.repeat(10), 'X'.repeat(10), '.'.repeat(10));
        hitBlock(blocks, 1, 0);
        expect(blocks.flat().filter(isStanding)).toEqual([]);
    });
});
