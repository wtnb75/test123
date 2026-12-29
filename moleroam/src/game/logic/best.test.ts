import { BestStore, parseBest, type KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';
import { recordScore, scoreLabel } from './best';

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

describe('scoreLabel', () => {
    it('is the text the top page card shows', () => {
        expect(scoreLabel(610)).toBe('610 点');
    });
});

describe('recordScore', () => {
    it('saves the first score under moleroam.best and marks it as new', () => {
        const mem = memoryStorage();
        const row = recordScore(storeOn(mem.storage), 610);
        expect(row).toEqual({ text: '新記録！ 自己ベスト 610 点', isNew: true });
        expect(mem.data.get('moleroam.best')).toBe('{"score":610,"label":"610 点","date":"2026-12-23"}');
    });

    it('replaces the best only when the score is above it', () => {
        const mem = saved(600);
        expect(recordScore(storeOn(mem.storage), 610)).toEqual({ text: '新記録！ 自己ベスト 610 点', isNew: true });
        expect(parseBest(mem.data.get('moleroam.best') ?? null)?.score).toBe(610);
    });

    it.each([600, 590])('keeps the saved best when the score is %d', (score) => {
        const mem = saved(600);
        expect(recordScore(storeOn(mem.storage), score)).toEqual({ text: '自己ベスト 600 点', isNew: false });
        expect(mem.writes()).toBe(0);
    });

    it('does not write a score of 0 and shows that there is no record', () => {
        const mem = memoryStorage();
        expect(recordScore(storeOn(mem.storage), 0)).toEqual({ text: '自己ベスト ---', isNew: false });
        expect(mem.writes()).toBe(0);
    });

    it('does not write a score of 0 but still shows the saved best', () => {
        const mem = saved(600);
        expect(recordScore(storeOn(mem.storage), 0)).toEqual({ text: '自己ベスト 600 点', isNew: false });
        expect(mem.writes()).toBe(0);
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
        expect(recordScore(store, 610)).toEqual({ text: '新記録！ 自己ベスト 610 点', isNew: true });
        expect(recordScore(store, 100)).toEqual({ text: '自己ベスト 610 点', isNew: false });
    });
});
