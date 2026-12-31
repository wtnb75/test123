import { describe, expect, it } from 'vitest';
import { ProgressStore, progressKey, type KeyValueStorage } from 'progress';
import { saveReachedStage } from './logic/progress';
import { titleStart } from './logic/stage';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
    const data = { ...initial };
    return {
        data,
        getItem: (key: string) => (key in data ? data[key] : null),
        setItem: (key: string, value: string) => {
            data[key] = value;
        },
    };
}

describe('reached stage progress (docs/spec.md "進行の保存")', () => {
    it('uses the shared key minoclimb.progress', () => {
        expect(new ProgressStore('minoclimb').key).toBe(progressKey('minoclimb'));
        expect(progressKey('minoclimb')).toBe('minoclimb.progress');
    });

    it('saves the next stage on a clear', () => {
        const storage = memoryStorage();
        const store = new ProgressStore('minoclimb', { storage: () => storage });
        expect(saveReachedStage(store, 1)).toBe(2);
        expect(JSON.parse(storage.data['minoclimb.progress'])).toEqual({ reached: 2 });

        // A new store (as after a reload) reads the saved stage.
        const reloaded = new ProgressStore('minoclimb', { storage: () => storage });
        expect(reloaded.load()).toBe(2);
    });

    it('ignores a clear that only reaches a stage below the saved highest one (starting from STAGE 1 never lowers it)', () => {
        const storage = memoryStorage({ 'minoclimb.progress': JSON.stringify({ reached: 5 }) });
        const store = new ProgressStore('minoclimb', { storage: () => storage });

        // Clearing stage 1 again only reaches stage 2, which is below the saved 5 and is ignored.
        expect(saveReachedStage(store, 1)).toBe(5);
        expect(store.load()).toBe(5);
        expect(JSON.parse(storage.data['minoclimb.progress'])).toEqual({ reached: 5 });
    });

    it('shows the resume choices from the saved stage', () => {
        const storage = memoryStorage({ 'minoclimb.progress': JSON.stringify({ reached: 4 }) });
        const store = new ProgressStore('minoclimb', { storage: () => storage });
        const choices = titleStart(store.load());
        expect(choices.primary).toEqual({ label: '▶ STAGE 4', stage: 4 });
        expect(choices.secondary).toEqual({ label: 'STAGE 1', stage: 1 });
    });

    it('stays without a record when storage throws or is missing, and keeps progress in memory for the page', () => {
        const throwing: KeyValueStorage = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        const store = new ProgressStore('minoclimb', { storage: () => throwing });
        expect(store.load()).toBeNull();
        expect(titleStart(store.load())).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
        expect(saveReachedStage(store, 2)).toBe(3);
        expect(store.load()).toBe(3);
        expect(titleStart(store.load()).primary).toEqual({ label: '▶ STAGE 3', stage: 3 });

        const missing = new ProgressStore('minoclimb', { storage: () => null });
        expect(missing.load()).toBeNull();
        expect(saveReachedStage(missing, 1)).toBe(2);
        expect(missing.load()).toBe(2);
    });
});
