import { describe, expect, it } from 'vitest';
import { ProgressStore, progressKey, type KeyValueStorage } from 'progress';
import { handleLossLevelChoice, saveReachedLevel } from './logic';
import { titleStart } from './wordless';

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

describe('reached level progress', () => {
    it('uses the shared key calc1.progress', () => {
        expect(new ProgressStore('calc1').key).toBe(progressKey('calc1'));
        expect(progressKey('calc1')).toBe('calc1.progress');
    });

    it('saves the next level on a clear', () => {
        const storage = memoryStorage();
        const store = new ProgressStore('calc1', { storage: () => storage });
        expect(saveReachedLevel(store, 1)).toBe(2);
        expect(JSON.parse(storage.data['calc1.progress'])).toEqual({ reached: 2 });

        // A new store (as after a reload) reads the saved level.
        const reloaded = new ProgressStore('calc1', { storage: () => storage });
        expect(reloaded.load()).toBe(2);
    });

    it('never lowers the saved level when starting from Lv.1 and losing', () => {
        const storage = memoryStorage({ 'calc1.progress': JSON.stringify({ reached: 5 }) });
        const store = new ProgressStore('calc1', { storage: () => storage });

        // A loss returns to Title or continues at the reached level; neither writes progress.
        expect(handleLossLevelChoice(1, 'restart')).toBe(1);
        expect(handleLossLevelChoice(1, 'continue')).toBe(1);
        expect(store.load()).toBe(5);

        // Clearing Lv.1 again only reaches 2, which is below the saved 5 and is ignored.
        expect(saveReachedLevel(store, 1)).toBe(5);
        expect(store.load()).toBe(5);
    });

    it('shows the resume choices from the saved level', () => {
        const storage = memoryStorage({ 'calc1.progress': JSON.stringify({ reached: 4 }) });
        const store = new ProgressStore('calc1', { storage: () => storage });
        const choices = titleStart(store.load());
        expect(choices.primary).toEqual({ label: '▶ Lv.4', level: 4 });
        expect(choices.secondary).toEqual({ label: 'Lv.1', level: 1 });
        // Space / Enter use the primary level (the resume level).
        expect(choices.primary.level).toBe(4);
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
        const store = new ProgressStore('calc1', { storage: () => throwing });
        expect(store.load()).toBeNull();
        expect(titleStart(store.load())).toEqual({ primary: { label: 'START', level: 1 }, secondary: null });
        expect(saveReachedLevel(store, 2)).toBe(3);
        expect(store.load()).toBe(3);
        expect(titleStart(store.load()).primary).toEqual({ label: '▶ Lv.3', level: 3 });

        const missing = new ProgressStore('calc1', { storage: () => null });
        expect(missing.load()).toBeNull();
        expect(saveReachedLevel(missing, 1)).toBe(2);
        expect(missing.load()).toBe(2);
    });
});
