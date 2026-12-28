// Personal best (docs/spec.md "自己ベスト（記録）"). Storage itself (key, value shape, in-memory fallback) is the
// shared `best-store` package; this module only decides what to save and what the Result shows.
import type { Best, BestStore } from 'best-store';
import type { GameMode } from './run';

/** The game directory name: the best is saved under the key `spotdiff.best`. */
export const GAME_ID = 'spotdiff';

/** A score below this is never recorded (a game over at stage 1 scores 0). */
export const BEST_MIN_SCORE = 1;

/** Shown in front of the best row when this play set a new record. */
export const NEW_BEST_LABEL = 'NEW BEST!';

/** The label saved with a best: shown as-is on the index page's card. */
export const scoreLabel = (score: number): string => `SCORE ${score}`;

/** The Result row's best text: `BEST <score>`, or `BEST ---` without a record. */
export const formatBest = (best: Best | null): string => (best ? `BEST ${best.score}` : 'BEST ---');

/** The line Result shows for the best record. */
export interface BestRow {
    text: string;
    isNew: boolean;
}

/**
 * Records a finished play (call it once per Result) and returns the row to show.
 * Only still-mode sets are recorded; a motion-mode play neither reads nor writes the store and shows no row.
 * The best changes only when the score strictly beats the record; a score of 0 is never recorded.
 */
export function recordScore(
    store: Pick<BestStore, 'record' | 'load'>,
    mode: GameMode,
    score: number,
): BestRow | null {
    if (mode !== 'still') return null;
    const rec = store.record(score, scoreLabel(score), { minScore: BEST_MIN_SCORE });
    if (!rec) return { text: formatBest(null), isNew: false };
    const text = formatBest(rec.best);
    return rec.isNew ? { text: `${NEW_BEST_LABEL}  ${text}`, isNew: true } : { text, isNew: false };
}
