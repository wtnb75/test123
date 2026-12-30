// Best record (docs/spec.md "what is saved" > "best record"): the highest line count, kept in localStorage in the shared
// best-store shape ({ score, label }). This is the only module that touches the browser storage API.
import { browserStorage, parseBest as parseSharedBest, type KeyValueStorage } from 'best-store';
import { PARAMS } from '../params';
import { linesLabel } from './labels';

export type BestStorage = KeyValueStorage;

export { browserStorage };

/** The label saved with a best: shown as-is by the index page. */
export const bestRecordLabel = (lines: number): string => linesLabel(lines);

/** What the best row shows (in the HUD and on Result): the best line count, and whether this run has set it. */
export interface BestRow {
    readonly best: number;
    readonly updated: boolean;
}

/** A stored value counts only when it reads as a best-store record whose score is a positive safe integer. */
export function parseBest(raw: string | null): number | null {
    const best = parseSharedBest(raw);
    return best !== null && Number.isSafeInteger(best.score) && best.score >= 1 ? best.score : null;
}

/**
 * The best record of one run. It reads the saved best once, when the run starts, and then decides the best row for
 * the run's line count as it grows, saving each new best at once (so a run that is never "over" still counts).
 * A storage error never reaches the caller: the row just disappears and the storage is left alone from then on.
 */
export class BestKeeper {
    private storage: BestStorage | null;
    /** The best saved before this run started; null when nothing valid was saved. */
    private readonly baseline: number | null;
    /** The highest line count this run has already written. */
    private written = 0;

    constructor(storage: BestStorage | null) {
        let baseline: number | null = null;
        let usable = storage;
        if (usable !== null) {
            try {
                baseline = parseBest(usable.getItem(PARAMS.bestKey));
            } catch {
                usable = null;
            }
        }
        this.storage = usable;
        this.baseline = baseline;
    }

    /**
     * The row for a run at `lines` clears, saving `lines` when it beats the saved best. Safe to call again with the
     * same count (nothing is written twice). Null when there is nothing to show or the storage fails.
     */
    update(lines: number): BestRow | null {
        if (this.storage === null) return null;
        const base = this.baseline;
        // A count that is not a whole, safely readable number of lines never counts (and is never written).
        const counts = Number.isSafeInteger(lines) && lines >= 1 && (base === null || lines > base);
        if (!counts) return base === null ? null : { best: base, updated: false };
        if (lines > this.written) {
            try {
                this.storage.setItem(PARAMS.bestKey, JSON.stringify({ score: lines, label: bestRecordLabel(lines) }));
            } catch {
                this.storage = null;
                return null;
            }
            this.written = lines;
        }
        return { best: lines, updated: base !== null };
    }
}

/**
 * The text of the best row ("BEST 7", "BEST 7 NEW!"). Built from the count alone: a label an older version
 * saved in Japanese is never shown.
 */
export const bestLabel = (row: BestRow): string => `BEST ${row.best}${row.updated ? ' NEW!' : ''}`;
