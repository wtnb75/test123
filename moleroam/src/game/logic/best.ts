// Personal best (docs/spec.md "personal best"). Storage itself (key, value shape, fallbacks) is the shared
// `best-store` package; this module only decides what to save and what to show.
import type { BestStore } from 'best-store';

/** The game directory name: the best is saved under the key `moleroam.best`. */
export const GAME_ID = 'moleroam';

/** The label saved with a best; the top page card shows it on the game's card. */
export const scoreLabel = (score: number): string => `SCORE ${score}`;

/** The line Result shows under the total score. */
export interface BestRow {
    text: string;
    isNew: boolean;
}

/**
 * The Result line for a saved score, built from the number alone: a record saved by an older version carried a
 * Japanese label, and the screen must never show it.
 */
export function bestText(score: number | null, isNew: boolean): string {
    if (score === null) return 'BEST ---';
    return isNew ? `NEW BEST ${score}` : `BEST ${score}`;
}

/** Records a finished play (call it once per play) and returns the row to show. A score of 0 is never saved. */
export function recordScore(store: BestStore, score: number): BestRow {
    const result = store.record(score, scoreLabel(score), { minScore: 1 });
    const best = result?.best ?? store.load();
    const isNew = result?.isNew === true;
    return { text: bestText(best?.score ?? null, isNew), isNew };
}
