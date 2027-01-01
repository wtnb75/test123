import type { KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';
import {
    GAME_ID,
    NEW_BEST_LABEL,
    OVERALL_KEY,
    bestLabel,
    createBestBoard,
    formatBest,
    mapBestKey
} from './best';

class MapStorage implements KeyValueStorage {
    map = new Map<string, string>();
    getItem(key: string) {
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.map.set(key, value);
    }
}

const DAY = '2026-01-01';
const TODAY = () => DAY;
const newBoard = (s: MapStorage) => createBestBoard(() => s, TODAY);
const readJson = (s: MapStorage, key: string) => JSON.parse(s.map.get(key)!);

describe('keys, labels and text', () => {
    it('uses one key per map and one overall key the index page reads', () => {
        expect(GAME_ID).toBe('mazetd');
        expect(OVERALL_KEY).toBe('mazetd.best');
        expect(mapBestKey('meadow')).toBe('mazetd.best.meadow');
        expect(mapBestKey('crag')).toBe('mazetd.best.crag');
        expect(mapBestKey('marsh')).toBe('mazetd.best.marsh');
    });

    it('labels a record with the map number and the score (ASCII)', () => {
        expect(bestLabel('meadow', 1230)).toBe('MAP 1 1230');
        expect(bestLabel('crag', 80)).toBe('MAP 2 80');
        expect(bestLabel('marsh', 0)).toBe('MAP 3 0');
        expect(/[\u3000-\u30ff\u4e00-\u9fff]/u.test(bestLabel('marsh', 0))).toBe(false);
    });

    it('formats the Result line as BEST n and BEST --- without a record', () => {
        expect(formatBest({ score: 1230, label: 'MAP 1 1230', date: DAY })).toBe('BEST 1230');
        // A legacy Japanese label must never reach the screen: formatBest uses the score only.
        expect(formatBest({ score: 1230, label: '草原 1230', date: DAY })).toBe('BEST 1230');
        expect(formatBest(null)).toBe('BEST ---');
        expect(NEW_BEST_LABEL).toBe('NEW BEST!');
    });
});

describe('map records', () => {
    it('keeps a separate record per map', () => {
        const s = new MapStorage();
        const board = newBoard(s);

        expect(board.record('meadow', 100)).toEqual({
            best: { score: 100, label: 'MAP 1 100', date: DAY },
            isNew: true
        });
        expect(board.record('crag', 80)).toEqual({
            best: { score: 80, label: 'MAP 2 80', date: DAY },
            isNew: true
        });
        expect(readJson(s, 'mazetd.best.meadow')).toEqual({ score: 100, label: 'MAP 1 100', date: DAY });
        expect(readJson(s, 'mazetd.best.crag')).toEqual({ score: 80, label: 'MAP 2 80', date: DAY });
        expect(s.map.has('mazetd.best.marsh')).toBe(false);
        expect(board.load('meadow')?.score).toBe(100);
        expect(board.load('crag')?.score).toBe(80);
        expect(board.load('marsh')).toBeNull();
    });

    it('saves the first play even when the score is 0', () => {
        const s = new MapStorage();
        const board = newBoard(s);
        expect(board.record('marsh', 0)).toEqual({
            best: { score: 0, label: 'MAP 3 0', date: DAY },
            isNew: true
        });
        expect(readJson(s, 'mazetd.best.marsh')).toEqual({ score: 0, label: 'MAP 3 0', date: DAY });
    });

    it('updates only when the score is strictly higher than the saved one', () => {
        const s = new MapStorage();
        const board = newBoard(s);
        board.record('meadow', 500);

        expect(board.record('meadow', 500)).toEqual({
            best: { score: 500, label: 'MAP 1 500', date: DAY },
            isNew: false
        });
        expect(board.record('meadow', 499)).toEqual({
            best: { score: 500, label: 'MAP 1 500', date: DAY },
            isNew: false
        });
        expect(readJson(s, 'mazetd.best.meadow')).toEqual({ score: 500, label: 'MAP 1 500', date: DAY });

        expect(board.record('meadow', 501)).toEqual({
            best: { score: 501, label: 'MAP 1 501', date: DAY },
            isNew: true
        });
        expect(readJson(s, 'mazetd.best.meadow')).toEqual({ score: 501, label: 'MAP 1 501', date: DAY });
    });

    it('does not write a non-finite score and keeps the saved record', () => {
        const s = new MapStorage();
        const board = newBoard(s);
        expect(board.record('meadow', Number.NaN)).toEqual({ best: null, isNew: false });
        expect(s.map.size).toBe(0);

        board.record('meadow', 100);
        expect(board.record('meadow', Number.POSITIVE_INFINITY)).toEqual({
            best: { score: 100, label: 'MAP 1 100', date: DAY },
            isNew: false
        });
        expect(readJson(s, 'mazetd.best.meadow').score).toBe(100);
    });

    it('treats a broken saved value as no record and overwrites it', () => {
        const s = new MapStorage();
        s.map.set('mazetd.best.meadow', 'not json');
        s.map.set('mazetd.best.crag', JSON.stringify({ score: 'x', label: 1 }));
        const board = newBoard(s);
        expect(board.load('meadow')).toBeNull();
        expect(board.load('crag')).toBeNull();
        expect(board.record('meadow', 10)).toEqual({
            best: { score: 10, label: 'MAP 1 10', date: DAY },
            isNew: true
        });
        expect(readJson(s, 'mazetd.best.meadow')).toEqual({ score: 10, label: 'MAP 1 10', date: DAY });
    });
});

describe('overall mazetd.best', () => {
    it('holds the highest record of all maps and follows the highest map', () => {
        const s = new MapStorage();
        const board = newBoard(s);
        board.record('meadow', 100);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 100, label: 'MAP 1 100', date: DAY });

        board.record('crag', 150);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 150, label: 'MAP 2 150', date: DAY });

        board.record('meadow', 120);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 150, label: 'MAP 2 150', date: DAY });

        board.record('marsh', 200);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 200, label: 'MAP 3 200', date: DAY });

        board.record('meadow', 200);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 200, label: 'MAP 3 200', date: DAY });
    });

    it('rewrites a broken or missing overall record to the highest map record', () => {
        const s = new MapStorage();
        s.map.set('mazetd.best', 'broken');
        s.map.set('mazetd.best.crag', JSON.stringify({ score: 90, label: 'MAP 2 90' }));
        const board = newBoard(s);
        board.record('meadow', 40);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 90, label: 'MAP 2 90' });
    });

    it('keeps a date-less record as it is when it becomes the overall record', () => {
        const s = new MapStorage();
        s.map.set('mazetd.best.crag', JSON.stringify({ score: 90, label: 'MAP 2 90' }));
        s.map.set('mazetd.best', JSON.stringify({ score: 10, label: 'MAP 1 10', date: '2025-05-05' }));
        const board = newBoard(s);
        board.record('meadow', 20);
        expect(readJson(s, 'mazetd.best')).toEqual({ score: 90, label: 'MAP 2 90' });
    });
});

describe('when storage cannot be read or written', () => {
    const throws = () => {
        throw new Error('denied');
    };

    it('still records and keeps the best in memory when getItem and setItem throw', () => {
        const board = createBestBoard(() => ({ getItem: throws, setItem: throws }), TODAY);
        expect(board.record('meadow', 777)).toEqual({
            best: { score: 777, label: 'MAP 1 777', date: DAY },
            isNew: true
        });
        expect(board.load('meadow')?.score).toBe(777);
        expect(board.record('meadow', 500)).toEqual({
            best: { score: 777, label: 'MAP 1 777', date: DAY },
            isNew: false
        });
        expect(board.record('meadow', 800).isNew).toBe(true);
    });

    it('still works when the storage getter itself throws', () => {
        const board = createBestBoard(
            () => {
                throw new Error('unavailable');
            },
            TODAY
        );
        expect(board.record('crag', 420)).toEqual({
            best: { score: 420, label: 'MAP 2 420', date: DAY },
            isNew: true
        });
        expect(board.record('crag', 420)).toEqual({
            best: { score: 420, label: 'MAP 2 420', date: DAY },
            isNew: false
        });
    });

    it('works with no storage at all (null)', () => {
        const board = createBestBoard(() => null, TODAY);
        expect(board.record('marsh', 100).isNew).toBe(true);
        expect(board.load('marsh')?.score).toBe(100);
        expect(board.record('marsh', 50).isNew).toBe(false);
    });

    it('prefers the higher in-memory best over a lower saved value, and a higher saved value over memory', () => {
        const s = new MapStorage();
        let writable = false;
        const storage = (): KeyValueStorage => ({
            getItem: (key) => s.getItem(key),
            setItem: (key, value) => {
                if (writable) s.setItem(key, value);
                else throws();
            }
        });
        s.map.set('mazetd.best.meadow', JSON.stringify({ score: 10, label: 'MAP 1 10' }));
        const board = createBestBoard(storage, TODAY);
        board.record('meadow', 50);
        expect(board.load('meadow')?.score).toBe(50);

        // A higher value appears in storage from elsewhere: the stored one wins.
        writable = true;
        s.map.set('mazetd.best.meadow', JSON.stringify({ score: 300, label: 'MAP 1 300' }));
        expect(board.load('meadow')?.score).toBe(300);
    });
});
