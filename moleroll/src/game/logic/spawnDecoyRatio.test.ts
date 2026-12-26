import { describe, expect, it } from 'vitest';
import { IDENTITY } from './math';
import { pickSpawn } from './spawn';
import { SHAPE, sequence } from './testing';

function pickWithRatio(decoyRatio: number, draws: number[], catRatio = 0.2) {
    // 0.9 first: above the clock rate, so the clock lottery is not drawn.
    const { rng, calls } = sequence([0.9, ...draws]);
    const pick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, rng, { catRatio, decoyRatio }, false);
    return { pick, calls: calls() };
}

describe('pickSpawn with extreme decoy ratios', () => {
    // [clock, back, hole, cat, decoy draw]: hole choice and kind do not depend on the ratio.
    const draws = [0.59, 0, 0.1999, 0.9999];

    it('decoyRatio 0: a cat is always a plain cat, and the decoy draw is still made (five draws)', () => {
        const { pick, calls } = pickWithRatio(0, [0.59, 0, 0.1999, 0]);
        expect(pick).toMatchObject({ kind: 'cat', decoy: false });
        expect(calls).toBe(5);
    });

    it('decoyRatio 1: a cat is always a decoy (even for a draw of 0.9999), with five draws', () => {
        const { pick, calls } = pickWithRatio(1, draws);
        expect(pick).toMatchObject({ kind: 'cat', decoy: true });
        expect(calls).toBe(5);
    });

    it('the hole and kind picked are the same for ratio 0 and 1 (only the decoy flag differs)', () => {
        const zero = pickWithRatio(0, draws);
        const one = pickWithRatio(1, draws);
        expect(zero.pick?.hole.id).toBe(one.pick?.hole.id);
        expect(zero.pick?.kind).toBe(one.pick?.kind);
    });

    it('a mole is never a decoy, even at ratio 1, and takes four draws', () => {
        const { pick, calls } = pickWithRatio(1, [0.6, 0, 0.2]);
        expect(pick).toMatchObject({ kind: 'mole', decoy: false });
        expect(calls).toBe(4);
    });
});

describe('pickSpawn with a stage cat ratio', () => {
    it('catRatio decides cat or mole at the (c) draw: below it a cat, exactly it a mole', () => {
        expect(pickWithRatio(0, [0.6, 0, 0.4999, 0], 0.5).pick?.kind).toBe('cat');
        expect(pickWithRatio(0, [0.6, 0, 0.5], 0.5).pick?.kind).toBe('mole');
    });
});
