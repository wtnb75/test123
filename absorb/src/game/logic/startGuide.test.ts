import { describe, expect, it } from 'vitest';
import { GUIDE_PULSE_PERIOD, GUIDE_RELEASE_STOCK } from './constants';
import { guidePulse, startGuideKind } from './startGuide';

describe('startGuideKind', () => {
    it('shows how to move until the player first moves', () => {
        expect(startGuideKind('ready', false, false, 0)).toBe('move');
        expect(startGuideKind('playing', false, false, 0)).toBe('move');
        expect(startGuideKind('playing', false, true, 50)).toBe('move');
    });

    it('hides the move guide as soon as the player moves, even during ready', () => {
        expect(startGuideKind('ready', true, false, 0)).toBe('none');
        expect(startGuideKind('ready', true, false, 50)).toBe('none');
    });

    it('shows how to release once moved and stocked enough, until the first release', () => {
        expect(startGuideKind('playing', true, false, GUIDE_RELEASE_STOCK - 1)).toBe('none');
        expect(startGuideKind('playing', true, false, GUIDE_RELEASE_STOCK)).toBe('release');
        expect(startGuideKind('playing', true, false, 50)).toBe('release');
        expect(startGuideKind('playing', true, true, GUIDE_RELEASE_STOCK)).toBe('none');
    });

    it('shows nothing once there is no stock or the run is ending', () => {
        expect(startGuideKind('playing', true, false, 0)).toBe('none');
        expect(startGuideKind('ending', false, false, 10)).toBe('none');
        expect(startGuideKind('over', false, false, 10)).toBe('none');
    });
});

describe('guidePulse', () => {
    it('rises from 0 at the start to 1 at the half period and back', () => {
        expect(guidePulse(0)).toBeCloseTo(0, 6);
        expect(guidePulse(GUIDE_PULSE_PERIOD / 2)).toBeCloseTo(1, 6);
        expect(guidePulse(GUIDE_PULSE_PERIOD)).toBeCloseTo(0, 6);
        expect(guidePulse(GUIDE_PULSE_PERIOD * 0.25)).toBeCloseTo(0.5, 6);
    });
});
