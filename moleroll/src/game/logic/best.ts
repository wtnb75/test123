// Clear best records (docs/spec.md "ベスト記録"): one record per stage, plus the latest update for the index page.
// Storage itself (key, value shape, fallbacks) is the shared `best-store` package.
import {
    BestStore,
    bestKey,
    browserStorage,
    localDateString,
    parseBest,
    type Best,
    type KeyValueStorage,
} from 'best-store';
import { STAGE_COUNT, normalizeStage } from './stage';
import { displaySeconds, type Outcome } from './run';

/** The game directory name: the index page reads `moleroll.best`. */
export const GAME_ID = 'moleroll';

export const NEW_BEST_TEXT = 'NEW BEST!';

/** The BestStore mode of one stage's record (its key is `moleroll.best.stage<n>`). */
export const stageMode = (stage: number): string => `stage${normalizeStage(stage)}`;

/**
 * The key of the per-stage record saved before the keys were unified (`moleroll-stage<n>.best`). It is only read as
 * a fallback and never deleted, so a wrong migration never loses a player's record.
 */
export const legacyStageKey = (stage: number): string => bestKey(`${GAME_ID}-stage${normalizeStage(stage)}`);

/** The label saved with a clear record; the index page shows it as-is on the game's card. */
export const bestLabel = (stage: number, seconds: number): string =>
    `STAGE ${normalizeStage(stage)} のこり ${seconds}秒`;

/** The self-best row of Result: the saved seconds, or a dash when there is no record for the stage. */
export const bestSecondsText = (seconds: number | null): string =>
    seconds === null ? '自己ベスト ---' : `自己ベスト のこり ${seconds}秒`;

/** What Result shows under the detail line. */
export interface ResultBestRow {
    text: string;
    isNew: boolean;
}

/**
 * Saves the clear best of each stage and gives the text Title and Result show. The storage and the date are
 * injected so tests can use a memory storage; every read and write is guarded, so a broken storage never stops
 * the screen (the stores keep records in memory for this page).
 */
export class BestRecords {
    private readonly stores: BestStore[];

    constructor(
        private readonly storage: () => KeyValueStorage | null = browserStorage,
        today: () => string = localDateString
    ) {
        this.stores = Array.from(
            { length: STAGE_COUNT },
            (_, i) => new BestStore(GAME_ID, { mode: stageMode(i + 1), storage, today })
        );
    }

    /**
     * The saved best seconds of a stage (or null when it has none). A record still saved only under the legacy key is
     * read too; when both keys have a record the larger score is the best.
     */
    stageBest(stage: number): number | null {
        const s = normalizeStage(stage);
        const current = this.store(s).load();
        const legacy = this.legacyBest(s);
        if (current === null) return legacy?.score ?? null;
        if (legacy === null) return current.score;
        return Math.max(current.score, legacy.score);
    }

    /**
     * Handles a finished play for the Result screen: a clear records its remaining seconds (rounded up like the
     * display) when it is strictly higher than the stage's best; a failure records nothing. Either way it returns
     * the row Result shows.
     */
    finish(stage: number, outcome: Outcome, timeLeft: number): ResultBestRow {
        const s = normalizeStage(stage);
        const previous = this.stageBest(s);
        if (outcome !== 'clear') return { text: bestSecondsText(previous), isNew: false };
        const seconds = displaySeconds(timeLeft);
        if (previous !== null && seconds <= previous) return { text: bestSecondsText(previous), isNew: false };
        const result = this.store(s).record(seconds, bestLabel(s, seconds));
        if (result === null) return { text: bestSecondsText(previous), isNew: false };
        this.writeLatest(result.best);
        return { text: `${NEW_BEST_TEXT} のこり ${result.best.score}秒`, isNew: true };
    }

    /**
     * The self-best lines of Title, split into two lines so up to 10 stages fit (a stage with no record shows `--`):
     * `自己ベスト 1:13秒 2:-- 3:-- 4:--\n5:-- 6:-- 7:-- 8:--`.
     */
    titleText(): string {
        const perLine = Math.ceil(STAGE_COUNT / 2);
        const lines: string[] = [];
        for (let start = 1; start <= STAGE_COUNT; start += perLine) {
            const parts: string[] = [];
            for (let s = start; s < Math.min(start + perLine, STAGE_COUNT + 1); s++) {
                const best = this.stageBest(s);
                parts.push(`${s}:${best === null ? '--' : `${best}秒`}`);
            }
            lines.push(parts.join(' '));
        }
        lines[0] = `自己ベスト ${lines[0]}`;
        return lines.join('\n');
    }

    private store(stage: number): BestStore {
        return this.stores[normalizeStage(stage) - 1];
    }

    /** The record under the old key (`moleroll-stage<n>.best`); a broken value or storage failure is "no record". */
    private legacyBest(stage: number): Best | null {
        try {
            return parseBest(this.storage()?.getItem(legacyStageKey(stage)) ?? null);
        } catch {
            return null;
        }
    }

    /**
     * Copies the just-updated stage record into `moleroll.best`, the one record the index page reads. It replaces
     * the previous one even when the new stage's seconds are lower: this is "the latest record updated", not a
     * comparison across stages. A storage failure only loses this copy; the stage record stays in memory.
     */
    private writeLatest(best: Best): void {
        try {
            this.storage()?.setItem(bestKey(GAME_ID), JSON.stringify(best));
        } catch {
            // Storage unavailable or full: do not break the Result screen.
        }
    }
}
