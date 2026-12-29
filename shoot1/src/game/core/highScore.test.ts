import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { bestLabel, bestRowText, NEW_RECORD_TEXT, recordRun } from './highScore';

const KEY = 'shoot1.best';
const TODAY = '2026-12-25';

/** An in-memory Storage that can be told to fail. */
function fakeStorage(initial: Record<string, string> = {}, opts: { failRead?: boolean; failWrite?: boolean } = {}) {
    const data = new Map<string, string>(Object.entries(initial));
    const storage: KeyValueStorage = {
        getItem(key) {
            if (opts.failRead) throw new Error('read denied');
            return data.get(key) ?? null;
        },
        setItem(key, value) {
            if (opts.failWrite) throw new Error('quota');
            data.set(key, value);
        },
    };
    return { storage, data };
}

const storeOf = (storage: KeyValueStorage | null) => new BestStore('shoot1', { storage: () => storage, today: () => TODAY });
const stored = (score: number) => `{"score":${score},"label":"SCORE ${score}","date":"${TODAY}"}`;

describe('high score texts', () => {
    it('labels a record for the index page as SCORE <score>', () => {
        expect(bestLabel(120)).toBe('SCORE 120');
        expect(bestLabel(0)).toBe('SCORE 0');
    });

    it('shows the best score and the new record texts', () => {
        expect(bestRowText(120)).toBe('BEST: 120');
        expect(NEW_RECORD_TEXT).toBe('NEW RECORD!');
    });
});

describe('recordRun (docs/spec.md "ハイスコア")', () => {
    it('records the first score of 1 or more under shoot1.best and reports a new record', () => {
        const { storage, data } = fakeStorage();
        expect(recordRun(storeOf(storage), 120)).toEqual({ best: 120, isNew: true });
        expect(data.get(KEY)).toBe(stored(120));
    });

    it('records a first score of exactly 1', () => {
        const { storage } = fakeStorage();
        expect(recordRun(storeOf(storage), 1)).toEqual({ best: 1, isNew: true });
    });

    it('does not save a score of 0 and shows no best when there is no record', () => {
        const { storage, data } = fakeStorage();
        expect(recordRun(storeOf(storage), 0)).toEqual({ best: null, isNew: false });
        expect(data.size).toBe(0);
    });

    it('updates only when the score beats the best: a tie does not, one more does', () => {
        const { storage, data } = fakeStorage({ [KEY]: stored(100) });
        const store = storeOf(storage);
        expect(recordRun(store, 99)).toEqual({ best: 100, isNew: false });
        expect(recordRun(store, 100)).toEqual({ best: 100, isNew: false });
        expect(data.get(KEY)).toBe(stored(100));
        expect(recordRun(store, 101)).toEqual({ best: 101, isNew: true });
        expect(data.get(KEY)).toBe(stored(101));
        expect(recordRun(store, 0)).toEqual({ best: 101, isNew: false });
        expect(data.get(KEY)).toBe(stored(101));
    });

    it('keeps playing when the saved value is corrupt: treated as no record and overwritten', () => {
        for (const raw of ['not json', '{"score":"100","label":"SCORE 100"}', '{"score":null,"label":"x"}', '[]']) {
            const { storage, data } = fakeStorage({ [KEY]: raw });
            expect(recordRun(storeOf(storage), 80)).toEqual({ best: 80, isNew: true });
            expect(data.get(KEY)).toBe(stored(80));
        }
    });

    it('keeps the record in memory and does not throw when the storage cannot be written', () => {
        const { storage } = fakeStorage({}, { failWrite: true });
        const store = storeOf(storage);
        expect(recordRun(store, 120)).toEqual({ best: 120, isNew: true });
        expect(recordRun(store, 130)).toEqual({ best: 130, isNew: true });
        expect(recordRun(store, 125)).toEqual({ best: 130, isNew: false });
    });

    it('treats an unreadable storage as no record and still returns the play result', () => {
        const { storage } = fakeStorage({ [KEY]: stored(500) }, { failRead: true });
        expect(recordRun(storeOf(storage), 60)).toEqual({ best: 60, isNew: true });
        expect(recordRun(storeOf(null), 60)).toEqual({ best: 60, isNew: true });
    });

    it('ignores a score that is not a finite number', () => {
        const { storage, data } = fakeStorage();
        expect(recordRun(storeOf(storage), Number.NaN)).toEqual({ best: null, isNew: false });
        expect(recordRun(storeOf(storage), Number.POSITIVE_INFINITY)).toEqual({ best: null, isNew: false });
        expect(data.size).toBe(0);
    });
});
