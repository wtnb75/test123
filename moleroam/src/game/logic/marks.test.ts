import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { CLOCK_COLOR, demoMark, GOLD_COLOR, HIT_COLOR, MARK_HIT, MARK_WRONG, ruleMarks, WRONG_COLOR } from './marks';
import type { Pop } from './pop';
import type { Kind } from './spawn';

const pop = (kind: Kind, spawnedAt = 0): Pop => ({ hole: 0, kind, spawnedAt });
// A pop is up from telegraphMs to telegraphMs + its lifetime; use a time inside that window.
const UP_AT = PARAMS.telegraphMs + 1;

describe('ruleMarks', () => {
    it('shows the mole as a hit (+10) and the cat as a wrong target (-20) with symbols and colours', () => {
        expect(ruleMarks()).toEqual([
            { kind: 'mole', mark: MARK_HIT, label: `+${PARAMS.scoreMole}`, color: HIT_COLOR },
            { kind: 'cat', mark: MARK_WRONG, label: `${PARAMS.scoreFriend}`, color: WRONG_COLOR },
        ]);
        expect(ruleMarks()[0].mark).toBe('✓');
        expect(ruleMarks()[1].mark).toBe('✗');
    });
});

describe('demoMark', () => {
    it('puts a hit mark and the points over an up mole', () => {
        expect(demoMark(pop('mole'), UP_AT)).toEqual({ text: `${MARK_HIT} +${PARAMS.scoreMole}`, color: HIT_COLOR });
    });

    it('puts a wrong mark and the deduction over an up cat', () => {
        expect(demoMark(pop('cat'), UP_AT)).toEqual({ text: `${MARK_WRONG} ${PARAMS.scoreFriend}`, color: WRONG_COLOR });
    });

    it('marks a golden mole with its points and a clock with its seconds', () => {
        expect(demoMark(pop('golden'), UP_AT)).toEqual({ text: `${MARK_HIT} +${PARAMS.scoreGolden}`, color: GOLD_COLOR });
        expect(demoMark(pop('clock'), UP_AT)).toEqual({
            text: `+${PARAMS.itemTimeBonusMs / 1000}s`,
            color: CLOCK_COLOR,
        });
    });

    it('marks nothing for a bomb, a telegraphing pop or a pop that is gone', () => {
        expect(demoMark(pop('bomb'), UP_AT)).toBeNull();
        expect(demoMark(pop('mole'), PARAMS.telegraphMs - 1)).toBeNull();
        expect(demoMark(pop('cat'), PARAMS.telegraphMs + PARAMS.popLifetimeMs)).toBeNull();
    });
});
