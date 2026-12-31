import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CPU_LEVEL_STORAGE_KEY, CPU_LEVELS, DEFAULT_CPU_LEVEL, isCpuLevel, parseCpuLevel, readCpuLevel, StorageLike, writeCpuLevel,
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

describe('CPU level values', () => {
    it('accepts only weak, normal and strong', () => {
        expect(['weak', 'normal', 'strong'].map(isCpuLevel)).toEqual([true, true, true]);
        expect(['', 'easy', 'WEAK', '0', null, undefined, 2].map(isCpuLevel)).toEqual([false, false, false, false, false, false, false]);
    });

    it.each([
        ['weak', 'weak'],
        ['normal', 'normal'],
        ['strong', 'strong'],
        ['WEAK', 'normal'],
        [' easy', 'normal'],
        ['', 'normal'],
        ['null', 'normal'],
        [null, 'normal'],
    ])('reads the stored value %j as %s', (raw, expected) => {
        expect(parseCpuLevel(raw)).toBe(expected);
    });

    it('lists the strengths from weak to strong with normal as the default', () => {
        expect(CPU_LEVELS).toEqual(['weak', 'normal', 'strong']);
        expect(DEFAULT_CPU_LEVEL).toBe('normal');
    });
});

describe('readCpuLevel / writeCpuLevel', () => {
    it('saves and reads back each level', () => {
        const { store, storage } = memory();
        for (const level of CPU_LEVELS) {
            writeCpuLevel(level, storage);
            expect(store[CPU_LEVEL_STORAGE_KEY]).toBe(level);
            expect(readCpuLevel(storage)).toBe(level);
        }
    });

    it('uses normal when nothing is stored', () => {
        expect(readCpuLevel(memory().storage)).toBe('normal');
    });

    it('uses normal when the stored value is corrupt', () => {
        expect(readCpuLevel(memory({ [CPU_LEVEL_STORAGE_KEY]: 'hard' }).storage)).toBe('normal');
        expect(readCpuLevel(memory({ [CPU_LEVEL_STORAGE_KEY]: '' }).storage)).toBe('normal');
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
        writeCpuLevel('weak');
        expect(store[CPU_LEVEL_STORAGE_KEY]).toBe('weak');
        expect(readCpuLevel()).toBe('weak');
    });

    it('uses normal when the browser has no localStorage', () => {
        vi.stubGlobal('localStorage', undefined);
        expect(readCpuLevel()).toBe('normal');
        expect(() => writeCpuLevel('strong')).not.toThrow();
    });

    it('uses normal when reading the browser storage throws', () => {
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            get: () => {
                throw new Error('denied');
            },
        });
        try {
            expect(readCpuLevel()).toBe('normal');
        } finally {
            Reflect.deleteProperty(globalThis, 'localStorage');
        }
    });
});
