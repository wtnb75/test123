// Highest reached level/stage saved per game: one localStorage key per game, a value that only goes up, and a store
// that never throws.
// Pure logic: the storage is injected, so nothing here touches the browser directly except `browserStorage`.

/** The subset of Web Storage the store uses. */
export interface KeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

/** The storage key of a game's progress: `<game-dir>.progress`, or `<game-dir>.progress.<mode>` for one mode. */
export function progressKey(game: string, mode?: string): string {
    return mode === undefined ? `${game}.progress` : `${game}.progress.${mode}`;
}

function isReached(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

/** Reads a stored value; anything that is not `{ reached: positive integer }` is "no record". */
export function parseProgress(raw: string | null): number | null {
    if (raw === null) return null;
    try {
        const value: unknown = JSON.parse(raw);
        if (typeof value !== 'object' || value === null) return null;
        const { reached } = value as Record<string, unknown>;
        return isReached(reached) ? reached : null;
    } catch {
        return null;
    }
}

/** The browser's localStorage, or null when it cannot be reached (access itself can throw). */
export function browserStorage(): KeyValueStorage | null {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

export interface ProgressStoreOptions {
    /** Keeps separate progress for one mode of the game (such as a difficulty). */
    mode?: string;
    /** Read on every call, so a storage that appears or disappears later is handled. */
    storage?: () => KeyValueStorage | null;
}

export class ProgressStore {
    readonly key: string;
    /** Holds the progress when the storage can't be written (lives for this page only). */
    private memory: number | null = null;
    private readonly storage: () => KeyValueStorage | null;

    constructor(game: string, options: ProgressStoreOptions = {}) {
        this.key = progressKey(game, options.mode);
        this.storage = options.storage ?? browserStorage;
    }

    /** The highest reached number (saved or kept in memory), or null when there is none. Never throws. */
    load(): number | null {
        const stored = this.readStored();
        if (this.memory !== null && (stored === null || this.memory > stored)) return this.memory;
        return stored;
    }

    /**
     * Records a reached number. Only a value above the current one is kept; a lower value or a value that is not a
     * positive integer is ignored. A storage failure keeps the value in memory instead. Never throws.
     */
    reach(value: number): number | null {
        if (!isReached(value)) return this.load();
        const prev = this.load();
        if (prev !== null && value <= prev) return prev;
        this.memory = value;
        try {
            this.storage()?.setItem(this.key, JSON.stringify({ reached: value }));
        } catch {
            // Storage unavailable or full: the in-memory copy keeps it for this page.
        }
        return value;
    }

    private readStored(): number | null {
        try {
            return parseProgress(this.storage()?.getItem(this.key) ?? null);
        } catch {
            return null;
        }
    }
}
