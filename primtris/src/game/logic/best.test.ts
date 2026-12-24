import type { KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';

import { bestText, createBestBoard, resultBestText } from './best';

const fakeStorage = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    const writes: string[] = [];
    const storage: KeyValueStorage = {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => {
            writes.push(key);
            data.set(key, value);
        }
    };
    const read = (key: string) => {
        const raw = data.get(key);
        return raw === undefined ? null : (JSON.parse(raw) as { score: number; label: string });
    };
    return { storage, writes, read };
};

const stored = (score: number) => JSON.stringify({ score, label: String(score) });

describe('BestBoard.record', () => {
    it('saves the digit count best and the overall best once each, leaving other digit counts alone', () => {
        const fake = fakeStorage({ 'primtris.2.best': stored(10) });
        const board = createBestBoard(() => fake.storage);

        board.record(3, 42);

        expect(fake.writes).toEqual(['primtris.3.best', 'primtris.best']);
        expect(fake.read('primtris.3.best')?.score).toBe(42);
        expect(fake.read('primtris.2.best')?.score).toBe(10);
    });

    it('writes the overall best with the digit count in its label', () => {
        const fake = fakeStorage();
        createBestBoard(() => fake.storage).record(3, 42);

        expect(fake.read('primtris.best')).toMatchObject({ score: 42, label: '3桁 42' });
    });

    it('keeps the overall best when another digit count scores lower', () => {
        const fake = fakeStorage();
        const board = createBestBoard(() => fake.storage);
        board.record(3, 42);
        board.record(2, 30);

        expect(fake.read('primtris.best')).toMatchObject({ score: 42, label: '3桁 42' });
        expect(fake.read('primtris.2.best')?.score).toBe(30);
    });

    it('announces a new record only when a saved best is exceeded', () => {
        const fake = fakeStorage();
        const board = createBestBoard(() => fake.storage);

        expect(board.record(2, 20)).toEqual({ best: 20, isNew: false });
        expect(board.record(2, 20)).toEqual({ best: 20, isNew: false });
        expect(board.record(2, 19)).toEqual({ best: 20, isNew: false });
        expect(board.record(2, 21)).toEqual({ best: 21, isNew: true });
    });

    it('judges a new record by the digit count, not by the overall best', () => {
        const fake = fakeStorage({ 'primtris.2.best': stored(10), 'primtris.best': stored(100) });
        const board = createBestBoard(() => fake.storage);

        expect(board.record(2, 11)).toEqual({ best: 11, isNew: true });
    });

    it.each([
        ['no storage', () => null],
        [
            'a storage that cannot be reached',
            (): KeyValueStorage => {
                throw new Error('denied');
            }
        ],
        [
            'a storage that throws on use',
            (): KeyValueStorage => ({
                getItem: () => {
                    throw new Error('read');
                },
                setItem: () => {
                    throw new Error('write');
                }
            })
        ]
    ])('keeps playing with %s, holding the best in memory', (_name, storage) => {
        const board = createBestBoard(storage);

        expect(board.record(2, 20)).toEqual({ best: 20, isNew: false });
        expect(board.record(2, 25)).toEqual({ best: 25, isNew: true });
        expect(board.load(2)).toBe(25);
    });

    it('treats a broken saved value as no record and overwrites it', () => {
        const fake = fakeStorage({ 'primtris.2.best': '{oops', 'primtris.best': '"x"' });
        const board = createBestBoard(() => fake.storage);

        expect(board.load(2)).toBeNull();
        expect(board.record(2, 5)).toEqual({ best: 5, isNew: false });
        expect(fake.read('primtris.2.best')?.score).toBe(5);
        expect(fake.read('primtris.best')?.score).toBe(5);
    });

    it('ignores a score that is not a finite number', () => {
        const fake = fakeStorage();
        const board = createBestBoard(() => fake.storage);

        expect(board.record(2, Number.NaN)).toEqual({ best: null, isNew: false });
        expect(fake.writes).toEqual([]);
    });

    it('works with the default browser storage when there is none', () => {
        expect(() => createBestBoard().load(2)).not.toThrow();
    });
});

describe('best texts', () => {
    it('shows the score, or dashes without a record', () => {
        expect(bestText(42)).toBe('ベスト 42');
        expect(bestText(null)).toBe('ベスト --');
    });

    it('adds the announcement line only for a new record', () => {
        expect(resultBestText({ best: 42, isNew: false })).toBe('ベスト 42');
        expect(resultBestText({ best: 42, isNew: true })).toBe('新記録！\nベスト 42');
    });
});
