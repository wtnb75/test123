// Best record across stages (docs/spec.md "自己ベスト（記録）"). Storage itself (key, value shape, fallbacks) is the
// shared `best-store` package; this module only decides what to save and what to show.
import type { BestStore } from 'best-store';
import { BEST_MIN_METERS, STAGES, STAGE_SCORE_STEP } from '../params';
import type { Outcome } from './sim';
import { isLastStage, stageDef } from './stages';

/** The record of a finished run: the score that orders records and the label shown for it. */
export interface RunRecord {
    score: number;
    label: string;
}

/**
 * What a run saves, or null when the run is not recorded (below BEST_MIN_METERS).
 * The score is `(stage - 1) * STAGE_SCORE_STEP + height` (a clear scores the goal height + 1), so any stage beats
 * every height of the stage before it, and a clear beats every height of its own stage. The label is rebuilt from
 * the score (shared with the index page): `STAGE 2 ↑137`, `STAGE 1 CLEAR`, `ALL CLEAR`.
 */
export function runRecord(outcome: Outcome, shownMeters: number, stageNumber?: number): RunRecord | null {
    if (!(shownMeters >= BEST_MIN_METERS)) return null;
    const stage = stageDef(stageNumber);
    const height = outcome === 'clear' ? stage.goalMeters : shownMeters;
    const score = (stage.number - 1) * STAGE_SCORE_STEP + height + (outcome === 'clear' ? 1 : 0);
    return { score, label: scoreLabel(score) };
}

/** The saved label rebuilt from a score (never from the stored label), e.g. `STAGE 2 ↑137` or `ALL CLEAR`. */
export function scoreLabel(score: number): string {
    const index = Math.max(0, Math.min(STAGES.length - 1, Math.floor(score / STAGE_SCORE_STEP)));
    const stage = STAGES[index];
    const within = score - (stage.number - 1) * STAGE_SCORE_STEP;
    if (within > stage.goalMeters) return isLastStage(stage) ? 'ALL CLEAR' : `STAGE ${stage.number} CLEAR`;
    return `STAGE ${stage.number} ↑${Math.max(0, Math.trunc(within))}`;
}

/** `BEST STAGE 2 ↑137`: the row text built from the saved score, never from the stored label. */
export const bestRowText = (score: number): string => `BEST ${scoreLabel(score)}`;

export const NEW_BEST_TEXT = 'NEW BEST!';

/** What Result shows under the height row; null when there is nothing to show. */
export interface ResultBestRow {
    text: string;
    isNew: boolean;
}

/**
 * Records the run (once) and returns the row Result shows: `NEW BEST!` on a new record, else the saved best.
 * Every stage is recorded; a higher stage always beats a lower one.
 */
export function recordRun(
    store: BestStore,
    outcome: Outcome,
    shownMeters: number,
    stageNumber?: number,
): ResultBestRow | null {
    const run = runRecord(outcome, shownMeters, stageNumber);
    const result = run ? store.record(run.score, run.label) : null;
    if (result?.isNew) return { text: NEW_BEST_TEXT, isNew: true };
    const best = result?.best ?? store.load();
    return best ? { text: bestRowText(best.score), isNew: false } : null;
}

/** The row Title shows, or null when there is no record. Reads the store every time. */
export function titleBestText(store: BestStore): string | null {
    const best = store.load();
    return best ? bestRowText(best.score) : null;
}

// Endless mode (docs/spec/endless.md): its own store key `stepup.best.endless`, score = reached height.

/** What an endless run saves, or null below BEST_MIN_METERS (0 m): score is the height, label is `∞ <h>`. */
export function endlessRunRecord(shownMeters: number): RunRecord | null {
    if (!(shownMeters >= BEST_MIN_METERS)) return null;
    return { score: shownMeters, label: `∞ ${shownMeters}` };
}

/** `BEST ∞ 137`: the endless row built from the saved score (no Japanese). */
export function endlessBestRowText(score: number): string {
    const height = Number.isFinite(score) ? Math.max(0, Math.trunc(score)) : 0;
    return `BEST ∞ ${height}`;
}

/** Records an endless run once and returns the row Result shows: `NEW BEST!` or `BEST ∞ <h>`. */
export function recordEndlessRun(store: BestStore, shownMeters: number): ResultBestRow | null {
    const run = endlessRunRecord(shownMeters);
    const result = run ? store.record(run.score, run.label) : null;
    if (result?.isNew) return { text: NEW_BEST_TEXT, isNew: true };
    const best = result?.best ?? store.load();
    return best ? { text: endlessBestRowText(best.score), isNew: false } : null;
}

/** The endless part of Title's best row, or null when there is no endless record. Reads the store every time. */
export function titleEndlessBestText(store: BestStore): string | null {
    const best = store.load();
    return best ? endlessBestRowText(best.score) : null;
}

/** Title's single best row: the normal record and the endless record (blank-separated), or null when neither exists. */
export function titleBestLine(stageStore: BestStore, endlessStore: BestStore): string | null {
    const parts = [titleBestText(stageStore), titleEndlessBestText(endlessStore)].filter((p): p is string => p !== null);
    return parts.length > 0 ? parts.join('  ') : null;
}
