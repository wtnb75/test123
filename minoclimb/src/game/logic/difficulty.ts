// Difficulty (docs/spec.md "difficulty"): two levels that set only the telegraph time and the landing AI's
// mistake rate. Pure logic, no Phaser: the storage is injected, so nothing here touches the browser except
// the shared `browserStorage`.
import { browserStorage, type KeyValueStorage } from 'best-store';
import { P } from '../params';

export type Difficulty = 'slow' | 'normal';

/** The levels in the order the Title shows them (slow on the left, normal on the right). */
export const DIFFICULTIES: readonly Difficulty[] = ['slow', 'normal'];

/** The level used when there is no saved choice, or the saved value cannot be read. */
export const DEFAULT_DIFFICULTY: Difficulty = 'normal';

/** What a difficulty changes in a round: the telegraph time (s) and the landing AI's mistake probability. */
export interface DifficultyValues {
    telegraphTime: number;
    aiMistakeRate: number;
}

/** The values of each level: normal keeps today's numbers; slow lengthens the telegraph and adds mistakes. */
export const DIFFICULTY_VALUES: Record<Difficulty, DifficultyValues> = {
    slow: { telegraphTime: P.TELEGRAPH_TIME_SLOW, aiMistakeRate: P.AI_MISTAKE_RATE_SLOW },
    normal: { telegraphTime: P.TELEGRAPH_TIME, aiMistakeRate: P.AI_MISTAKE_RATE },
};

/** The values of a level (a fresh object so a caller cannot change the table). */
export const difficultyValues = (difficulty: Difficulty): DifficultyValues => ({ ...DIFFICULTY_VALUES[difficulty] });

/**
 * The BestStore mode of a level's record: normal keeps the unsuffixed `minoclimb.best` (so the record saved
 * before difficulties existed is normal's), slow has its own `minoclimb.best.slow`.
 */
export const difficultyBestMode = (difficulty: Difficulty): string | undefined =>
    (difficulty === 'slow' ? 'slow' : undefined);

/**
 * The ProgressStore mode of a level's reached-stage progress: normal keeps the unsuffixed
 * `minoclimb.progress` (so progress saved before difficulties existed is normal's), slow has
 * its own `minoclimb.progress.slow`.
 */
export const difficultyProgressMode = (difficulty: Difficulty): string | undefined =>
    (difficulty === 'slow' ? 'slow' : undefined);

export const isDifficulty = (value: unknown): value is Difficulty => value === 'slow' || value === 'normal';

/** Reads a stored difficulty (`{"level": "slow" | "normal"}`); anything else is null (no saved choice). */
export function parseDifficulty(raw: string | null): Difficulty | null {
    if (raw === null) return null;
    try {
        const value: unknown = JSON.parse(raw);
        if (typeof value !== 'object' || value === null) return null;
        const { level } = value as Record<string, unknown>;
        return isDifficulty(level) ? level : null;
    } catch {
        return null;
    }
}

export interface DifficultyStoreOptions {
    /** Read on every call, so a storage that appears or disappears later is handled. */
    storage?: () => KeyValueStorage | null;
}

/** The chosen difficulty in localStorage (`<game-dir>.difficulty`); never throws. */
export class DifficultyStore {
    readonly key: string;
    /** The choice made on this page when the storage can't be written (lives for this page only). */
    private memory: Difficulty | null = null;
    private readonly storage: () => KeyValueStorage | null;

    constructor(game: string, options: DifficultyStoreOptions = {}) {
        this.key = `${game}.difficulty`;
        this.storage = options.storage ?? browserStorage;
    }

    /** The chosen difficulty (saved, or kept in memory, or the default). Never throws. */
    load(): Difficulty {
        if (this.memory !== null) return this.memory;
        return this.readStored() ?? DEFAULT_DIFFICULTY;
    }

    /** Saves the chosen difficulty. A storage failure keeps it in memory for this page. Never throws. */
    save(difficulty: Difficulty): void {
        if (!isDifficulty(difficulty)) return;
        this.memory = difficulty;
        try {
            this.storage()?.setItem(this.key, JSON.stringify({ level: difficulty }));
        } catch {
            // Storage unavailable or full: the in-memory choice holds for this page.
        }
    }

    private readStored(): Difficulty | null {
        try {
            return parseDifficulty(this.storage()?.getItem(this.key) ?? null);
        } catch {
            return null;
        }
    }
}
