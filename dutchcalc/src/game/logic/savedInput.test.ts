import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearInput, initialInput, loadInput, saveInput, STORAGE_KEY, type InputStorage } from './savedInput';

function memoryStorage(initial?: string): InputStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    if (initial !== undefined) {
        data.set(STORAGE_KEY, initial);
    }
    return {
        data,
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => {
            data.set(key, value);
        },
        removeItem: (key) => {
            data.delete(key);
        }
    };
}

const fail = (): never => {
    throw new Error('blocked');
};
const throwingStorage: InputStorage = { getItem: fail, setItem: fail, removeItem: fail };

const sample = { odds: ['1.5', '', '3.2'], totalUnits: '100', budget: '10000', unitPrice: '200' };

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('initialInput', () => {
    it('is two blank rows, 10 units, no budget and a 100 yen unit price', () => {
        expect(initialInput()).toEqual({ odds: ['', ''], totalUnits: '10', budget: '', unitPrice: '100' });
    });

    it('returns a fresh array every time', () => {
        initialInput().odds.push('2');
        expect(initialInput().odds).toEqual(['', '']);
    });
});

describe('saveInput and loadInput', () => {
    it('stores the field texts as JSON under dutchcalc.input and reads them back', () => {
        const storage = memoryStorage();
        saveInput(sample, () => storage);

        expect(STORAGE_KEY).toBe('dutchcalc.input');
        expect(JSON.parse(storage.data.get(STORAGE_KEY) ?? '')).toEqual(sample);
        expect(loadInput(() => storage)).toEqual(sample);
    });

    it('accepts 20 rows', () => {
        const input = { ...sample, odds: Array<string>(20).fill('2') };
        expect(loadInput(() => memoryStorage(JSON.stringify(input)))).toEqual(input);
    });

    it('returns null when nothing was saved', () => {
        expect(loadInput(() => memoryStorage())).toBeNull();
    });

    it.each([
        ['not JSON', '{odds'],
        ['null', 'null'],
        ['a number', '5'],
        ['odds not an array', JSON.stringify({ ...sample, odds: '2,3' })],
        ['a non-string odds', JSON.stringify({ ...sample, odds: ['2', 3] })],
        ['one row', JSON.stringify({ ...sample, odds: ['2'] })],
        ['21 rows', JSON.stringify({ ...sample, odds: Array<string>(21).fill('2') })],
        ['numeric units', JSON.stringify({ ...sample, totalUnits: 10 })],
        ['missing budget', JSON.stringify({ ...sample, budget: undefined })],
        ['numeric unit price', JSON.stringify({ ...sample, unitPrice: 100 })]
    ])('returns null for %s', (_name, text) => {
        expect(loadInput(() => memoryStorage(text))).toBeNull();
    });
});

describe('clearInput', () => {
    it('removes the saved input', () => {
        const storage = memoryStorage(JSON.stringify(sample));
        clearInput(() => storage);
        expect(loadInput(() => storage)).toBeNull();
    });
});

describe('unavailable storage', () => {
    it.each([
        ['there is no storage', () => null],
        ['every call throws', () => throwingStorage],
        ['reaching the storage throws', fail]
    ])('never throws when %s', (_name, storage) => {
        expect(loadInput(storage)).toBeNull();
        expect(() => saveInput(sample, storage)).not.toThrow();
        expect(() => clearInput(storage)).not.toThrow();
    });
});

describe('default storage', () => {
    it('uses the browser localStorage', () => {
        const storage = memoryStorage();
        vi.stubGlobal('localStorage', storage);
        saveInput(sample);
        expect(loadInput()).toEqual(sample);
        clearInput();
        expect(storage.data.size).toBe(0);
    });

    it('does nothing without localStorage', () => {
        vi.stubGlobal('localStorage', undefined);
        saveInput(sample);
        expect(loadInput()).toBeNull();
    });
});
