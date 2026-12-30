// Best record (docs/spec.md "best record"): the highest stage reached and the greatest height in it.
// Storage itself (key, value shape, fallbacks) is the shared `best-store` package; this module only
// decides what is saved and what the Title shows.
import type { BestStore } from 'best-store';
import { P } from '../params';

/** What a finished run saves: the score that orders records and the label shown on the card and Title. */
export interface RunRecord {
    score: number;
    label: string;
}

/** The record label: the stage and the height, both as numbers with an up arrow for the height. */
export function bestLabel(stage: number, height: number): string {
    return `STAGE ${stage}  ↑ ${height}`;
}

/** Splits a saved score back into its stage and height. Safe for out-of-range or legacy values. */
export function stageAndHeight(score: number): { stage: number; height: number } {
    const span = P.BEST_STAGE_SPAN;
    const stage = Math.max(1, Math.floor(score / span));
    const raw = Math.floor(score - stage * span);
    return { stage, height: Math.min(P.ROWS, Math.max(0, raw)) };
}

/** The record of a finished run: a higher stage always beats any height of a lower stage. */
export function runRecord(stage: number, maxHeight: number): RunRecord {
    const height = Math.max(0, Math.floor(maxHeight));
    return {
        score: stage * P.BEST_STAGE_SPAN + height,
        label: bestLabel(stage, height),
    };
}

/** Saves the run into the best store. Only a strictly higher score replaces the record (best-store's rule). */
export function recordRun(store: BestStore, stage: number, maxHeight: number): void {
    const run = runRecord(stage, maxHeight);
    store.record(run.score, run.label);
}

/**
 * The Title line (`BEST  STAGE n  ↑ h`), or null when there is no record to show. Never throws. The text
 * is built from the saved score, so a label saved by an older version (in Japanese) is never shown.
 */
export function titleBestText(store: BestStore): string | null {
    const best = store.load();
    if (!best) return null;
    const { stage, height } = stageAndHeight(best.score);
    return `BEST  ${bestLabel(stage, height)}`;
}
