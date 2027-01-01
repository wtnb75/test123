// The CPU strength chosen on the Title, kept in the browser's local storage.

export type CpuLevel = 'weak' | 'normal' | 'strong';

/** From the weakest to the strongest, as laid out on the Title. */
export const CPU_LEVELS: readonly CpuLevel[] = ['weak', 'normal', 'strong'];
export const DEFAULT_CPU_LEVEL: CpuLevel = 'normal';
export const CPU_LEVEL_STORAGE_KEY = 'marumatch.cpuLevel';

/** The part of Web Storage used here; a test or an unavailable browser can pass its own. */
export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export const isCpuLevel = (value: unknown): value is CpuLevel =>
    typeof value === 'string' && (CPU_LEVELS as readonly string[]).includes(value);

/** Anything other than a stored "weak", "normal" or "strong" means the default "normal". */
export const parseCpuLevel = (raw: string | null): CpuLevel =>
    CPU_LEVELS.find((level) => level === raw) ?? DEFAULT_CPU_LEVEL;

/** The storage to use: the one passed in, or the browser's local storage by default. */
export const resolveStorage = (storage: StorageLike | null | undefined): StorageLike | null =>
    storage === undefined ? (globalThis.localStorage ?? null) : storage;

export const readCpuLevel = (storage?: StorageLike | null): CpuLevel => {
    try {
        return parseCpuLevel(resolveStorage(storage)?.getItem(CPU_LEVEL_STORAGE_KEY) ?? null);
    } catch {
        return DEFAULT_CPU_LEVEL;
    }
};

/** Saving is best effort: when it fails, the choice still applies to this session. */
export const writeCpuLevel = (level: CpuLevel, storage?: StorageLike | null): void => {
    try {
        resolveStorage(storage)?.setItem(CPU_LEVEL_STORAGE_KEY, level);
    } catch {
        // Ignored: a browser that refuses storage still lets the player choose.
    }
};
