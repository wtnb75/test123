import { describe, expect, it } from 'vitest';
import { hitBlock, type Block } from './blocks';
import { resultDelay, resultVisible, SHARD_EMITTER, takeBroken } from './effects';
import { titleOffset } from './layout';
import { accepting } from './result';
import { createState } from './state';

describe('effects', () => {
    it('shows the result of a miss 0.4 s later and of a clear at once', () => {
        expect(resultDelay('hit')).toBe(0.4);
        expect(resultDelay('clear')).toBe(0);
    });

    it('shows a miss before it opens the retry input, both timed from the miss', () => {
        expect(resultVisible('hit', 0.39)).toBe(false);
        expect([resultVisible('hit', 0.4), accepting(0.4)]).toEqual([true, false]);
        expect([resultVisible('hit', 0.6), accepting(0.6)]).toEqual([true, true]);
        expect(resultVisible('clear', 0)).toBe(true);
        expect(resultVisible(null, 10)).toBe(false);
    });

    it('keeps at most 60 block fragments on screen', () => {
        expect(SHARD_EMITTER.maxAliveParticles).toBe(60);
    });

    it('reports each newly broken block exactly once, with its kind', () => {
        const state = createState();
        const seen = createState().blocks;
        const broken: [number, number, Block][] = [];
        const visit = (row: number, col: number, block: Block) => broken.push([row, col, block]);
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([]);
        state.blocks[1][2] = 'empty';
        state.blocks[7][9] = 'empty';
        takeBroken(seen, state.blocks, visit);
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([
            [1, 2, 'normal'],
            [7, 9, 'normal'],
        ]);
    });

    it('does not report a hard block that only cracked, but reports it when it finally breaks', () => {
        const state = createState();
        state.blocks[1][2] = 'hard';
        const seen = state.blocks.map((line) => [...line]);
        const broken: [number, number, Block][] = [];
        const visit = (row: number, col: number, block: Block) => broken.push([row, col, block]);
        hitBlock(state.blocks, 1, 2);
        expect(state.blocks[1][2]).toBe('cracked');
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([]);
        hitBlock(state.blocks, 1, 2);
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([[1, 2, 'hard']]);
    });

    it('reports every block an explosion clears, once each, with the kind it had', () => {
        const state = createState();
        state.blocks = state.blocks.map((line) => line.map((): Block => 'empty'));
        state.blocks[0][0] = 'explosive';
        state.blocks[0][1] = 'hard';
        state.blocks[1][0] = 'normal';
        state.blocks[1][1] = 'cracked';
        const seen = state.blocks.map((line) => [...line]);
        hitBlock(state.blocks, 0, 0);
        const broken: [number, number, Block][] = [];
        const visit = (row: number, col: number, block: Block) => broken.push([row, col, block]);
        takeBroken(seen, state.blocks, visit);
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([
            [0, 0, 'explosive'],
            [0, 1, 'hard'],
            [1, 0, 'normal'],
            [1, 1, 'cracked'],
        ]);
    });
});

describe('title layout', () => {
    it.each([
        [960, 0],
        [1170, 105],
        [900, 0],
    ])('at height %s the column moves down %s', (height, offset) => {
        expect(titleOffset(height)).toBe(offset);
    });
});
