// Personal best text and recording. Storage itself (key, value shape, fallbacks) is the shared `best-store` package.
import type { Best, BestStore } from 'best-store';

export type { Best };

/** The game directory name: the best is saved under the key `absorb.best`. */
export const GAME_ID = 'absorb';

/** The label saved with a best: the score, shown as-is on the index page. */
export function scoreLabel(score: number): string {
    return `SCORE ${score}`;
}

export const NEW_BEST_LABEL = 'NEW BEST!';

export function formatBest(best: Best | null): string {
    return best ? `BEST ${best.score}` : 'BEST ---';
}

/**
 * Record a finished play (score 0 included) and return the best to show and whether this play set it.
 * `record()` returns null only for a non-finite score, which a play never produces; fall back to the saved best.
 */
export function recordPlay(
    store: Pick<BestStore, 'record' | 'load'>,
    play: { score: number }
): { best: Best | null; isNew: boolean } {
    const rec = store.record(play.score, scoreLabel(play.score));
    return { best: rec ? rec.best : store.load(), isNew: rec?.isNew ?? false };
}
