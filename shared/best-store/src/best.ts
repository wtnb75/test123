// Best record shared by every game: one localStorage key per game (or per mode of a game), one value shape, and a
// store that never throws.
// Pure logic: the storage is injected, so nothing here touches the browser directly except `browserStorage`.

/** What is saved and what the index page can show as-is. */
export interface Best {
    /** Higher is better. A finite number. */
    score: number;
    /** Display text for the record, e.g. "WAVE 8" or "ライン 12". */
    label: string;
    /** The local day the record was first set, `YYYY-MM-DD`. Absent on records saved before the date was added. */
    date?: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in the device's local time zone, as `YYYY-MM-DD`. */
export function localDateString(now: Date = new Date()): string {
    const pad = (n: number, width: number) => String(n).padStart(width, '0');
    return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`;
}

/** The subset of Web Storage the store uses. */
export interface KeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

/** The storage key of a game's best record: `<game-dir>.best`, or `<game-dir>.best.<mode>` for one mode of it. */
export function bestKey(game: string, mode?: string): string {
    return mode === undefined ? `${game}.best` : `${game}.best.${mode}`;
}

/** Reads a stored value; anything that is not `{ score: finite number, label: string }` is "no record". */
export function parseBest(raw: string | null): Best | null {
    if (raw === null) return null;
    try {
        const v: unknown = JSON.parse(raw);
        if (typeof v !== 'object' || v === null) return null;
        const { score, label, date } = v as Record<string, unknown>;
        if (typeof score !== 'number' || !Number.isFinite(score) || typeof label !== 'string') return null;
        // A missing or malformed date only drops the date; the record itself stays valid.
        if (typeof date === 'string' && DATE_PATTERN.test(date)) return { score, label, date };
        return { score, label };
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

export interface RecordResult {
    best: Best;
    /** True when this play set the best (it beat the previous one, or there was none). */
    isNew: boolean;
}

export interface RecordOptions {
    /** A score below this is not recorded (a game where 0 means "nothing to record" passes 1). */
    minScore?: number;
}

export interface BestStoreOptions {
    /** Keeps a separate record for one mode of the game. */
    mode?: string;
    /** Read on every call, so a storage that appears or disappears later is handled. */
    storage?: () => KeyValueStorage | null;
    /** The date written with a new record (injectable for tests). */
    today?: () => string;
}

export class BestStore {
    readonly key: string;
    /** Holds the best when the storage can't be written (lives for this page only). */
    private memory: Best | null = null;
    private readonly storage: () => KeyValueStorage | null;
    private readonly today: () => string;

    constructor(game: string, options: BestStoreOptions = {}) {
        this.key = bestKey(game, options.mode);
        this.storage = options.storage ?? browserStorage;
        this.today = options.today ?? localDateString;
    }

    /** The best so far (saved or kept in memory), or null when there is none. Never throws. */
    load(): Best | null {
        const stored = this.readStored();
        if (this.memory && (!stored || this.memory.score > stored.score)) return this.memory;
        return stored;
    }

    /**
     * Records a finished play. Only a score strictly above the current best replaces it.
     * A score that is not a finite number is ignored (null). A score below `minScore` writes nothing and returns the
     * existing best as not new, or null without one. A storage failure keeps the record in memory instead.
     */
    record(score: number, label: string, options: RecordOptions = {}): RecordResult | null {
        if (!Number.isFinite(score)) return null;
        const prev = this.load();
        const tooLow = options.minScore !== undefined && score < options.minScore;
        if (tooLow || (prev && score <= prev.score)) return prev ? { best: prev, isNew: false } : null;
        const best: Best = { score, label, date: this.today() };
        this.memory = best;
        try {
            this.storage()?.setItem(this.key, JSON.stringify(best));
        } catch {
            // Storage unavailable or full: the in-memory copy keeps it for this page.
        }
        return { best, isNew: true };
    }

    private readStored(): Best | null {
        try {
            return parseBest(this.storage()?.getItem(this.key) ?? null);
        } catch {
            return null;
        }
    }
}
