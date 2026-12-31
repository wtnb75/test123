import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CPU_LEVEL_KEY, isCpuLevel, parseCpuLevel, readCpuLevel, StorageLike, writeCpuLevel,
} from './cpuLevel';

const memory = (initial: Record<string, string> = {}) => {
    const store: Record<string, string> = { ...initial };
    const storage: StorageLike = {
        getItem: (key) => (key in store ? store[key] : null),
        setItem: (key, value) => {
            store[key] = value;
        },
    };
    return { store, storage };
};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('cpu level values', () => {
    it('accepts only weak, normal and strong', () => {
        expect(['weak', 'normal', 'strong'].map(isCpuLevel)).toEqual([true, true, true]);
        expect(['easy', 'hard', 'Normal', 1, null, undefined].map(isCpuLevel))
            .toEqual([false, false, false, false, false, false]);
    });

    it.each([
        ['weak', 'weak'],
        ['normal', 'normal'],
        ['strong', 'strong'],
        ['', 'normal'],
        ['easy', 'normal'],
        ['NORMAL', 'normal'],
        [' strong', 'normal'],
        [null, 'normal'],
    ])('reads the stored value %j as %j', (raw, expected) => {
        expect(parseCpuLevel(raw)).toBe(expected);
    });
});

describe('readCpuLevel / writeCpuLevel', () => {
    it('saves and reads back each level', () => {
        const { store, storage } = memory();
        for (const level of ['weak', 'normal', 'strong'] as const) {
            writeCpuLevel(level, storage);
            expect(store[CPU_LEVEL_KEY]).toBe(level);
            expect(readCpuLevel(storage)).toBe(level);
        }
    });

    it('uses normal when nothing is stored', () => {
        expect(readCpuLevel(memory().storage)).toBe('normal');
    });

    it('uses normal when the stored value is corrupt', () => {
        expect(readCpuLevel(memory({ [CPU_LEVEL_KEY]: 'god' }).storage)).toBe('normal');
        expect(readCpuLevel(memory({ [CPU_LEVEL_KEY]: '2' }).storage)).toBe('normal');
    });

    it('uses normal when there is no storage at all', () => {
        expect(readCpuLevel(null)).toBe('normal');
    });

    it('uses normal and ignores the write when storage throws', () => {
        const broken: StorageLike = {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('denied');
            },
        };
        expect(readCpuLevel(broken)).toBe('normal');
        expect(() => writeCpuLevel('strong', broken)).not.toThrow();
    });

    it('reads and writes the browser storage by default', () => {
        const { store, storage } = memory();
        vi.stubGlobal('localStorage', storage);
        writeCpuLevel('strong');
        expect(store[CPU_LEVEL_KEY]).toBe('strong');
        expect(readCpuLevel()).toBe('strong');
    });

    it('uses normal when the browser has no localStorage', () => {
        vi.stubGlobal('localStorage', undefined);
        expect(readCpuLevel()).toBe('normal');
        expect(() => writeCpuLevel('weak')).not.toThrow();
    });
});
