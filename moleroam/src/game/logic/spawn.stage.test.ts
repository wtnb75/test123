import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { LANDSCAPE } from './layout';
import { planSpawn, stepSpawn } from './spawn';

/** Returns the given values in order and counts the draws. */
const seq = (...values: number[]) => {
    let i = 0;
    const rand = () => values[i++] ?? 0.99;
    return { rand, draws: () => i };
};

const rates = { friendRate: 0.4, comboRate: 0.5 };

describe('spawn rates of a stage', () => {
    it('makes a cat below the friend rate of the stage', () => {
        // one pop only (no room for a combo): hole draw, then the kind draw
        const used = [1, 2];
        expect(planSpawn(used, seq(0, 0.3).rand, LANDSCAPE, PARAMS.maxActive, [], rates)[0].kind).toBe('cat');
        expect(planSpawn(used, seq(0, 0.3).rand, LANDSCAPE, PARAMS.maxActive)[0].kind).not.toBe('cat');
    });

    it('spawns a combo below the combo rate of the stage', () => {
        // combo roll 0.3, then the cluster pattern, the anchor and two neighbours
        expect(planSpawn([], seq(0.3, 0, 0, 0, 0).rand, LANDSCAPE, PARAMS.maxActive, [], rates)).toHaveLength(PARAMS.comboSize);
        expect(planSpawn([], seq(0.3, 0).rand, LANDSCAPE, PARAMS.maxActive)).toHaveLength(1);
    });

    it('passes the rates through a spawn check, with the same number of draws', () => {
        const a = seq(0.99, 0, 0.3);
        const b = seq(0.99, 0, 0.3);
        const staged = stepSpawn(1000, 500, [], a.rand, LANDSCAPE, [], rates);
        const base = stepSpawn(1000, 500, [], b.rand);
        expect(staged.plan[0].kind).toBe('cat');
        expect(base.plan[0].kind).not.toBe('cat');
        // a cat takes no clock or golden draw
        expect(a.draws()).toBe(3);
    });
});
