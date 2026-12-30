import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { P } from '../params';
import { bestLabel, recordRun, runRecord, stageAndHeight, titleBestText } from './best';

const TODAY = '2026-12-28';
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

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

const storeOf = (storage: () => KeyValueStorage | null) => new BestStore('minoclimb', { storage, today: () => TODAY });

const stored = (storage: { data: Record<string, string> }) => JSON.parse(storage.data['minoclimb.best']);

describe('best record values', () => {
    it('scores the stage above the height and labels the record without Japanese', () => {
        expect(runRecord(2, 9)).toEqual({ score: 2009, label: 'STAGE 2  ↑ 9' });
        expect(runRecord(1, 0)).toEqual({ score: 1000, label: 'STAGE 1  ↑ 0' });
        expect(runRecord(2, 9).label).not.toMatch(JAPANESE);
        expect(bestLabel(3, 15)).toBe('STAGE 3  ↑ 15');
    });

    it('scores any height of a higher stage above any height of a lower stage', () => {
        expect(runRecord(2, 0).score).toBeGreaterThan(runRecord(1, 15).score);
        expect(runRecord(3, 0).score).toBeGreaterThan(runRecord(2, 15).score);
    });

    it('keeps the height a whole number of cells, never below zero', () => {
        expect(runRecord(1, 9.7)).toEqual({ score: 1009, label: 'STAGE 1  ↑ 9' });
        expect(runRecord(1, -3)).toEqual({ score: 1000, label: 'STAGE 1  ↑ 0' });
    });

    it('splits a score back into stage and height, clamping values outside the record range', () => {
        expect(stageAndHeight(2009)).toEqual({ stage: 2, height: 9 });
        expect(stageAndHeight(1000)).toEqual({ stage: 1, height: 0 });
        expect(stageAndHeight(0)).toEqual({ stage: 1, height: 0 });
        expect(stageAndHeight(999)).toEqual({ stage: 1, height: 0 });
        expect(stageAndHeight(-40)).toEqual({ stage: 1, height: 0 });
        expect(stageAndHeight(5020)).toEqual({ stage: 5, height: 20 });
        expect(stageAndHeight(3999)).toEqual({ stage: 3, height: P.ROWS });
    });
});

describe('recording a finished run', () => {
    it('saves the first result, even at height 0, and shows it on the Title', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        recordRun(store, 1, 0);

        expect(stored(storage)).toEqual({ score: 1000, label: 'STAGE 1  ↑ 0', date: TODAY });
        expect(titleBestText(store)).toBe('BEST  STAGE 1  ↑ 0');
    });

    it('updates only for a higher height in the same stage', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        recordRun(store, 2, 9);
        const saved = storage.data['minoclimb.best'];

        recordRun(store, 2, 9);
        recordRun(store, 2, 8);
        expect(storage.data['minoclimb.best']).toBe(saved);
        expect(titleBestText(store)).toBe('BEST  STAGE 2  ↑ 9');

        recordRun(store, 2, 10);
        expect(stored(storage)).toEqual({ score: 2010, label: 'STAGE 2  ↑ 10', date: TODAY });
        expect(titleBestText(store)).toBe('BEST  STAGE 2  ↑ 10');
    });

    it('updates for a higher stage even with a lower height, and never for a lower stage afterwards', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        recordRun(store, 1, 15);
        recordRun(store, 2, 0);

        expect(stored(storage)).toEqual({ score: 2000, label: 'STAGE 2  ↑ 0', date: TODAY });

        recordRun(store, 1, 15);
        expect(stored(storage)).toEqual({ score: 2000, label: 'STAGE 2  ↑ 0', date: TODAY });
        expect(titleBestText(store)).toBe('BEST  STAGE 2  ↑ 0');
    });

    it('treats a corrupt stored value as no record and overwrites it with the next one', () => {
        for (const raw of ['not json', '{"score":"9","label":"x"}', '{"score":9}', 'null', '[]']) {
            const storage = memoryStorage({ 'minoclimb.best': raw });
            const store = storeOf(() => storage);
            expect(titleBestText(store)).toBeNull();

            recordRun(store, 1, 4);
            expect(stored(storage)).toEqual({ score: 1004, label: 'STAGE 1  ↑ 4', date: TODAY });
            expect(titleBestText(store)).toBe('BEST  STAGE 1  ↑ 4');
        }
    });

    it('keeps working without storage: no Title text, no exception, and the record lives for this page', () => {
        const store = storeOf(() => null);
        expect(titleBestText(store)).toBeNull();

        recordRun(store, 2, 3);
        expect(titleBestText(store)).toBe('BEST  STAGE 2  ↑ 3');
    });

    it('never throws when reading or writing throws and keeps the record in memory', () => {
        const throwingRead: KeyValueStorage = {
            getItem: () => {
                throw new Error('read failed');
            },
            setItem: () => {},
        };
        const readFails = storeOf(() => throwingRead);
        expect(titleBestText(readFails)).toBeNull();
        recordRun(readFails, 1, 5);
        expect(titleBestText(readFails)).toBe('BEST  STAGE 1  ↑ 5');

        const throwingWrite: KeyValueStorage = {
            getItem: () => null,
            setItem: () => {
                throw new Error('quota');
            },
        };
        const writeFails = storeOf(() => throwingWrite);
        recordRun(writeFails, 1, 6);
        expect(titleBestText(writeFails)).toBe('BEST  STAGE 1  ↑ 6');
    });
});

describe('a record saved by an older version with a Japanese label', () => {
    it('shows the English Title line built from the score, with no Japanese', () => {
        const storage = memoryStorage({
            'minoclimb.best': JSON.stringify({ score: 2009, label: '\u30b9\u30c6\u30fc\u30b8 2\u3000\u9ad8\u3055 9', date: TODAY }),
        });
        const store = storeOf(() => storage);
        const shown = titleBestText(store);
        expect(shown).toBe('BEST  STAGE 2  ↑ 9');
        expect(shown).not.toMatch(JAPANESE);
    });

    it('writes an English label the next time the record is beaten', () => {
        const storage = memoryStorage({
            'minoclimb.best': JSON.stringify({ score: 1005, label: '\u30b9\u30c6\u30fc\u30b8 1\u3000\u9ad8\u3055 5', date: TODAY }),
        });
        const store = storeOf(() => storage);
        recordRun(store, 3, 0);
        expect(stored(storage)).toEqual({ score: 3000, label: 'STAGE 3  ↑ 0', date: TODAY });
        expect(titleBestText(store)).toBe('BEST  STAGE 3  ↑ 0');
    });
});
