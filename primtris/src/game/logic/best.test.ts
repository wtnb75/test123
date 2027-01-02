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
        const fake = fakeStorage({ 'primtris.best.2': stored(10) });
        const board = createBestBoard(() => fake.storage);

        board.record(3, 42);

        expect(fake.writes).toEqual(['primtris.best.3', 'primtris.best']);
        expect(fake.read('primtris.best.3')?.score).toBe(42);
        expect(fake.read('primtris.best.2')?.score).toBe(10);
    });

    it('does not read the old per-digit key and leaves it alone', () => {
        const fake = fakeStorage({ 'primtris.2.best': stored(99) });
        const board = createBestBoard(() => fake.storage);

        expect(board.load(2)).toBeNull();
        expect(board.record(2, 5)).toEqual({ best: 5, isNew: false });
        expect(fake.read('primtris.best.2')?.score).toBe(5);
        expect(fake.read('primtris.2.best')?.score).toBe(99);
    });

    it('writes the overall best with the digit count in its label', () => {
        const fake = fakeStorage();
        createBestBoard(() => fake.storage).record(3, 42);

        expect(fake.read('primtris.best')).toMatchObject({ score: 42, label: '3 DIGITS 42' });
    });

    it('keeps the overall best when another digit count scores lower', () => {
        const fake = fakeStorage();
        const board = createBestBoard(() => fake.storage);
        board.record(3, 42);
        board.record(2, 30);

        expect(fake.read('primtris.best')).toMatchObject({ score: 42, label: '3 DIGITS 42' });
        expect(fake.read('primtris.best.2')?.score).toBe(30);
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
        const fake = fakeStorage({ 'primtris.best.2': stored(10), 'primtris.best': stored(100) });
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
        const fake = fakeStorage({ 'primtris.best.2': '{oops', 'primtris.best': '"x"' });
        const board = createBestBoard(() => fake.storage);

        expect(board.load(2)).toBeNull();
        expect(board.record(2, 5)).toEqual({ best: 5, isNew: false });
        expect(fake.read('primtris.best.2')?.score).toBe(5);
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
        expect(bestText(42)).toBe('BEST 42');
        expect(bestText(null)).toBe('BEST --');
    });

    it('adds the announcement line only for a new record', () => {
        expect(resultBestText({ best: 42, isNew: false })).toBe('BEST 42');
        expect(resultBestText({ best: 42, isNew: true })).toBe('NEW BEST!\nBEST 42');
    });

    it('shows no Japanese even when an older version saved a Japanese label', () => {
        const legacy = JSON.stringify({ score: 50, label: '3桁 50' });
        const fake = fakeStorage({ 'primtris.best.3': legacy, 'primtris.best': legacy });
        const board = createBestBoard(() => fake.storage);
        const japanese = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

        expect(board.load(3)).toBe(50);
        expect(japanese.test(bestText(board.load(3)))).toBe(false);
        const record = board.record(3, 60);
        expect(japanese.test(resultBestText(record))).toBe(false);
        expect(fake.read('primtris.best')).toMatchObject({ score: 60, label: '3 DIGITS 60' });
    });
});
