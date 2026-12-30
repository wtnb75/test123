import { BestStore, type KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';
import { GAME_ID, NEW_BEST_LABEL, formatBest, recordPlay, scoreLabel } from './best';

class MapStorage implements KeyValueStorage {
    map = new Map<string, string>();
    getItem(key: string) {
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.map.set(key, value);
    }
}

const KEY = 'absorb.best';
const TODAY = () => '2026-01-01';
const newStore = (s: MapStorage) => new BestStore(GAME_ID, { storage: () => s, today: TODAY });

describe('scoreLabel / formatBest', () => {
    it('writes the score as "SCORE n"', () => {
        expect(scoreLabel(1230)).toBe('SCORE 1230');
        expect(scoreLabel(0)).toBe('SCORE 0');
    });

    it('shows the best score as "BEST n" and BEST --- without a record', () => {
        expect(formatBest({ score: 1230, label: 'SCORE 1230' })).toBe('BEST 1230');
        expect(formatBest(null)).toBe('BEST ---');
    });

    it('uses NEW BEST! as the update label', () => {
        expect(NEW_BEST_LABEL).toBe('NEW BEST!');
    });
});

describe('recordPlay (through best-store)', () => {
    it('saves the score under absorb.best as { score, label, date } and reports a new best when there is no record', () => {
        const s = new MapStorage();
        expect(recordPlay(newStore(s), { score: 1230 })).toEqual({
            best: { score: 1230, label: 'SCORE 1230', date: '2026-01-01' },
            isNew: true
        });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 1230, label: 'SCORE 1230', date: '2026-01-01' });
    });

    it('saves a score of 0 as a new best when there is no record', () => {
        const s = new MapStorage();
        expect(recordPlay(newStore(s), { score: 0 })).toEqual({
            best: { score: 0, label: 'SCORE 0', date: '2026-01-01' },
            isNew: true
        });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 0, label: 'SCORE 0', date: '2026-01-01' });
    });

    it('does not update on a tie or a lower score, and keeps the saved record', () => {
        const s = new MapStorage();
        const store = newStore(s);
        recordPlay(store, { score: 500 });
        expect(recordPlay(store, { score: 500 })).toEqual({
            best: { score: 500, label: 'SCORE 500', date: '2026-01-01' },
            isNew: false
        });
        expect(recordPlay(store, { score: 499 })).toEqual({
            best: { score: 500, label: 'SCORE 500', date: '2026-01-01' },
            isNew: false
        });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 500, label: 'SCORE 500', date: '2026-01-01' });
    });

    it('updates the saved record when the score is strictly higher', () => {
        const s = new MapStorage();
        const store = newStore(s);
        recordPlay(store, { score: 500 });
        expect(recordPlay(store, { score: 501 })).toEqual({
            best: { score: 501, label: 'SCORE 501', date: '2026-01-01' },
            isNew: true
        });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 501, label: 'SCORE 501', date: '2026-01-01' });
    });

    it('treats a broken saved value as no record and overwrites it on the next play', () => {
        const s = new MapStorage();
        s.map.set(KEY, 'not json');
        expect(recordPlay(newStore(s), { score: 10 })).toEqual({
            best: { score: 10, label: 'SCORE 10', date: '2026-01-01' },
            isNew: true
        });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 10, label: 'SCORE 10', date: '2026-01-01' });
    });

    it('falls back to the saved best when the score is not finite', () => {
        const s = new MapStorage();
        const store = newStore(s);
        recordPlay(store, { score: 300 });
        expect(recordPlay(store, { score: Number.NaN })).toEqual({
            best: { score: 300, label: 'SCORE 300', date: '2026-01-01' },
            isNew: false
        });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 300, label: 'SCORE 300', date: '2026-01-01' });
    });
});

describe('a record saved by an older version with a Japanese label', () => {
    it('shows only BEST and the score, with no Japanese on screen', () => {
        const s = new MapStorage();
        s.map.set(KEY, JSON.stringify({ score: 120, label: '\u6700\u9ad8 120', date: '2026-01-01' }));
        const store = newStore(s);
        const result = recordPlay(store, { score: 100 });
        expect(result).toEqual({
            best: { score: 120, label: '\u6700\u9ad8 120', date: '2026-01-01' },
            isNew: false
        });
        const shown = formatBest(result.best);
        expect(shown).toBe('BEST 120');
        expect(shown).not.toMatch(/[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u);
    });

    it('overwrites the old label with an English one on a new best', () => {
        const s = new MapStorage();
        s.map.set(KEY, JSON.stringify({ score: 120, label: '\u6700\u9ad8 120', date: '2026-01-01' }));
        const result = recordPlay(newStore(s), { score: 200 });
        expect(result.best?.label).toBe('SCORE 200');
        expect(formatBest(result.best)).toBe('BEST 200');
    });
});

describe('recordPlay when storage cannot be read or written', () => {
    const throws = () => {
        throw new Error('denied');
    };
    const throwingStorage = (): KeyValueStorage => ({ getItem: throws, setItem: throws });

    it('still returns this play as a new best when setItem throws', () => {
        const store = new BestStore(GAME_ID, { storage: throwingStorage, today: TODAY });
        expect(recordPlay(store, { score: 777 })).toEqual({
            best: { score: 777, label: 'SCORE 777', date: '2026-01-01' },
            isNew: true
        });
        expect(formatBest(recordPlay(store, { score: 777 }).best)).toBe('BEST 777');
    });

    it('keeps the memory record for a later lower play and updates only on a higher one', () => {
        const store = new BestStore(GAME_ID, { storage: throwingStorage, today: TODAY });
        recordPlay(store, { score: 777 });
        expect(recordPlay(store, { score: 500 })).toEqual({
            best: { score: 777, label: 'SCORE 777', date: '2026-01-01' },
            isNew: false
        });
        expect(recordPlay(store, { score: 800 }).isNew).toBe(true);
    });

    it('still works when the storage getter itself throws (storage unavailable)', () => {
        const store = new BestStore(GAME_ID, { storage: () => {
                throw new Error('unavailable');
            }, today: TODAY });
        expect(recordPlay(store, { score: 420 })).toEqual({
            best: { score: 420, label: 'SCORE 420', date: '2026-01-01' },
            isNew: true
        });
        expect(recordPlay(store, { score: 420 })).toEqual({
            best: { score: 420, label: 'SCORE 420', date: '2026-01-01' },
            isNew: false
        });
    });
});
