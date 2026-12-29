import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { BEST_MIN_SCORE, GAME_ID, NEW_BEST_LABEL, formatBest, recordScore, scoreLabel } from './best';

const KEY = 'spotdiff.best';
const TODAY = '2026-12-28';

/** An in-memory Storage that can be told to fail. */
function fakeStorage(initial: Record<string, string> = {}, opts: { failRead?: boolean; failWrite?: boolean } = {}) {
    const data = new Map<string, string>(Object.entries(initial));
    const reads: string[] = [];
    const writes: string[] = [];
    const storage: KeyValueStorage = {
        getItem(key) {
            reads.push(key);
            if (opts.failRead) throw new Error('read denied');
            return data.get(key) ?? null;
        },
        setItem(key, value) {
            writes.push(key);
            if (opts.failWrite) throw new Error('quota');
            data.set(key, value);
        },
    };
    return { storage, data, reads, writes };
}

const stored = (score: number) => JSON.stringify({ score, label: scoreLabel(score), date: TODAY });
const storeOf = (storage: KeyValueStorage | null) => new BestStore(GAME_ID, { storage: () => storage, today: () => TODAY });

describe('best record (docs/spec.md "自己ベスト（記録）")', () => {
    it('uses the shared best-store key and label shape', () => {
        expect(GAME_ID).toBe('spotdiff');
        expect(BEST_MIN_SCORE).toBe(1);
        expect(scoreLabel(42)).toBe('SCORE 42');
        expect(NEW_BEST_LABEL).toBe('NEW BEST!');
    });

    it('records a still-mode score when there is no record, as {score, label, date} under spotdiff.best', () => {
        const { storage, data } = fakeStorage();
        const row = recordScore(storeOf(storage), 'still', 12);
        expect(row).toEqual({ text: 'NEW BEST!  BEST 12', isNew: true });
        expect(JSON.parse(data.get(KEY) ?? 'null')).toEqual({ score: 12, label: 'SCORE 12', date: TODAY });
    });

    it('updates only when the score strictly beats the record: a tie or a lower score does not', () => {
        const { storage, data, writes } = fakeStorage({ [KEY]: stored(12) });
        const store = storeOf(storage);
        expect(recordScore(store, 'still', 11)).toEqual({ text: 'BEST 12', isNew: false });
        expect(recordScore(store, 'still', 12)).toEqual({ text: 'BEST 12', isNew: false });
        expect(data.get(KEY)).toBe(stored(12));
        expect(writes).toEqual([]);
        expect(recordScore(store, 'still', 13)).toEqual({ text: 'NEW BEST!  BEST 13', isNew: true });
        expect(data.get(KEY)).toBe(stored(13));
        expect(writes).toEqual([KEY]);
    });

    it('never records 0: it shows BEST --- with no record and keeps an existing record', () => {
        const empty = fakeStorage();
        expect(recordScore(storeOf(empty.storage), 'still', 0)).toEqual({ text: 'BEST ---', isNew: false });
        expect(empty.data.size).toBe(0);

        const existing = fakeStorage({ [KEY]: stored(5) });
        expect(recordScore(storeOf(existing.storage), 'still', 0)).toEqual({ text: 'BEST 5', isNew: false });
        expect(existing.data.get(KEY)).toBe(stored(5));
    });

    it('treats a stored score of 0 as a record that 1 beats, while 0 still does not', () => {
        const { storage } = fakeStorage({ [KEY]: stored(0) });
        const store = storeOf(storage);
        expect(recordScore(store, 'still', 0)).toEqual({ text: 'BEST 0', isNew: false });
        expect(recordScore(store, 'still', 1)).toEqual({ text: 'NEW BEST!  BEST 1', isNew: true });
    });

    it('does not store or show motion-mode scores, and leaves the store untouched', () => {
        const { storage, data, reads, writes } = fakeStorage({ [KEY]: stored(20) });
        const row = recordScore(storeOf(storage), 'motion', 99);
        expect(row).toBeNull();
        expect(reads).toEqual([]);
        expect(writes).toEqual([]);
        expect(data.get(KEY)).toBe(stored(20));

        const empty = fakeStorage();
        expect(recordScore(storeOf(empty.storage), 'motion', 99)).toBeNull();
        expect(empty.data.size).toBe(0);
    });

    it.each(['abc', '500', '{"score":"1","label":"SCORE 1"}', '{"score":1}', 'null', ''])(
        'treats the malformed stored value %j as no record',
        (raw) => {
            const { storage, data } = fakeStorage({ [KEY]: raw });
            expect(recordScore(storeOf(storage), 'still', 4)).toEqual({ text: 'NEW BEST!  BEST 4', isNew: true });
            expect(JSON.parse(data.get(KEY) ?? 'null')).toEqual({ score: 4, label: 'SCORE 4', date: TODAY });
        },
    );

    it('keeps the game going when reading throws, keeping the best in memory for the page', () => {
        const { storage } = fakeStorage({ [KEY]: stored(50) }, { failRead: true });
        const store = storeOf(storage);
        expect(recordScore(store, 'still', 10)).toEqual({ text: 'NEW BEST!  BEST 10', isNew: true });
        expect(recordScore(store, 'still', 10)).toEqual({ text: 'BEST 10', isNew: false });
        expect(recordScore(store, 'still', 11)).toEqual({ text: 'NEW BEST!  BEST 11', isNew: true });
    });

    it('keeps the game going when writing throws, preferring the in-memory record over an older stored one', () => {
        const { storage } = fakeStorage({ [KEY]: stored(10) }, { failWrite: true });
        const store = storeOf(storage);
        expect(recordScore(store, 'still', 20)).toEqual({ text: 'NEW BEST!  BEST 20', isNew: true });
        expect(recordScore(store, 'still', 15)).toEqual({ text: 'BEST 20', isNew: false });
    });

    it('keeps the game going with no storage at all (in-memory only)', () => {
        const store = storeOf(null);
        expect(recordScore(store, 'still', 7)).toEqual({ text: 'NEW BEST!  BEST 7', isNew: true });
        expect(recordScore(store, 'still', 7)).toEqual({ text: 'BEST 7', isNew: false });
    });

    it('formats the best row text from the score, or --- without a record', () => {
        expect(formatBest(null)).toBe('BEST ---');
        expect(formatBest({ score: 12, label: 'SCORE 12' })).toBe('BEST 12');
    });
});
