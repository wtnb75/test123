import { describe, expect, it } from 'vitest';
import { DEFAULT_CPU_LEVEL, levelAfterKey, parseLevel } from './level';

describe('levelAfterKey', () => {
    it('steps one strength down with Left and up with Right', () => {
        expect(levelAfterKey('normal', 'ArrowLeft')).toBe('weak');
        expect(levelAfterKey('strong', 'ArrowLeft')).toBe('normal');
        expect(levelAfterKey('weak', 'ArrowRight')).toBe('normal');
        expect(levelAfterKey('normal', 'ArrowRight')).toBe('strong');
    });

    it('stops at both ends', () => {
        expect(levelAfterKey('weak', 'ArrowLeft')).toBe('weak');
        expect(levelAfterKey('strong', 'ArrowRight')).toBe('strong');
    });

    it('changes nothing for any other key', () => {
        for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Escape', 's', 'a'])
            for (const level of ['weak', 'normal', 'strong'] as const) expect(levelAfterKey(level, key)).toBe(level);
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
        expect(parseLevel('strong')).toBe('strong');
        for (const bad of [null, 0, 'hard', '', {}]) expect(parseLevel(bad)).toBe('weak');
    });
});
