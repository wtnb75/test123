import { describe, expect, it } from 'vitest';
import { ProgressStore, browserStorage, parseProgress, progressKey, type KeyValueStorage } from './progress';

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

describe('progressKey', () => {
    it('uses <game-dir>.progress', () => {
        expect(progressKey('calc1')).toBe('calc1.progress');
    });

    it('uses <game-dir>.progress.<mode> for one mode', () => {
        expect(progressKey('calc1', 'slow')).toBe('calc1.progress.slow');
    });
});

describe('parseProgress', () => {
    it('reads a positive integer reached value', () => {
        expect(parseProgress(JSON.stringify({ reached: 1 }))).toBe(1);
        expect(parseProgress(JSON.stringify({ reached: 12 }))).toBe(12);
    });

    it('treats missing, malformed or out-of-shape values as no record', () => {
        for (const raw of [
            null,
            '',
            'not json',
            '3',
            '[]',
            'null',
            '{}',
            JSON.stringify({ reached: 0 }),
            JSON.stringify({ reached: -2 }),
            JSON.stringify({ reached: 1.5 }),
            JSON.stringify({ reached: '3' }),
            JSON.stringify({ reached: null }),
        ]) {
            expect(parseProgress(raw)).toBeNull();
        }
    });
});

describe('browserStorage', () => {
    const restore = (original: PropertyDescriptor | undefined): void => {
        if (original) Object.defineProperty(globalThis, 'localStorage', original);
        else Reflect.deleteProperty(globalThis, 'localStorage');
    };

    it('returns localStorage when it is available, and null when it is missing', () => {
        const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
        try {
            const fake = memoryStorage();
            Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fake });
            expect(browserStorage()).toBe(fake);
            Reflect.deleteProperty(globalThis, 'localStorage');
            expect(browserStorage()).toBeNull();
        } finally {
            restore(original);
        }
    });

    it('returns null when touching localStorage throws', () => {
        const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            get() {
                throw new Error('blocked');
            },
        });
        try {
            expect(browserStorage()).toBeNull();
        } finally {
            restore(original);
        }
    });
});

describe('ProgressStore', () => {
    it('keeps only the highest value reached; lower and equal values are ignored', () => {
        const storage = memoryStorage();
        const store = new ProgressStore('calc1', { storage: () => storage });
        expect(store.load()).toBeNull();

        expect(store.reach(3)).toBe(3);
        expect(store.load()).toBe(3);
        expect(JSON.parse(storage.data['calc1.progress'])).toEqual({ reached: 3 });

        expect(store.reach(2)).toBe(3);
        expect(store.reach(3)).toBe(3);
        expect(store.load()).toBe(3);

        expect(store.reach(5)).toBe(5);
        expect(store.load()).toBe(5);
        expect(JSON.parse(storage.data['calc1.progress'])).toEqual({ reached: 5 });
    });

    it('ignores values that are not positive integers', () => {
        const storage = memoryStorage();
        const store = new ProgressStore('calc1', { storage: () => storage });
        for (const value of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(store.reach(value)).toBeNull();
        }
        expect(storage.data).toEqual({});
        store.reach(2);
        for (const value of [0, -1, 1.5, Number.NaN]) expect(store.reach(value)).toBe(2);
    });

    it('keeps progress separate for a mode, leaving the base key for the default mode', () => {
        const storage = memoryStorage();
        const base = new ProgressStore('calc1', { storage: () => storage });
        const slow = new ProgressStore('calc1', { storage: () => storage, mode: 'slow' });
        expect(base.key).toBe('calc1.progress');
        expect(slow.key).toBe('calc1.progress.slow');

        base.reach(4);
        expect(slow.load()).toBeNull();
        slow.reach(2);
        expect(JSON.parse(storage.data['calc1.progress'])).toEqual({ reached: 4 });
        expect(JSON.parse(storage.data['calc1.progress.slow'])).toEqual({ reached: 2 });
        expect(base.load()).toBe(4);
        expect(slow.load()).toBe(2);
    });

    it('reads an existing record from storage', () => {
        const storage = memoryStorage({ 'calc1.progress': JSON.stringify({ reached: 4 }) });
        const store = new ProgressStore('calc1', { storage: () => storage });
        expect(store.load()).toBe(4);
        expect(store.reach(6)).toBe(6);
        expect(store.reach(5)).toBe(6);
    });

    it('does not throw when reading throws, and starts as no record', () => {
        const throwing: KeyValueStorage = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        const store = new ProgressStore('calc1', { storage: () => throwing });
        expect(() => store.load()).not.toThrow();
        expect(store.load()).toBeNull();
        expect(store.reach(3)).toBe(3);
        expect(store.load()).toBe(3);
    });

    it('does not throw when writing throws and keeps the value in memory for the page', () => {
        const throwing: KeyValueStorage = {
            getItem: () => null,
            setItem: () => {
                throw new Error('quota');
            },
        };
        const store = new ProgressStore('calc1', { storage: () => throwing });
        expect(() => store.reach(2)).not.toThrow();
        expect(store.reach(2)).toBe(2);
        expect(store.reach(4)).toBe(4);
        expect(store.load()).toBe(4);
        // A lower value does not replace the in-memory value either.
        expect(store.reach(3)).toBe(4);
    });

    it('does not throw when there is no storage and keeps the value in memory for the page', () => {
        const store = new ProgressStore('calc1', { storage: () => null });
        expect(store.load()).toBeNull();
        expect(store.reach(2)).toBe(2);
        expect(store.load()).toBe(2);
    });

    it('ignores a corrupt stored value and overwrites it on the next reach', () => {
        const storage = memoryStorage({ 'calc1.progress': '{broken' });
        const store = new ProgressStore('calc1', { storage: () => storage });
        expect(store.load()).toBeNull();
        expect(store.reach(2)).toBe(2);
        expect(JSON.parse(storage.data['calc1.progress'])).toEqual({ reached: 2 });
    });

    it('uses the browser localStorage by default', () => {
        const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
        const fake = memoryStorage();
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fake });
        try {
            const store = new ProgressStore('calc1');
            expect(store.reach(4)).toBe(4);
            expect(JSON.parse(fake.data['calc1.progress'])).toEqual({ reached: 4 });
            expect(store.load()).toBe(4);
        } finally {
            if (original) Object.defineProperty(globalThis, 'localStorage', original);
            else Reflect.deleteProperty(globalThis, 'localStorage');
        }
    });

    it('prefers a higher in-memory value over a lower stored one', () => {
        let writable = false;
        let value: string | null = JSON.stringify({ reached: 2 });
        const storage: KeyValueStorage = {
            getItem: () => value,
            setItem: (_key, next) => {
                if (!writable) throw new Error('blocked');
                value = next;
            },
        };
        const store = new ProgressStore('calc1', { storage: () => storage });
        expect(store.reach(5)).toBe(5);
        expect(value).toBe(JSON.stringify({ reached: 2 }));
        expect(store.load()).toBe(5);
        writable = true;
        expect(store.reach(4)).toBe(5);
        expect(store.load()).toBe(5);
    });
});
