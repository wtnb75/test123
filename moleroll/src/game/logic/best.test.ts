import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from 'best-store';
import { BestRecords, bestLabel, bestSecondsText, stageMode, legacyStageKey, GAME_ID, NEW_BEST_TEXT } from './best';

const TODAY = '2026-12-27';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
    const data = { ...initial };
    return {
        data,
        getItem: (key) => data[key] ?? null,
        setItem: (key, value) => {
            data[key] = value;
        },
    };
}

const recordsOf = (storage: () => KeyValueStorage | null) => new BestRecords(storage, () => TODAY);

const stored = (storage: { data: Record<string, string> }, key: string) => JSON.parse(storage.data[key]);

describe('best record identifiers and text', () => {
    it('uses one best-store mode per stage, with the legacy key of an earlier page', () => {
        expect(GAME_ID).toBe('moleroll');
        expect(stageMode(1)).toBe('stage1');
        expect(stageMode(2)).toBe('stage2');
        expect(stageMode(3)).toBe('stage3');
        expect(stageMode(9)).toBe('stage1');
        expect(legacyStageKey(1)).toBe('moleroll-stage1.best');
        expect(legacyStageKey(9)).toBe('moleroll-stage1.best');
    });

    it('labels a record with the stage and the remaining seconds', () => {
        expect(bestLabel(1, 13)).toBe('STAGE 1 のこり 13秒');
        expect(bestLabel(3, 0)).toBe('STAGE 3 のこり 0秒');
        expect(bestLabel(0, 7)).toBe('STAGE 1 のこり 7秒');
    });

    it('formats the Result best row, with a dash when there is no record', () => {
        expect(bestSecondsText(null)).toBe('自己ベスト ---');
        expect(bestSecondsText(13)).toBe('自己ベスト のこり 13秒');
        expect(NEW_BEST_TEXT).toBe('NEW BEST!');
    });
});

describe('recording a clear', () => {
    it('saves the rounded-up remaining seconds on the first clear and marks it as new best', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        expect(records.finish(1, 'clear', 12.3)).toEqual({ text: 'NEW BEST! のこり 13秒', isNew: true });
        const expected = { score: 13, label: 'STAGE 1 のこり 13秒', date: TODAY };
        expect(stored(storage, 'moleroll.best.stage1')).toEqual(expected);
        expect(stored(storage, 'moleroll.best')).toEqual(expected);
        expect(records.stageBest(1)).toBe(13);
        expect(records.titleText()).toBe('自己ベスト 1:13秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
    });

    it('records a clear with no seconds left as zero', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        expect(records.finish(1, 'clear', 0)).toEqual({ text: 'NEW BEST! のこり 0秒', isNew: true });
        expect(stored(storage, 'moleroll.best.stage1')).toEqual({ score: 0, label: 'STAGE 1 のこり 0秒', date: TODAY });
    });

    it('updates only when the displayed seconds are strictly higher', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        records.finish(1, 'clear', 12.2); // 13
        const saved = storage.data['moleroll.best.stage1'];
        const latest = storage.data['moleroll.best'];

        expect(records.finish(1, 'clear', 12.9)).toEqual({ text: '自己ベスト のこり 13秒', isNew: false });
        expect(records.finish(1, 'clear', 11)).toEqual({ text: '自己ベスト のこり 13秒', isNew: false });
        expect(storage.data['moleroll.best.stage1']).toBe(saved);
        expect(storage.data['moleroll.best']).toBe(latest);

        expect(records.finish(1, 'clear', 13.01)).toEqual({ text: 'NEW BEST! のこり 14秒', isNew: true });
        expect(stored(storage, 'moleroll.best.stage1')).toEqual({
            score: 14,
            label: 'STAGE 1 のこり 14秒',
            date: TODAY,
        });
        expect(stored(storage, 'moleroll.best')).toEqual({
            score: 14,
            label: 'STAGE 1 のこり 14秒',
            date: TODAY,
        });
    });

    it('does not record a failed play and shows the saved best instead', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        expect(records.finish(1, 'fail', 44)).toEqual({ text: '自己ベスト ---', isNew: false });
        expect(storage.data).toEqual({});

        records.finish(1, 'clear', 10);
        const saved = storage.data['moleroll.best.stage1'];
        const latest = storage.data['moleroll.best'];
        expect(records.finish(1, 'fail', 40)).toEqual({ text: '自己ベスト のこり 10秒', isNew: false });
        expect(storage.data['moleroll.best.stage1']).toBe(saved);
        expect(storage.data['moleroll.best']).toBe(latest);
    });

    it('keeps a separate record per stage and puts the latest updated record in moleroll.best', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        records.finish(1, 'clear', 10);
        records.finish(2, 'clear', 5.1); // 6, lower than stage 1 but the latest update
        expect(records.stageBest(1)).toBe(10);
        expect(records.stageBest(2)).toBe(6);
        expect(records.stageBest(3)).toBeNull();
        expect(stored(storage, 'moleroll.best.stage1')).toMatchObject({ score: 10, label: 'STAGE 1 のこり 10秒' });
        expect(stored(storage, 'moleroll.best.stage2')).toMatchObject({ score: 6, label: 'STAGE 2 のこり 6秒' });
        expect(stored(storage, 'moleroll.best')).toMatchObject({ score: 6, label: 'STAGE 2 のこり 6秒' });

        expect(records.finish(2, 'clear', 5)).toEqual({ text: '自己ベスト のこり 6秒', isNew: false });
        expect(stored(storage, 'moleroll.best')).toMatchObject({ score: 6, label: 'STAGE 2 のこり 6秒' });

        expect(records.finish(3, 'clear', 7.9)).toEqual({ text: 'NEW BEST! のこり 8秒', isNew: true });
        expect(records.stageBest(3)).toBe(8);
        expect(stored(storage, 'moleroll.best')).toMatchObject({ score: 8, label: 'STAGE 3 のこり 8秒' });
        expect(records.titleText()).toBe('自己ベスト 1:10秒 2:6秒 3:8秒 4:--\n5:-- 6:-- 7:-- 8:--');
    });

    it('saves stages 4 to 8 under their own keys and shows them on the two Title lines', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        expect(records.finish(4, 'clear', 5.2)).toEqual({ text: 'NEW BEST! のこり 6秒', isNew: true });
        expect(records.titleText()).toBe('自己ベスト 1:-- 2:-- 3:-- 4:6秒\n5:-- 6:-- 7:-- 8:--');
        expect(records.finish(5, 'clear', 4.9)).toEqual({ text: 'NEW BEST! のこり 5秒', isNew: true });
        expect(records.finish(6, 'clear', 3.1)).toEqual({ text: 'NEW BEST! のこり 4秒', isNew: true });
        expect(records.finish(7, 'clear', 2.2)).toEqual({ text: 'NEW BEST! のこり 3秒', isNew: true });
        expect(records.finish(8, 'clear', 1.1)).toEqual({ text: 'NEW BEST! のこり 2秒', isNew: true });
        expect(stored(storage, 'moleroll.best.stage4')).toMatchObject({ score: 6, label: 'STAGE 4 のこり 6秒' });
        expect(stored(storage, 'moleroll.best.stage5')).toMatchObject({ score: 5, label: 'STAGE 5 のこり 5秒' });
        expect(stored(storage, 'moleroll.best.stage6')).toMatchObject({ score: 4, label: 'STAGE 6 のこり 4秒' });
        expect(stored(storage, 'moleroll.best.stage7')).toMatchObject({ score: 3, label: 'STAGE 7 のこり 3秒' });
        expect(stored(storage, 'moleroll.best.stage8')).toMatchObject({ score: 2, label: 'STAGE 8 のこり 2秒' });
        expect(records.titleText()).toBe('自己ベスト 1:-- 2:-- 3:-- 4:6秒\n5:5秒 6:4秒 7:3秒 8:2秒');
    });

    it('treats an invalid stage number as stage 1', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        records.finish(1, 'clear', 9);
        expect(records.stageBest(9)).toBe(9);
        expect(records.finish(0, 'clear', 8)).toEqual({ text: '自己ベスト のこり 9秒', isNew: false });
    });

    it('reads a record saved by an earlier page', () => {
        const storage = memoryStorage({
            'moleroll.best.stage1': '{"score":20,"label":"STAGE 1 のこり 20秒"}',
        });
        const records = recordsOf(() => storage);
        expect(records.titleText()).toBe('自己ベスト 1:20秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
        expect(records.finish(1, 'clear', 12)).toEqual({ text: '自己ベスト のこり 20秒', isNew: false });
        expect(records.finish(1, 'clear', 21)).toEqual({ text: 'NEW BEST! のこり 21秒', isNew: true });
    });

    it('replaces a corrupted saved value with the new record', () => {
        const storage = memoryStorage({ 'moleroll.best.stage1': 'garbage', 'moleroll.best': '{"score":"x"}' });
        const records = recordsOf(() => storage);
        expect(records.stageBest(1)).toBeNull();
        expect(records.finish(1, 'clear', 8.1)).toEqual({ text: 'NEW BEST! のこり 9秒', isNew: true });
        expect(stored(storage, 'moleroll.best.stage1')).toEqual({
            score: 9,
            label: 'STAGE 1 のこり 9秒',
            date: TODAY,
        });
        expect(stored(storage, 'moleroll.best')).toEqual({ score: 9, label: 'STAGE 1 のこり 9秒', date: TODAY });
    });

    it('does not record a clear whose time is not a finite number and keeps the saved best', () => {
        const storage = memoryStorage();
        const records = recordsOf(() => storage);
        records.finish(1, 'clear', 10);
        const saved = storage.data['moleroll.best.stage1'];
        expect(records.finish(1, 'clear', Number.NaN)).toEqual({ text: '自己ベスト のこり 10秒', isNew: false });
        expect(storage.data['moleroll.best.stage1']).toBe(saved);
    });
});

describe('legacy stage records (moleroll-stage<n>.best)', () => {
    it('shows a legacy record and saves the next clear under the new key without deleting the old one', () => {
        const legacy = '{"score":20,"label":"STAGE 1 のこり 20秒"}';
        const storage = memoryStorage({ 'moleroll-stage1.best': legacy });
        const records = recordsOf(() => storage);
        expect(records.stageBest(1)).toBe(20);
        expect(records.titleText()).toBe('自己ベスト 1:20秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');

        expect(records.finish(1, 'clear', 12)).toEqual({ text: '自己ベスト のこり 20秒', isNew: false });
        expect(storage.data['moleroll.best.stage1']).toBeUndefined();
        expect(storage.data['moleroll.best']).toBeUndefined();
        expect(storage.data['moleroll-stage1.best']).toBe(legacy);

        expect(records.finish(1, 'clear', 20.1)).toEqual({ text: 'NEW BEST! のこり 21秒', isNew: true });
        expect(stored(storage, 'moleroll.best.stage1')).toEqual({
            score: 21,
            label: 'STAGE 1 のこり 21秒',
            date: TODAY,
        });
        expect(stored(storage, 'moleroll.best')).toEqual({
            score: 21,
            label: 'STAGE 1 のこり 21秒',
            date: TODAY,
        });
        expect(storage.data['moleroll-stage1.best']).toBe(legacy);
        expect(records.stageBest(1)).toBe(21);
    });

    it('uses the larger score when both keys exist and leaves the legacy key as it is', () => {
        const legacy = '{"score":20,"label":"STAGE 1 のこり 20秒"}';
        const storage = memoryStorage({
            'moleroll-stage1.best': legacy,
            'moleroll.best.stage1': '{"score":10,"label":"STAGE 1 のこり 10秒"}',
        });
        const records = recordsOf(() => storage);
        expect(records.stageBest(1)).toBe(20);
        expect(records.finish(1, 'clear', 15)).toEqual({ text: '自己ベスト のこり 20秒', isNew: false });
        expect(storage.data['moleroll-stage1.best']).toBe(legacy);

        expect(records.finish(1, 'clear', 25)).toEqual({ text: 'NEW BEST! のこり 25秒', isNew: true });
        expect(stored(storage, 'moleroll.best.stage1')).toMatchObject({ score: 25 });
        expect(storage.data['moleroll-stage1.best']).toBe(legacy);
    });

    it('uses the new key when its score is larger than the legacy key', () => {
        const legacy = '{"score":10,"label":"STAGE 1 のこり 10秒"}';
        const storage = memoryStorage({
            'moleroll-stage1.best': legacy,
            'moleroll.best.stage1': '{"score":30,"label":"STAGE 1 のこり 30秒"}',
        });
        const records = recordsOf(() => storage);
        expect(records.stageBest(1)).toBe(30);
        expect(records.finish(1, 'clear', 20)).toEqual({ text: '自己ベスト のこり 30秒', isNew: false });
        expect(storage.data['moleroll-stage1.best']).toBe(legacy);
        expect(stored(storage, 'moleroll.best.stage1')).toMatchObject({ score: 30, label: 'STAGE 1 のこり 30秒' });
    });

    it('treats a broken legacy record as no record without throwing', () => {
        for (const raw of ['garbage', '{"score":"x","label":"STAGE 1"}', '{"score":null,"label":"x"}', '[]']) {
            const storage = memoryStorage({ 'moleroll-stage1.best': raw });
            const records = recordsOf(() => storage);
            expect(records.stageBest(1)).toBeNull();
            expect(records.titleText()).toBe('自己ベスト 1:-- 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
            expect(records.finish(1, 'clear', 9)).toEqual({ text: 'NEW BEST! のこり 9秒', isNew: true });
            expect(stored(storage, 'moleroll.best.stage1')).toMatchObject({ score: 9 });
        }
    });
});

describe('a storage that fails', () => {
    const throwing: KeyValueStorage = {
        getItem: () => {
            throw new Error('denied');
        },
        setItem: () => {
            throw new Error('quota');
        },
    };

    it('still returns the Result row and the Title text and keeps the record in memory', () => {
        const records = recordsOf(() => throwing);
        expect(records.titleText()).toBe('自己ベスト 1:-- 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
        expect(records.finish(1, 'fail', 30)).toEqual({ text: '自己ベスト ---', isNew: false });
        expect(records.finish(1, 'clear', 12.2)).toEqual({ text: 'NEW BEST! のこり 13秒', isNew: true });
        expect(records.titleText()).toBe('自己ベスト 1:13秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
        expect(records.finish(1, 'clear', 11)).toEqual({ text: '自己ベスト のこり 13秒', isNew: false });
        expect(records.finish(1, 'clear', 14)).toEqual({ text: 'NEW BEST! のこり 14秒', isNew: true });
        expect(records.titleText()).toBe('自己ベスト 1:14秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
    });

    it('handles a storage accessor that throws', () => {
        const records = recordsOf(() => {
            throw new Error('SecurityError');
        });
        expect(records.finish(1, 'clear', 3)).toEqual({ text: 'NEW BEST! のこり 3秒', isNew: true });
        expect(records.titleText()).toBe('自己ベスト 1:3秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
    });

    it('works without any storage, keeping the records in memory', () => {
        const records = recordsOf(() => null);
        expect(records.finish(2, 'clear', 9.2)).toEqual({ text: 'NEW BEST! のこり 10秒', isNew: true });
        expect(records.titleText()).toBe('自己ベスト 1:-- 2:10秒 3:-- 4:--\n5:-- 6:-- 7:-- 8:--');
        expect(records.finish(2, 'fail', 0)).toEqual({ text: '自己ベスト のこり 10秒', isNew: false });
    });
});

describe('default storage and date', () => {
    it('uses the browser storage and today\'s date when none are given', () => {
        const fake = memoryStorage();
        Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true });
        try {
            const records = new BestRecords();
            expect(records.finish(1, 'clear', 5.2)).toEqual({ text: 'NEW BEST! のこり 6秒', isNew: true });
            const saved = stored(fake, 'moleroll.best.stage1');
            expect(saved).toMatchObject({ score: 6, label: 'STAGE 1 のこり 6秒' });
            expect(saved.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            expect(stored(fake, 'moleroll.best')).toEqual(saved);
        } finally {
            Reflect.deleteProperty(globalThis, 'localStorage');
        }
    });
});
