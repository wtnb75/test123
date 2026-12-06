import { describe, expect, it } from 'vitest';
import { DEFAULT_CPU_LEVEL, levelAfterKey, parseLevel } from './level';

describe('levelAfterKey', () => {
    it('picks weak with Left and normal with Right', () => {
        expect(levelAfterKey('normal', 'ArrowLeft')).toBe('weak');
        expect(levelAfterKey('weak', 'ArrowRight')).toBe('normal');
    });

    it('keeps the chosen strength when the key picks the one already chosen', () => {
        expect(levelAfterKey('weak', 'ArrowLeft')).toBe('weak');
        expect(levelAfterKey('normal', 'ArrowRight')).toBe('normal');
    });

    it('changes nothing for any other key', () => {
        for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Escape', 's', 'a'])
            for (const level of ['weak', 'normal'] as const) expect(levelAfterKey(level, key)).toBe(level);
    });
});

describe('parseLevel', () => {
    it('starts at weak when nothing is stored yet', () => {
        expect(DEFAULT_CPU_LEVEL).toBe('weak');
        expect(parseLevel(undefined)).toBe('weak');
    });

    it('keeps a known strength and falls back to weak for anything else', () => {
        expect(parseLevel('weak')).toBe('weak');
        expect(parseLevel('normal')).toBe('normal');
        for (const bad of [null, 0, 'strong', '', {}]) expect(parseLevel(bad)).toBe('weak');
    });
});
