import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { titleBestText, recordRun, runRecord } from './best';

const TODAY = '2026-12-28';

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
    it('scores the stage above the height and labels the record for the card and the Title', () => {
        const gap = String.fromCharCode(0x3000); // one full-width space, like the HUD line
        expect(runRecord(2, 9)).toEqual({ score: 2009, label: `ステージ 2${gap}高さ 9` });
        expect(runRecord(1, 0)).toEqual({ score: 1000, label: `ステージ 1${gap}高さ 0` });
    });

    it('scores any height of a higher stage above any height of a lower stage', () => {
        expect(runRecord(2, 0).score).toBeGreaterThan(runRecord(1, 15).score);
        expect(runRecord(3, 0).score).toBeGreaterThan(runRecord(2, 15).score);
    });

    it('keeps the height a whole number of cells, never below zero', () => {
        expect(runRecord(1, 9.7)).toEqual({ score: 1009, label: 'ステージ 1　高さ 9' });
        expect(runRecord(1, -3)).toEqual({ score: 1000, label: 'ステージ 1　高さ 0' });
    });
});

describe('recording a finished run', () => {
    it('saves the first result, even at height 0, and shows it on the Title', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        recordRun(store, 1, 0);

        expect(stored(storage)).toEqual({ score: 1000, label: 'ステージ 1　高さ 0', date: TODAY });
        expect(titleBestText(store)).toBe('最高 ステージ 1　高さ 0');
    });

    it('updates only for a higher height in the same stage', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        recordRun(store, 2, 9);
        const saved = storage.data['minoclimb.best'];

        recordRun(store, 2, 9);
        recordRun(store, 2, 8);
        expect(storage.data['minoclimb.best']).toBe(saved);
        expect(titleBestText(store)).toBe('最高 ステージ 2　高さ 9');

        recordRun(store, 2, 10);
        expect(stored(storage)).toEqual({ score: 2010, label: 'ステージ 2　高さ 10', date: TODAY });
        expect(titleBestText(store)).toBe('最高 ステージ 2　高さ 10');
    });

    it('updates for a higher stage even with a lower height, and never for a lower stage afterwards', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        recordRun(store, 1, 15);
        recordRun(store, 2, 0);

        expect(stored(storage)).toEqual({ score: 2000, label: 'ステージ 2　高さ 0', date: TODAY });

        recordRun(store, 1, 15);
        expect(stored(storage)).toEqual({ score: 2000, label: 'ステージ 2　高さ 0', date: TODAY });
        expect(titleBestText(store)).toBe('最高 ステージ 2　高さ 0');
    });

    it('treats a corrupt stored value as no record and overwrites it with the next one', () => {
        for (const raw of ['not json', '{"score":"9","label":"x"}', '{"score":9}', 'null', '[]']) {
            const storage = memoryStorage({ 'minoclimb.best': raw });
            const store = storeOf(() => storage);
            expect(titleBestText(store)).toBeNull();

            recordRun(store, 1, 4);
            expect(stored(storage)).toEqual({ score: 1004, label: 'ステージ 1　高さ 4', date: TODAY });
            expect(titleBestText(store)).toBe('最高 ステージ 1　高さ 4');
        }
    });

    it('keeps working without storage: no Title text, no exception, and the record lives for this page', () => {
        const store = storeOf(() => null);
        expect(titleBestText(store)).toBeNull();

        recordRun(store, 2, 3);
        expect(titleBestText(store)).toBe('最高 ステージ 2　高さ 3');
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
        expect(titleBestText(readFails)).toBe('最高 ステージ 1　高さ 5');

        const throwingWrite: KeyValueStorage = {
            getItem: () => null,
            setItem: () => {
                throw new Error('quota');
            },
        };
        const writeFails = storeOf(() => throwingWrite);
        recordRun(writeFails, 1, 6);
        expect(titleBestText(writeFails)).toBe('最高 ステージ 1　高さ 6');
    });
});
