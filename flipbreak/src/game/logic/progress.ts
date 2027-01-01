// Reached-stage progress (docs/spec.md "進行（到達した面）の保存"): the highest stage reached, saved in the
// shared `progress` package. This module decides what to save on a clear and what the Title starts from.
import { ProgressStore } from 'progress';
import { STAGE_COUNT } from '../params';
import { GAME_ID } from './best';

/** The page's progress store: one instance so the in-memory fallback lives as long as the page. */
export const progressStore = new ProgressStore(GAME_ID);

export interface TitleStartButton {
    label: string;
    stage: number;
}

export interface TitleStart {
    primary: TitleStartButton;
    /** The `STAGE 1` button, shown only when there is a saved stage to resume from. */
    secondary: TitleStartButton | null;
}

/** The next stage to save after clearing `clearedStage`, capped at the last stage (ALL CLEAR keeps 10). */
export function reachedAfterClear(clearedStage: number): number {
    return Math.min(Math.max(clearedStage + 1, 1), STAGE_COUNT);
}

/** Records the next stage after a clear (the highest reached only goes up). */
export function saveReachedStage(store: Pick<ProgressStore, 'reach'>, clearedStage: number): number | null {
    return store.reach(reachedAfterClear(clearedStage));
}

/** A saved stage clamped to 1..STAGE_COUNT, or null when it is not a valid stage number. */
function savedStage(saved: number | null): number | null {
    if (saved === null || !Number.isInteger(saved) || saved < 1) return null;
    return Math.min(saved, STAGE_COUNT);
}

/**
 * The Title start choices: `▶ STAGE n` + `STAGE 1` when the saved reached stage is 2 or more; otherwise
 * the single START button (stage 1).
 */
export function titleStart(saved: number | null): TitleStart {
    const stage = savedStage(saved);
    if (stage !== null && stage >= 2) {
        return {
            primary: { label: `▶ STAGE ${stage}`, stage },
            secondary: { label: 'STAGE 1', stage: 1 },
        };
    }
    return {
        primary: { label: 'START', stage: 1 },
        secondary: null,
    };
}
