import { afterEach, describe, expect, it, vi } from 'vitest';
import { CPU_LEVEL_KEY, readCpuLevel, type StorageLike } from './cpuLevel';
import { parseTwoPlayers, readTwoPlayers, TWO_PLAYERS_KEY, writeTwoPlayers } from './twoPlayers';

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

describe('parseTwoPlayers', () => {
    it('accepts only the stored "two"', () => {
        expect(parseTwoPlayers('two')).toBe(true);
        expect(['cpu', 'true', '1', '', 'TWO', ' two', null].map((raw) => parseTwoPlayers(raw)))
            .toEqual([false, false, false, false, false, false, false]);
    });
});

describe('readTwoPlayers / writeTwoPlayers', () => {
    it('saves and reads back both choices', () => {
        const { store, storage } = memory();
        writeTwoPlayers(true, storage);
        expect(store[TWO_PLAYERS_KEY]).toBe('two');
        expect(readTwoPlayers(storage)).toBe(true);
        writeTwoPlayers(false, storage);
        expect(store[TWO_PLAYERS_KEY]).toBe('cpu');
        expect(readTwoPlayers(storage)).toBe(false);
    });

    it('uses the CPU game when nothing is stored', () => {
        expect(readTwoPlayers(memory().storage)).toBe(false);
    });

    it('uses the CPU game when the stored value is corrupt', () => {
        expect(readTwoPlayers(memory({ [TWO_PLAYERS_KEY]: 'yes' }).storage)).toBe(false);
        expect(readTwoPlayers(memory({ [TWO_PLAYERS_KEY]: '2' }).storage)).toBe(false);
    });

    it('uses the CPU game when there is no storage at all', () => {
        expect(readTwoPlayers(null)).toBe(false);
    });

    it('uses the CPU game and ignores the write when storage throws', () => {
        const broken: StorageLike = {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('denied');
            },
        };
        expect(readTwoPlayers(broken)).toBe(false);
        expect(() => writeTwoPlayers(true, broken)).not.toThrow();
    });

    it('reads and writes the browser storage by default', () => {
        const { store, storage } = memory();
        vi.stubGlobal('localStorage', storage);
        writeTwoPlayers(true);
        expect(store[TWO_PLAYERS_KEY]).toBe('two');
        expect(readTwoPlayers()).toBe(true);
    });

    it('uses the CPU game when the browser has no localStorage', () => {
        vi.stubGlobal('localStorage', undefined);
        expect(readTwoPlayers()).toBe(false);
        expect(() => writeTwoPlayers(true)).not.toThrow();
    });

    it('leaves the stored CPU strength untouched', () => {
        const { store, storage } = memory({ [CPU_LEVEL_KEY]: 'strong' });
        writeTwoPlayers(true, storage);
        expect(store[CPU_LEVEL_KEY]).toBe('strong');
        expect(readCpuLevel(storage)).toBe('strong');
        writeTwoPlayers(false, storage);
        expect(store[CPU_LEVEL_KEY]).toBe('strong');
        expect(readCpuLevel(storage)).toBe('strong');
    });
});
