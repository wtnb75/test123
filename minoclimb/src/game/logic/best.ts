// Best record (docs/spec.md "記録（ベスト）"): the highest stage reached and the greatest height in it.
// Storage itself (key, value shape, fallbacks) is the shared `best-store` package; this module only
// decides what is saved and what the Title shows.
import type { BestStore } from 'best-store';
import { P } from '../params';

/** One full-width space (U+3000) between the stage and the height, like the HUD line. */
const GAP = '\u3000';

/** What a finished run saves: the score that orders records and the label shown on the card and Title. */
export interface RunRecord {
    score: number;
    label: string;
}

/** The record of a finished run: a higher stage always beats any height of a lower stage. */
export function runRecord(stage: number, maxHeight: number): RunRecord {
    const height = Math.max(0, Math.floor(maxHeight));
    return {
        score: stage * P.BEST_STAGE_SPAN + height,
        label: `ステージ ${stage}${GAP}高さ ${height}`,
    };
}

/** Saves the run into the best store. Only a strictly higher score replaces the record (best-store's rule). */
export function recordRun(store: BestStore, stage: number, maxHeight: number): void {
    const run = runRecord(stage, maxHeight);
    store.record(run.score, run.label);
}

/** The Title line ("最高" plus the saved label), or null when there is no record to show. Never throws. */
export function titleBestText(store: BestStore): string | null {
    const best = store.load();
    return best ? `最高 ${best.label}` : null;
}
