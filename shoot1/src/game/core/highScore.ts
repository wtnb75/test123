// High score shown on GameOver (docs/spec.md "ハイスコア"). Storage itself (key, value shape, in-memory
// fallback) is the shared `best-store` package; this module adds only the shoot1 rules on top of it.
import type { BestStore } from 'best-store';

/** The label saved with a best: shown as-is by the index page. */
export const bestLabel = (score: number): string => `SCORE ${score}`;

export const NEW_RECORD_TEXT = 'NEW RECORD!';

/** The best score row on GameOver, e.g. `BEST: 1230`. */
export const bestRowText = (score: number): string => `BEST: ${score}`;

/** What GameOver shows: the best score (null when there is no record) and whether this play set it. */
export interface GameOverBest {
    best: number | null;
    isNew: boolean;
}

/**
 * Records a finished play and returns what GameOver shows. Only a score strictly above the best replaces it
 * (a tie does not), and a score of 0 is never saved.
 */
export function recordRun(store: BestStore, score: number): GameOverBest {
    const rec = store.record(score, bestLabel(score), { minScore: 1 });
    if (rec) return { best: rec.best.score, isNew: rec.isNew };
    return { best: store.load()?.score ?? null, isNew: false };
}
