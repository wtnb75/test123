// Personal best (docs/spec.md "自己ベスト（記録）"). Storage itself (key, value shape, fallbacks) is the shared
// `best-store` package; this module only decides what to save and what to show.
import type { BestStore } from 'best-store';

/** The game directory name: the best is saved under the key `moleroam.best`. */
export const GAME_ID = 'moleroam';

/** The label saved with a best; the top page shows it on the game's card. */
export const scoreLabel = (score: number): string => `${score} 点`;

/** The line Result shows under the total score. */
export interface BestRow {
    text: string;
    isNew: boolean;
}

/** Records a finished play (call it once per play) and returns the row to show. A score of 0 is never saved. */
export function recordScore(store: BestStore, score: number): BestRow {
    const result = score > 0 ? store.record(score, scoreLabel(score)) : null;
    const best = result?.best ?? store.load();
    const text = `自己ベスト ${best?.label ?? '---'}`;
    return result?.isNew ? { text: `新記録！ ${text}`, isNew: true } : { text, isNew: false };
}
