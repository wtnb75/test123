import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { GAME_ID, formatBest, waveLabel } from './best';

class MapStorage implements KeyValueStorage {
    map = new Map<string, string>();
    getItem(key: string) {
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.map.set(key, value);
    }
}

const KEY = 'bouncewave.best';

describe('waveLabel', () => {
    it('writes the reached wave as "WAVE n"', () => {
        expect(waveLabel(5)).toBe('WAVE 5');
        expect(waveLabel(1)).toBe('WAVE 1');
    });
});

const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

describe('formatBest', () => {
    it('shows the score and the saved wave in the Title / Result format', () => {
        expect(formatBest({ score: 1230, label: 'WAVE 5' })).toBe('BEST 1230 WAVE 5');
    });

    it('shows BEST --- when there is no record', () => {
        expect(formatBest(null)).toBe('BEST ---');
    });

    it('drops a label an older version saved in Japanese, keeping only BEST and the score', () => {
        const shown = formatBest({ score: 120, label: '\u6700\u9ad8 120' });
        expect(shown).toBe('BEST 120');
        expect(shown).not.toMatch(JAPANESE);
    });

    it('drops any other unexpected label rather than showing its text', () => {
        expect(formatBest({ score: 80, label: 'TAP TO START' })).toBe('BEST 80');
        expect(formatBest({ score: 80, label: 'WAVE' })).toBe('BEST 80');
        expect(formatBest({ score: 80, label: '' })).toBe('BEST 80');
    });

    it('keeps showing a well-formed wave label', () => {
        expect(formatBest({ score: 0, label: 'WAVE 1' })).toBe('BEST 0 WAVE 1');
        expect(formatBest({ score: 99, label: 'WAVE 12' })).toBe('BEST 99 WAVE 12');
    });
});

describe('best record saved through best-store', () => {
    it('is saved under the key bouncewave.best as { score, label }', () => {
        const s = new MapStorage();
        const store = new BestStore(GAME_ID, { storage: () => s });
        expect(store.record(120, waveLabel(5))).toEqual({ best: { score: 120, label: 'WAVE 5', date: expect.any(String) }, isNew: true });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 120, label: 'WAVE 5', date: expect.any(String) });
    });

    it('saves a score of 0 as a new best when there is no record', () => {
        const s = new MapStorage();
        const store = new BestStore(GAME_ID, { storage: () => s });
        expect(store.record(0, waveLabel(1))?.isNew).toBe(true);
        expect(s.map.has(KEY)).toBe(true);
    });

    it('shows no Japanese even when the saved record carries a Japanese label', () => {
        const s = new MapStorage();
        s.map.set(KEY, JSON.stringify({ score: 500, label: '\u6700\u9ad8 500', date: '2026-01-01' }));
        const store = new BestStore(GAME_ID, { storage: () => s });
        const best = store.load();
        expect(best?.score).toBe(500);
        expect(formatBest(best)).toBe('BEST 500');
        expect(formatBest(best)).not.toMatch(JAPANESE);
        // A new score below the record keeps it; above it writes the English label.
        expect(formatBest(store.record(400, waveLabel(3))!.best)).toBe('BEST 500');
        expect(formatBest(store.record(600, waveLabel(4))!.best)).toBe('BEST 600 WAVE 4');
    });

    it('treats the old { score, wave } format as no record and overwrites it on the next play', () => {
        const s = new MapStorage();
        s.map.set(KEY, JSON.stringify({ score: 500, wave: 7 }));
        const store = new BestStore(GAME_ID, { storage: () => s });
        expect(store.load()).toBeNull();
        expect(formatBest(store.load())).toBe('BEST ---');
        expect(store.record(10, waveLabel(1))).toEqual({ best: { score: 10, label: 'WAVE 1', date: expect.any(String) }, isNew: true });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 10, label: 'WAVE 1', date: expect.any(String) });
    });
});
