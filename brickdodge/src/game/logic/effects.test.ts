import { describe, expect, it } from 'vitest';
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

    it('reports each newly broken block exactly once', () => {
        const state = createState();
        const seen = createState().blocks;
        const broken: number[][] = [];
        const visit = (row: number, col: number) => broken.push([row, col]);
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([]);
        state.blocks[1][2] = false;
        state.blocks[7][9] = false;
        takeBroken(seen, state.blocks, visit);
        takeBroken(seen, state.blocks, visit);
        expect(broken).toEqual([
            [1, 2],
            [7, 9],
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
