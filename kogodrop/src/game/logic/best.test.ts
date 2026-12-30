import { parseBest, type KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';
import {
    DIFFICULTIES,
    GAME_ID,
    OVERALL_KEY,
    accuracyPercent,
    bestLabel,
    createBestBoard,
    difficultyBestKey,
    recordAccuracy,
} from './best';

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

const boardOn = (storage: KeyValueStorage | null) =>
    createBestBoard(() => storage, () => '2026-12-30');

const saved = (key: string, score: number, label: string) =>
    memoryStorage({ [key]: JSON.stringify({ score, label, date: '2026-11-01' }) });

describe('best keys and labels', () => {
    it('uses kogodrop.best for the representative and one mode per difficulty', () => {
        expect(GAME_ID).toBe('kogodrop');
        expect(OVERALL_KEY).toBe('kogodrop.best');
        expect(DIFFICULTIES).toEqual(['easy', 'normal', 'hard']);
        expect(difficultyBestKey('easy')).toBe('kogodrop.best.easy');
        expect(difficultyBestKey('normal')).toBe('kogodrop.best.normal');
        expect(difficultyBestKey('hard')).toBe('kogodrop.best.hard');
    });

    it('computes accuracy as a percentage, and 0 when there are no questions', () => {
        expect(accuracyPercent(15, 20)).toBe(75);
        expect(accuracyPercent(0, 20)).toBe(0);
        expect(accuracyPercent(5, 0)).toBe(0);
    });

    it('puts the accuracy (one decimal) and the question count in the label', () => {
        expect(bestLabel(15, 20)).toBe('正答率 75.0% (20問)');
        expect(bestLabel(2, 3)).toBe('正答率 66.7% (3問)');
        expect(bestLabel(0, 30)).toBe('正答率 0.0% (30問)');
    });
});

describe('createBestBoard', () => {
    it('saves each difficulty under its own key and writes the highest as the representative', () => {
        const mem = memoryStorage();
        const board = boardOn(mem.storage);

        expect(board.record('easy', 10, 20)).toMatchObject({ isNew: true });
        expect(board.record('normal', 15, 20)).toMatchObject({ isNew: true });
        expect(board.record('hard', 12, 20)).toMatchObject({ isNew: true });

        expect(parseBest(mem.data.get('kogodrop.best.easy') ?? null)).toEqual({
            score: 50,
            label: '正答率 50.0% (20問)',
            date: '2026-12-30',
        });
        expect(parseBest(mem.data.get('kogodrop.best.normal') ?? null)).toEqual({
            score: 75,
            label: '正答率 75.0% (20問)',
            date: '2026-12-30',
        });
        expect(parseBest(mem.data.get('kogodrop.best.hard') ?? null)).toEqual({
            score: 60,
            label: '正答率 60.0% (20問)',
            date: '2026-12-30',
        });
        // The representative is the highest accuracy (normal), not the last played or the hardest.
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)).toEqual({
            score: 75,
            label: '正答率 75.0% (20問)',
            date: '2026-12-30',
        });
    });

    it('updates a difficulty record only when the accuracy is strictly above it', () => {
        const mem = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        mem.data.set('kogodrop.best', JSON.stringify({ score: 75, label: '正答率 75.0% (20問)', date: '2026-11-01' }));
        const board = boardOn(mem.storage);

        expect(board.record('normal', 15, 20)).toEqual({
            best: { score: 75, label: '正答率 75.0% (20問)', date: '2026-11-01' },
            isNew: false,
        });
        expect(board.record('normal', 14, 20)).toMatchObject({ isNew: false });
        expect(mem.writes()).toBe(0);

        expect(board.record('normal', 16, 20)).toEqual({
            best: { score: 80, label: '正答率 80.0% (20問)', date: '2026-12-30' },
            isNew: true,
        });
        // One write for the difficulty record, one for the representative it becomes.
        expect(mem.writes()).toBe(2);
        expect(parseBest(mem.data.get('kogodrop.best.normal') ?? null)?.score).toBe(80);
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)?.score).toBe(80);
    });

    it('does not let a lower difficulty record overwrite the representative', () => {
        const mem = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        const board = boardOn(mem.storage);

        expect(board.record('hard', 12, 20)).toMatchObject({ isNew: true });
        expect(parseBest(mem.data.get('kogodrop.best.hard') ?? null)?.score).toBe(60);
        // The representative is normal's higher record (with its date), not the 60 just saved.
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)).toEqual({
            score: 75,
            label: '正答率 75.0% (20問)',
            date: '2026-11-01',
        });
    });

    it('moves the representative to a difficulty with a higher accuracy', () => {
        const mem = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        mem.data.set('kogodrop.best', JSON.stringify({ score: 75, label: '正答率 75.0% (20問)', date: '2026-11-01' }));
        const board = boardOn(mem.storage);

        board.record('easy', 18, 20);
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)).toEqual({
            score: 90,
            label: '正答率 90.0% (20問)',
            date: '2026-12-30',
        });
    });

    it('keeps the existing representative on an equal accuracy', () => {
        const mem = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        mem.data.set('kogodrop.best', JSON.stringify({ score: 75, label: '正答率 75.0% (20問)', date: '2026-11-01' }));
        const board = boardOn(mem.storage);

        expect(board.record('easy', 3, 4)).toMatchObject({ isNew: true });
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)).toEqual({
            score: 75,
            label: '正答率 75.0% (20問)',
            date: '2026-11-01',
        });
    });

    it.each([
        ['missing', undefined],
        ['broken', 'not json'],
        ['stale (lower)', JSON.stringify({ score: 50, label: '正答率 50.0% (20問)', date: '2026-10-01' })],
    ])('restores a %s representative on an equal or lower accuracy round', (_name, overall) => {
        const mem = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        if (overall !== undefined) mem.data.set('kogodrop.best', overall);
        const board = boardOn(mem.storage);

        expect(board.record('normal', 15, 20)).toEqual({
            best: { score: 75, label: '正答率 75.0% (20問)', date: '2026-11-01' },
            isNew: false,
        });
        // Only the representative is written; the difficulty record stays as it was.
        expect(mem.writes()).toBe(1);
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)).toEqual({
            score: 75,
            label: '正答率 75.0% (20問)',
            date: '2026-11-01',
        });
        expect(parseBest(mem.data.get('kogodrop.best.normal') ?? null)).toEqual({
            score: 75,
            label: '正答率 75.0% (20問)',
            date: '2026-11-01',
        });
    });

    it('loads the saved record of one difficulty and null when there is none', () => {
        const mem = saved('kogodrop.best.hard', 80, '正答率 80.0% (20問)');
        const board = boardOn(mem.storage);
        expect(board.load('hard')).toEqual({ score: 80, label: '正答率 80.0% (20問)', date: '2026-11-01' });
        expect(board.load('easy')).toBeNull();
    });

    it('treats broken values as no record and overwrites them on the next record', () => {
        const mem = memoryStorage({
            'kogodrop.best.normal': 'not json',
            'kogodrop.best': '{"score":"x","label":1}',
        });
        const board = boardOn(mem.storage);
        expect(board.load('normal')).toBeNull();

        expect(board.record('normal', 10, 20)).toMatchObject({ isNew: true });
        expect(parseBest(mem.data.get('kogodrop.best.normal') ?? null)).toEqual({
            score: 50,
            label: '正答率 50.0% (20問)',
            date: '2026-12-30',
        });
        expect(parseBest(mem.data.get('kogodrop.best') ?? null)?.score).toBe(50);
    });

    it('does not record when there are no questions', () => {
        const mem = memoryStorage();
        const board = boardOn(mem.storage);
        expect(board.record('normal', 0, 0)).toEqual({ best: null, isNew: false });
        expect(mem.writes()).toBe(0);

        const withBest = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        expect(boardOn(withBest.storage).record('normal', 0, 0)).toEqual({
            best: { score: 75, label: '正答率 75.0% (20問)', date: '2026-11-01' },
            isNew: false,
        });
        expect(withBest.writes()).toBe(0);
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
    ])('keeps playing and keeps the best in memory when %s', (_name, storage) => {
        const board = boardOn(storage);
        expect(board.record('normal', 10, 20)).toEqual({
            best: { score: 50, label: '正答率 50.0% (20問)', date: '2026-12-30' },
            isNew: true,
        });
        expect(board.record('normal', 5, 20)).toEqual({
            best: { score: 50, label: '正答率 50.0% (20問)', date: '2026-12-30' },
            isNew: false,
        });
        expect(board.load('normal')?.score).toBe(50);
    });

    it('keeps the representative in memory across difficulties when writes fail', () => {
        const noPersist: KeyValueStorage = { getItem: () => null, setItem: () => { throw new Error('full'); } };
        const board = boardOn(noPersist);
        expect(board.record('normal', 10, 20).isNew).toBe(true);
        expect(board.record('hard', 12, 20).isNew).toBe(true);
        expect(board.record('hard', 11, 20).isNew).toBe(false);
        expect(board.record('hard', 13, 20).isNew).toBe(true);
        expect(board.load('normal')?.score).toBe(50);
        expect(board.load('hard')?.score).toBe(65);
    });
});

describe('recordAccuracy', () => {
    it('returns the new-record row with accuracy and question count', () => {
        const board = boardOn(memoryStorage().storage);
        expect(recordAccuracy(board, 'normal', 15, 20)).toEqual({
            text: '新記録！ 自己ベスト 正答率 75.0% (20問)',
            isNew: true,
        });
    });

    it('returns the saved best row without the new-record mark on a lower or equal accuracy', () => {
        const mem = saved('kogodrop.best.normal', 75, '正答率 75.0% (20問)');
        const board = boardOn(mem.storage);
        expect(recordAccuracy(board, 'normal', 15, 20)).toEqual({
            text: '自己ベスト 正答率 75.0% (20問)',
            isNew: false,
        });
        expect(recordAccuracy(board, 'normal', 14, 20)).toEqual({
            text: '自己ベスト 正答率 75.0% (20問)',
            isNew: false,
        });
    });

    it('shows no record with no questions', () => {
        const board = boardOn(memoryStorage().storage);
        expect(recordAccuracy(board, 'normal', 0, 0)).toEqual({ text: '自己ベスト ---', isNew: false });
    });
});
