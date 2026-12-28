// The best total score, saved through the shared store.
import { BestStore } from 'best-store';
import type { State } from './state';
import { score, type Score } from './step';

export const bestStore = new BestStore('brickdodge');

export function loadBest(store: BestStore = bestStore): number | null {
    return store.load()?.score ?? null;
}

/** Saves a finished run; true when it is a new best (or the first record). */
export function saveBest(points: number, store: BestStore = bestStore): boolean {
    return store.record(points, `${points} 点`)?.isNew ?? false;
}

/** Totals an ended run and saves it, whether it was cleared or missed. */
export function settle(state: State, store: BestStore = bestStore): { points: Score; isNew: boolean } {
    const points = score(state);
    return { points, isNew: saveBest(points.total, store) };
}
