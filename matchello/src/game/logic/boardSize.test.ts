import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    BOARD_SIZE_KEY, isBoardSize, parseBoardSize, readBoardSize, StorageLike, writeBoardSize,
} from './boardSize';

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

describe('board size values', () => {
    it('accepts only 4, 6 and 8', () => {
        expect([4, 6, 8].map(isBoardSize)).toEqual([true, true, true]);
        expect([3, 5, 7, 10, '8', null, undefined, Number.NaN].map(isBoardSize))
            .toEqual([false, false, false, false, false, false, false, false]);
    });

    it.each([
        ['4', 4],
        ['6', 6],
        ['8', 8],
        ['5', 8],
        ['abc', 8],
        ['', 8],
        ['   ', 8],
        ['8.5', 8],
        ['4.0', 8],
        ['04', 8],
        ['0x6', 8],
        [' 4 ', 8],
        [null, 8],
    ])('reads the stored value %j as %i', (raw, expected) => {
        expect(parseBoardSize(raw)).toBe(expected);
    });
});

describe('readBoardSize / writeBoardSize', () => {
    it('saves and reads back each size', () => {
        const { store, storage } = memory();
        for (const size of [4, 6, 8] as const) {
            writeBoardSize(size, storage);
            expect(store[BOARD_SIZE_KEY]).toBe(String(size));
            expect(readBoardSize(storage)).toBe(size);
        }
    });

    it('uses 8 when nothing is stored', () => {
        expect(readBoardSize(memory().storage)).toBe(8);
    });

    it('uses 8 when the stored value is corrupt', () => {
        expect(readBoardSize(memory({ [BOARD_SIZE_KEY]: '9' }).storage)).toBe(8);
        expect(readBoardSize(memory({ [BOARD_SIZE_KEY]: 'big' }).storage)).toBe(8);
    });

    it('uses 8 when there is no storage at all', () => {
        expect(readBoardSize(null)).toBe(8);
    });

    it('uses 8 and ignores the write when storage throws', () => {
        const broken: StorageLike = {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('denied');
            },
        };
        expect(readBoardSize(broken)).toBe(8);
        expect(() => writeBoardSize(6, broken)).not.toThrow();
    });

    it('reads and writes the browser storage by default', () => {
        const { store, storage } = memory();
        vi.stubGlobal('localStorage', storage);
        writeBoardSize(4);
        expect(store[BOARD_SIZE_KEY]).toBe('4');
        expect(readBoardSize()).toBe(4);
    });

    it('uses 8 when the browser has no localStorage', () => {
        vi.stubGlobal('localStorage', undefined);
        expect(readBoardSize()).toBe(8);
        expect(() => writeBoardSize(6)).not.toThrow();
    });
});
