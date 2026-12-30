// Best accuracy per difficulty (docs/spec.md "正答率のベスト"). The value shape and the storage guards come
// from the shared `best-store` package: each difficulty is a mode of `BestStore`, and the highest accuracy of
// all difficulties is written to the representative `kogodrop.best` that the top page reads.
import {
    BestStore,
    bestKey,
    browserStorage,
    localDateString,
    parseBest,
    type Best,
    type KeyValueStorage,
} from 'best-store';
import type { Difficulty } from './types';

/** The game directory name: the representative record is saved under `kogodrop.best`. */
export const GAME_ID = 'kogodrop';

/** The difficulty values that each keep a record (the modes of the store). */
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** The key of the highest accuracy of all difficulties; the top page reads this one. */
export const OVERALL_KEY = bestKey(GAME_ID);

/** A difficulty's key, `kogodrop.best.<difficulty>` (e.g. `kogodrop.best.normal`). */
export const difficultyBestKey = (difficulty: Difficulty): string => bestKey(GAME_ID, difficulty);

/** Accuracy as a percentage (0..100). With no questions there is nothing to record (0). */
export const accuracyPercent = (correct: number, total: number): number =>
    total > 0 ? (correct / total) * 100 : 0;

/** The label saved with a record: accuracy (one decimal) and question count, shown as-is on the top page. */
export const bestLabel = (correct: number, total: number): string =>
    `正答率 ${accuracyPercent(correct, total).toFixed(1)}% (${total}問)`;

export interface AccuracyResult {
    /** The difficulty's best including the play just recorded; null only when nothing could be recorded. */
    best: Best | null;
    /** True when this play set the difficulty's best (strictly above the saved one, or the first record). */
    isNew: boolean;
}

export interface BestBoard {
    load: (difficulty: Difficulty) => Best | null;
    record: (difficulty: Difficulty, correct: number, total: number) => AccuracyResult;
}

/** The representative record: the stored one, or the in-memory one when it is higher; broken values count as none. */
const readOverall = (storage: () => KeyValueStorage | null, memory: Best | null): Best | null => {
    let stored: Best | null;
    try {
        stored = parseBest(storage()?.getItem(OVERALL_KEY) ?? null);
    } catch {
        stored = null;
    }
    if (memory && (!stored || memory.score > stored.score)) return memory;
    return stored;
};

/**
 * The record board that lives for the page, so the in-memory fallback survives Scene changes when the browser
 * storage cannot be used. `storage` and `today` are injectable for tests.
 */
export const createBestBoard = (
    storage: () => KeyValueStorage | null = browserStorage,
    today: () => string = localDateString,
): BestBoard => {
    const stores = new Map(
        DIFFICULTIES.map((difficulty) => [difficulty, new BestStore(GAME_ID, { storage, today, mode: difficulty })]),
    );
    const storeOf = (difficulty: Difficulty): BestStore => stores.get(difficulty)!;
    // The representative record the storage could not keep (lives for this page only).
    let overallMemory: Best | null = null;

    const writeOverall = (value: Best): void => {
        overallMemory = value;
        try {
            storage()?.setItem(OVERALL_KEY, JSON.stringify(value));
        } catch {
            // Storage unavailable or full: the in-memory copy keeps the record for this page.
        }
    };

    /** Writes `kogodrop.best` when the highest difficulty record is above the stored representative. */
    const syncOverall = (best: Best): void => {
        let top = best;
        for (const other of DIFFICULTIES) {
            const record = storeOf(other).load();
            if (record && record.score > top.score) top = record;
        }
        const current = readOverall(storage, overallMemory);
        if (current && top.score <= current.score) return;
        writeOverall({ score: top.score, label: top.label, ...(top.date ? { date: top.date } : {}) });
    };

    return {
        load: (difficulty) => storeOf(difficulty).load(),
        record: (difficulty, correct, total) => {
            const store = storeOf(difficulty);
            if (!(total > 0)) return { best: store.load(), isNew: false };
            const result = store.record(accuracyPercent(correct, total), bestLabel(correct, total));
            // Null: a score that is not finite, which changes nothing.
            if (!result) return { best: store.load(), isNew: false };
            // Sync on every round, not only a new record, so a missing or stale representative is restored.
            syncOverall(result.best);
            return result;
        },
    };
};

export interface BestRow {
    text: string;
    isNew: boolean;
}

/** Records a finished normal round and returns the row Result shows. */
export const recordAccuracy = (
    board: BestBoard,
    difficulty: Difficulty,
    correct: number,
    total: number,
): BestRow => {
    const result = board.record(difficulty, correct, total);
    const best = result.best ?? board.load(difficulty);
    const text = `自己ベスト ${best?.label ?? '---'}`;
    return result.isNew ? { text: `新記録！ ${text}`, isNew: true } : { text, isNew: false };
};

/** The page's board, shared by the Result screens. */
export const bestBoard = createBestBoard();
