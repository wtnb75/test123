import { describe, expect, it } from 'vitest';
import { accuracyPercent, formatAccuracy, formatMaxCombo } from './result';

const ASCII = /^[\x20-\x7e]+$/;

describe('accuracyPercent', () => {
    it('is null when nothing was typed', () => {
        expect(accuracyPercent(0, 0)).toBeNull();
    });

    it('is 100 when every typed letter matched', () => {
        expect(accuracyPercent(1, 1)).toBe(100);
        expect(accuracyPercent(3, 3)).toBe(100);
    });

    it('floors the percentage (2 of 3 -> 66, 1 of 3 -> 33)', () => {
        expect(accuracyPercent(2, 3)).toBe(66);
        expect(accuracyPercent(1, 3)).toBe(33);
    });

    it('does not lose a point to floating point rounding (29 of 100 -> 29)', () => {
        expect(accuracyPercent(29, 100)).toBe(29);
        expect(accuracyPercent(7, 100)).toBe(7);
    });

    it('is 0 when every typed letter missed', () => {
        expect(accuracyPercent(0, 5)).toBe(0);
    });
});

describe('formatAccuracy', () => {
    it('shows -- when no letter was typed', () => {
        expect(formatAccuracy(0, 0)).toBe('ACCURACY --');
    });

    it('shows the floored percentage', () => {
        expect(formatAccuracy(2, 3)).toBe('ACCURACY 66%');
        expect(formatAccuracy(3, 3)).toBe('ACCURACY 100%');
        expect(formatAccuracy(0, 4)).toBe('ACCURACY 0%');
    });

    it('is plain ASCII and has no Japanese', () => {
        expect(formatAccuracy(0, 0)).toMatch(ASCII);
        expect(formatAccuracy(2, 3)).toMatch(ASCII);
    });
});

describe('formatMaxCombo', () => {
    it('shows the value, including 0', () => {
        expect(formatMaxCombo(0)).toBe('MAX COMBO 0');
        expect(formatMaxCombo(5)).toBe('MAX COMBO 5');
    });

    it('is plain ASCII and has no Japanese', () => {
        expect(formatMaxCombo(0)).toMatch(ASCII);
        expect(formatMaxCombo(12)).toMatch(ASCII);
    });
});
