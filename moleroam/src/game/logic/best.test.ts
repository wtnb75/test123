import { BestStore, parseBest, type KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';
import { recordScore, scoreLabel } from './best';

const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

const memoryStorage = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    let writes = 0;
    const storage: KeyValueStorage = {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => {
            writes += 1;
            data.set(key, value);
        },
    };
    return { data, storage, writes: () => writes };
};

const storeOn = (storage: KeyValueStorage | null) => new BestStore('moleroam', { storage: () => storage, today: () => '2026-12-23' });

const saved = (score: number) =>
    memoryStorage({ 'moleroam.best': JSON.stringify({ score, label: scoreLabel(score), date: '2026-11-01' }) });

/** A record saved by an older version, whose label was Japanese ("600 点"). */
const legacySaved = (score: number) =>
    memoryStorage({ 'moleroam.best': JSON.stringify({ score, label: `${score} 点`, date: '2026-11-01' }) });

describe('scoreLabel', () => {
    it('is the text the top page card shows, without Japanese', () => {
        expect(scoreLabel(610)).toBe('SCORE 610');
        expect(scoreLabel(610)).not.toMatch(JAPANESE);
    });
});

describe('recordScore', () => {
    it('saves the first score under moleroam.best and marks it as new', () => {
        const mem = memoryStorage();
        const row = recordScore(storeOn(mem.storage), 610);
        expect(row).toEqual({ text: 'NEW BEST 610', isNew: true });
        expect(mem.data.get('moleroam.best')).toBe('{"score":610,"label":"SCORE 610","date":"2026-12-23"}');
    });

    it('replaces the best only when the score is above it', () => {
        const mem = saved(600);
        expect(recordScore(storeOn(mem.storage), 610)).toEqual({ text: 'NEW BEST 610', isNew: true });
        expect(parseBest(mem.data.get('moleroam.best') ?? null)?.score).toBe(610);
    });

    it.each([600, 590])('keeps the saved best when the score is %d', (score) => {
        const mem = saved(600);
        expect(recordScore(storeOn(mem.storage), score)).toEqual({ text: 'BEST 600', isNew: false });
        expect(mem.writes()).toBe(0);
    });

    it('does not write a score of 0 and shows that there is no record', () => {
        const mem = memoryStorage();
        expect(recordScore(storeOn(mem.storage), 0)).toEqual({ text: 'BEST ---', isNew: false });
        expect(mem.writes()).toBe(0);
    });

    it('does not write a score of 0 but still shows the saved best', () => {
        const mem = saved(600);
        expect(recordScore(storeOn(mem.storage), 0)).toEqual({ text: 'BEST 600', isNew: false });
        expect(mem.writes()).toBe(0);
    });

    it('shows no Japanese with a legacy record saved by an older version, and only uses its score', () => {
        const mem = legacySaved(600);
        const keep = recordScore(storeOn(mem.storage), 590);
        expect(keep).toEqual({ text: 'BEST 600', isNew: false });
        expect(keep.text).not.toMatch(JAPANESE);
        const beat = recordScore(storeOn(mem.storage), 610);
        expect(beat).toEqual({ text: 'NEW BEST 610', isNew: true });
        expect(beat.text).not.toMatch(JAPANESE);
        expect(mem.data.get('moleroam.best')).toBe('{"score":610,"label":"SCORE 610","date":"2026-12-23"}');
    });

    it('treats a broken saved value as no record and overwrites it', () => {
        const mem = memoryStorage({ 'moleroam.best': 'not json' });
        expect(recordScore(storeOn(mem.storage), 10).isNew).toBe(true);
        expect(parseBest(mem.data.get('moleroam.best') ?? null)?.score).toBe(10);
    });

    const failing: KeyValueStorage = {
        getItem: () => {
            throw new Error('blocked');
        },
        setItem: () => {
            throw new Error('full');
        },
    };

    it.each([
        ['there is no storage', null],
        ['reading and writing throw', failing],
    ])('keeps the best for the page without stopping when %s', (_name, storage) => {
        const store = storeOn(storage);
        expect(recordScore(store, 610)).toEqual({ text: 'NEW BEST 610', isNew: true });
        expect(recordScore(store, 100)).toEqual({ text: 'BEST 610', isNew: false });
    });
});
