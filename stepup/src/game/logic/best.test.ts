import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { bestRowText, NEW_BEST_TEXT, recordRun, runRecord, scoreLabel, titleBestText } from './best';

class MapStorage implements KeyValueStorage {
    map = new Map<string, string>();
    sets = 0;
    gets = 0;
    getItem(key: string) {
        this.gets++;
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.sets++;
        this.map.set(key, value);
    }
}

const KEY = 'stepup.best';
const newStore = (s: KeyValueStorage | null = new MapStorage()) =>
    new BestStore('stepup', { storage: () => s, today: () => '2026-01-02' });
const JAPANESE = /[ぁ-んァ-ン一-龯]/;

describe('runRecord (what a run saves; docs/spec.md "自己ベスト（記録）")', () => {
    it('saves a stage 1 failure as its height, labelled "STAGE 1 ↑<h>"', () => {
        expect(runRecord('hit', 137)).toEqual({ score: 137, label: 'STAGE 1 ↑137' });
        expect(runRecord('left-behind', 12)).toEqual({ score: 12, label: 'STAGE 1 ↑12' });
    });

    it('saves a stage 1 clear as 201, labelled "STAGE 1 CLEAR"', () => {
        expect(runRecord('clear', 200)).toEqual({ score: 201, label: 'STAGE 1 CLEAR' });
    });

    it('saves a failure that reached the goal height as the goal height (below a clear)', () => {
        const failed = runRecord('hit', 200)!;
        const cleared = runRecord('clear', 200)!;
        expect(failed).toEqual({ score: 200, label: 'STAGE 1 ↑200' });
        expect(cleared.score).toBeGreaterThan(failed.score);
    });

    it('saves stage 2 and stage 3 results with a score that beats every lower stage', () => {
        expect(runRecord('hit', 137, 2)).toEqual({ score: 1137, label: 'STAGE 2 ↑137' });
        expect(runRecord('clear', 220, 2)).toEqual({ score: 1221, label: 'STAGE 2 CLEAR' });
        expect(runRecord('hit', 137, 3)).toEqual({ score: 2137, label: 'STAGE 3 ↑137' });
        expect(runRecord('clear', 240, 3)).toEqual({ score: 2241, label: 'ALL CLEAR' });
        expect(runRecord('hit', 1, 2)!.score).toBeGreaterThan(runRecord('clear', 200, 1)!.score);
        expect(runRecord('hit', 1, 3)!.score).toBeGreaterThan(runRecord('clear', 220, 2)!.score);
    });

    it('keeps a clear above every height of its stage and below the next stage\'s 1 m', () => {
        for (const [stage, goal] of [
            [1, 200],
            [2, 220],
            [3, 240],
        ] as const) {
            const cleared = runRecord('clear', goal, stage)!.score;
            expect(cleared).toBeGreaterThan(runRecord('hit', goal, stage)!.score);
            if (stage < 3) expect(cleared).toBeLessThan(runRecord('hit', 1, stage + 1)!.score);
        }
    });

    it('does not record 0 m on any stage but records 1 m (boundary)', () => {
        for (const stage of [1, 2, 3]) {
            expect(runRecord('hit', 0, stage)).toBeNull();
            expect(runRecord('left-behind', 0, stage)).toBeNull();
            expect(runRecord('hit', 1, stage)).toEqual({
                score: (stage - 1) * 1000 + 1,
                label: `STAGE ${stage} ↑1`,
            });
        }
    });

    it('falls back to stage 1 for an unknown stage number', () => {
        expect(runRecord('hit', 137, 9)).toEqual({ score: 137, label: 'STAGE 1 ↑137' });
    });

    it('does not record a non-finite height', () => {
        expect(runRecord('hit', Number.NaN)).toBeNull();
    });
});

describe('scoreLabel / bestRowText (display built from the score)', () => {
    it('builds the saved label and the row from the stage, the height and the clear', () => {
        expect(scoreLabel(137)).toBe('STAGE 1 ↑137');
        expect(scoreLabel(201)).toBe('STAGE 1 CLEAR');
        expect(scoreLabel(1137)).toBe('STAGE 2 ↑137');
        expect(scoreLabel(1221)).toBe('STAGE 2 CLEAR');
        expect(scoreLabel(2137)).toBe('STAGE 3 ↑137');
        expect(scoreLabel(2241)).toBe('ALL CLEAR');
        expect(bestRowText(137)).toBe('BEST STAGE 1 ↑137');
        expect(bestRowText(201)).toBe('BEST STAGE 1 CLEAR');
        expect(bestRowText(1137)).toBe('BEST STAGE 2 ↑137');
        expect(bestRowText(1221)).toBe('BEST STAGE 2 CLEAR');
        expect(bestRowText(2137)).toBe('BEST STAGE 3 ↑137');
        expect(bestRowText(2241)).toBe('BEST ALL CLEAR');
    });

    it('handles out-of-range scores by clamping to the first and last stage', () => {
        expect(bestRowText(0)).toBe('BEST STAGE 1 ↑0');
        expect(bestRowText(-5)).toBe('BEST STAGE 1 ↑0');
        expect(bestRowText(9999)).toBe('BEST ALL CLEAR');
    });

    it('uses only English words, numbers and the arrow (never Japanese)', () => {
        for (const score of [137, 201, 1137, 1221, 2137, 2241]) {
            expect(scoreLabel(score)).not.toMatch(JAPANESE);
            expect(bestRowText(score)).not.toMatch(JAPANESE);
        }
    });
});

describe('recordRun (the row Result shows)', () => {
    it('shows NEW BEST! and saves { score, label } under stepup.best on the first record', () => {
        const s = new MapStorage();
        const row = recordRun(newStore(s), 'hit', 137);
        expect(row).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ score: 137, label: 'STAGE 1 ↑137', date: '2026-01-02' });
    });

    it('shows the saved best, not NEW BEST!, on a tie or a lower height', () => {
        const store = newStore();
        recordRun(store, 'hit', 137);
        expect(recordRun(store, 'hit', 137)).toEqual({ text: 'BEST STAGE 1 ↑137', isNew: false });
        expect(recordRun(store, 'left-behind', 136)).toEqual({ text: 'BEST STAGE 1 ↑137', isNew: false });
    });

    it('shows NEW BEST! again when the height is exceeded by one', () => {
        const store = newStore();
        recordRun(store, 'hit', 137);
        expect(recordRun(store, 'hit', 138)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(titleBestText(store)).toBe('BEST STAGE 1 ↑138');
    });

    it('treats a clear after a 200 m failure as a new best, and never lets a later failure replace a clear', () => {
        const store = newStore();
        expect(recordRun(store, 'hit', 200)?.isNew).toBe(true);
        expect(recordRun(store, 'clear', 200)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(titleBestText(store)).toBe('BEST STAGE 1 CLEAR');
        expect(recordRun(store, 'hit', 200)).toEqual({ text: 'BEST STAGE 1 CLEAR', isNew: false });
        expect(recordRun(store, 'left-behind', 199)).toEqual({ text: 'BEST STAGE 1 CLEAR', isNew: false });
        expect(recordRun(store, 'clear', 200)).toEqual({ text: 'BEST STAGE 1 CLEAR', isNew: false });
    });

    it('records stage 2 and stage 3 failures and clears and beats them by stage regardless of height', () => {
        const store = newStore();
        recordRun(store, 'clear', 200, 1);
        expect(recordRun(store, 'hit', 1, 2)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(titleBestText(store)).toBe('BEST STAGE 2 ↑1');
        expect(recordRun(store, 'clear', 220, 2)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(titleBestText(store)).toBe('BEST STAGE 2 CLEAR');
        expect(recordRun(store, 'clear', 200, 1)).toEqual({ text: 'BEST STAGE 2 CLEAR', isNew: false });
        expect(recordRun(store, 'hit', 200, 1)).toEqual({ text: 'BEST STAGE 2 CLEAR', isNew: false });
        expect(recordRun(store, 'hit', 1, 3)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(recordRun(store, 'clear', 220, 2)).toEqual({ text: 'BEST STAGE 3 ↑1', isNew: false });
        expect(recordRun(store, 'clear', 240, 3)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(titleBestText(store)).toBe('BEST ALL CLEAR');
        expect(recordRun(store, 'hit', 240, 3)).toEqual({ text: 'BEST ALL CLEAR', isNew: false });
    });

    it('saves the stage 2/3 label in English', () => {
        const s = new MapStorage();
        const store = newStore(s);
        recordRun(store, 'hit', 137, 2);
        expect(JSON.parse(s.map.get(KEY)!).label).toBe('STAGE 2 ↑137');
        recordRun(store, 'clear', 240, 3);
        expect(JSON.parse(s.map.get(KEY)!).label).toBe('ALL CLEAR');
        expect(JSON.parse(s.map.get(KEY)!).score).toBe(2241);
    });

    it('reads a legacy record (height, 201, Japanese label) as a stage 1 record and builds the row from the score', () => {
        const s = new MapStorage();
        s.map.set(KEY, JSON.stringify({ score: 137, label: '137 m' }));
        expect(titleBestText(newStore(s))).toBe('BEST STAGE 1 ↑137');
        expect(recordRun(newStore(s), 'hit', 136)).toEqual({ text: 'BEST STAGE 1 ↑137', isNew: false });
        s.map.set(KEY, JSON.stringify({ score: 201, label: '200 m クリア' }));
        expect(titleBestText(newStore(s))).toBe('BEST STAGE 1 CLEAR');
        expect(recordRun(newStore(s), 'hit', 200)).toEqual({ text: 'BEST STAGE 1 CLEAR', isNew: false });
    });

    it('with 0 m and no record: saves nothing and shows no row', () => {
        const s = new MapStorage();
        expect(recordRun(newStore(s), 'hit', 0)).toBeNull();
        expect(s.sets).toBe(0);
    });

    it('with 0 m and an existing record: saves nothing and shows the saved best', () => {
        const store = newStore();
        recordRun(store, 'hit', 50);
        expect(recordRun(store, 'left-behind', 0)).toEqual({ text: 'BEST STAGE 1 ↑50', isNew: false });
        expect(recordRun(store, 'hit', 0, 2)).toEqual({ text: 'BEST STAGE 1 ↑50', isNew: false });
    });

    it('writes at most once per call (once per Result)', () => {
        const s = new MapStorage();
        const store = newStore(s);
        recordRun(store, 'hit', 10);
        expect(s.sets).toBe(1);
        recordRun(store, 'hit', 5);
        expect(s.sets).toBe(1);
    });

    it('keeps working when the storage is unavailable (memory only)', () => {
        const store = newStore(null);
        expect(recordRun(store, 'hit', 30)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(recordRun(store, 'hit', 20)).toEqual({ text: 'BEST STAGE 1 ↑30', isNew: false });
    });

    it('keeps working when reading and writing the storage throw (memory only)', () => {
        const throwing: KeyValueStorage = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('full');
            },
        };
        const store = newStore(throwing);
        expect(recordRun(store, 'hit', 30)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
        expect(titleBestText(store)).toBe('BEST STAGE 1 ↑30');
    });

    it('treats a broken stored value as no record', () => {
        const s = new MapStorage();
        s.map.set(KEY, '{broken');
        expect(titleBestText(newStore(s))).toBeNull();
        expect(recordRun(newStore(s), 'hit', 5)).toEqual({ text: NEW_BEST_TEXT, isNew: true });
    });
});

describe('titleBestText (the row Title shows)', () => {
    it('is null without a record', () => {
        expect(titleBestText(newStore())).toBeNull();
    });

    it('reads the store on every call, so Title shows the latest record after coming back from Result', () => {
        const s = new MapStorage();
        const store = newStore(s);
        expect(titleBestText(store)).toBeNull();
        recordRun(store, 'hit', 88);
        expect(titleBestText(store)).toBe('BEST STAGE 1 ↑88');
        expect(titleBestText(newStore(s))).toBe('BEST STAGE 1 ↑88');
        const reads = s.gets;
        titleBestText(store);
        expect(s.gets).toBeGreaterThan(reads);
    });
});
