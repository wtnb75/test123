// The best total score, saved through the shared store.
import { BestStore } from 'best-store';
import type { State } from './state';
import { score, type Score } from './step';

export const bestStore = new BestStore('brickdodge');

export function loadBest(store: BestStore = bestStore): number | null {
    return store.load()?.score ?? null;
}

/** The label saved with a new record (shown by the index page); screens build BEST from the score only. */
export function bestSaveLabel(points: number): string {
    return `SCORE ${points}`;
}

/** Saves a finished run; true when it is a new best (or the first record). */
export function saveBest(points: number, store: BestStore = bestStore): boolean {
    return store.record(points, bestSaveLabel(points))?.isNew ?? false;
}

/** Totals an ended run and saves it, whether it was cleared or missed. */
export function settle(state: State, store: BestStore = bestStore): { points: Score; isNew: boolean } {
    const points = score(state);
    return { points, isNew: saveBest(points.total, store) };
}
