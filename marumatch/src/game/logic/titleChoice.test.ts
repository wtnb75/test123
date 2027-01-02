import { afterEach, describe, expect, it, vi } from 'vitest';
import { CPU_LEVEL_STORAGE_KEY, readCpuLevel, type StorageLike, writeCpuLevel } from './cpuLevel';
import {
    parseTitleChoice, readTitleChoice, TITLE_CHOICES, TWO_PLAYER, writeTitleChoice,
} from './titleChoice';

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

describe('title choice values', () => {
    it('lists the three strengths and then the two-player mode', () => {
        expect(TITLE_CHOICES).toEqual(['weak', 'normal', 'strong', 'two']);
        expect(TWO_PLAYER).toBe('two');
    });

    it.each([
        ['weak', 'weak'],
        ['normal', 'normal'],
        ['strong', 'strong'],
        ['two', 'two'],
        ['TWO', 'normal'],
        [' two', 'normal'],
        ['', 'normal'],
        ['null', 'normal'],
        [null, 'normal'],
    ])('reads the stored value %j as %s', (raw, expected) => {
        expect(parseTitleChoice(raw)).toBe(expected);
    });
});

describe('readTitleChoice / writeTitleChoice', () => {
    it('saves and reads back every choice in the CPU level key', () => {
        const { store, storage } = memory();
        for (const choice of TITLE_CHOICES) {
            writeTitleChoice(choice, storage);
            expect(store[CPU_LEVEL_STORAGE_KEY]).toBe(choice);
            expect(readTitleChoice(storage)).toBe(choice);
        }
    });

    it('uses normal when nothing is stored', () => {
        expect(readTitleChoice(memory().storage)).toBe('normal');
    });

    it('uses normal when the stored value is corrupt', () => {
        expect(readTitleChoice(memory({ [CPU_LEVEL_STORAGE_KEY]: '3' }).storage)).toBe('normal');
        expect(readTitleChoice(memory({ [CPU_LEVEL_STORAGE_KEY]: '' }).storage)).toBe('normal');
    });

    it('uses normal when there is no storage at all', () => {
        expect(readTitleChoice(null)).toBe('normal');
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
        expect(readTitleChoice(broken)).toBe('normal');
        expect(() => writeTitleChoice(TWO_PLAYER, broken)).not.toThrow();
    });

    it('reads and writes the browser storage by default', () => {
        const { store, storage } = memory();
        vi.stubGlobal('localStorage', storage);
        writeTitleChoice(TWO_PLAYER);
        expect(store[CPU_LEVEL_STORAGE_KEY]).toBe('two');
        expect(readTitleChoice()).toBe('two');
    });

    it('uses normal when the browser storage is missing', () => {
        vi.stubGlobal('localStorage', undefined);
        expect(readTitleChoice()).toBe('normal');
        expect(() => writeTitleChoice(TWO_PLAYER)).not.toThrow();
    });

    it('uses normal when reading the browser storage throws', () => {
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            get: () => {
                throw new Error('denied');
            },
        });
        try {
            expect(readTitleChoice()).toBe('normal');
        } finally {
            Reflect.deleteProperty(globalThis, 'localStorage');
        }
    });

    it('keeps CPU strength storage unchanged when a strength is chosen', () => {
        const { storage } = memory();
        writeTitleChoice('strong', storage);
        expect(readCpuLevel(storage)).toBe('strong');
        writeTitleChoice(TWO_PLAYER, storage);
        expect(readCpuLevel(storage)).toBe('normal');
        writeCpuLevel('weak', storage);
        expect(readTitleChoice(storage)).toBe('weak');
    });
});
