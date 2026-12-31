// Reached stage progress (docs/spec.md "reached stage progress"): the highest stage cleared, saved per game in the
// shared `progress` package. This module only decides what to save on a clear.
import type { ProgressStore } from 'progress';
import { stageAfter } from './stage';

/** Records the next stage after a clear (the highest reached only goes up). */
export function saveReachedStage(store: Pick<ProgressStore, 'reach'>, clearedStage: number): number | null {
    return store.reach(stageAfter('next', clearedStage));
}
