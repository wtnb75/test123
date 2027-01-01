// High scores per map (docs/spec.md "スコア"). The value shape and the storage guards come from the shared
// `best-store` package: each map is a mode of `BestStore`. The overall record is written here because it keeps the
// date of the map record it copies.
import {
    BestStore,
    bestKey,
    browserStorage,
    localDateString,
    parseBest,
    type Best,
    type KeyValueStorage
} from 'best-store';
import { MAPS, type MapId } from './maps';

/** The game directory name: the overall record the index page shows is `mazetd.best`. */
export const GAME_ID = 'mazetd';

/** The key of the highest record of all maps; the top page reads this one. */
export const OVERALL_KEY = bestKey(GAME_ID);

/** A map's key, `<game-dir>.best.<map id>` (e.g. `mazetd.best.meadow`). */
export const mapBestKey = (mapId: MapId): string => bestKey(GAME_ID, mapId);

/** The label saved with a record: the map number and the score, shown as-is on the index page. No Japanese. */
export const bestLabel = (mapId: MapId, score: number): string => {
    const index = MAPS.findIndex((map) => map.id === mapId);
    return `MAP ${index + 1} ${score}`;
};

export const NEW_BEST_LABEL = 'NEW BEST!';

/** The Result line: `BEST <score>`, or `BEST ---` without a record. */
export const formatBest = (best: Best | null): string => (best ? `BEST ${best.score}` : 'BEST ---');

export interface MapBest {
    /** This map's best including the play just recorded; null only when nothing could be recorded. */
    best: Best | null;
    /** True when this play set the map's best (strictly above the saved one, or the first record). */
    isNew: boolean;
}

export interface BestBoard {
    load: (mapId: MapId) => Best | null;
    record: (mapId: MapId, score: number) => MapBest;
}

/**
 * The record board that lives for the page, so the in-memory fallback survives Scene changes when the browser
 * storage cannot be used. `storage` and `today` are injectable for tests.
 */
export const createBestBoard = (
    storage: () => KeyValueStorage | null = browserStorage,
    today: () => string = localDateString
): BestBoard => {
    const stores = new Map(MAPS.map((map) => [map.id, new BestStore(GAME_ID, { storage, today, mode: map.id })]));
    const storeOf = (mapId: MapId): BestStore => stores.get(mapId)!;
    // The overall record the storage could not keep (lives for this page only).
    let overallMemory: Best | null = null;

    const loadOverall = (): Best | null => {
        let stored: Best | null;
        try {
            stored = parseBest(storage()?.getItem(OVERALL_KEY) ?? null);
        } catch {
            stored = null;
        }
        if (overallMemory && (!stored || overallMemory.score > stored.score)) return overallMemory;
        return stored;
    };

    const writeOverall = (value: Best): void => {
        overallMemory = value;
        try {
            storage()?.setItem(OVERALL_KEY, JSON.stringify(value));
        } catch {
            // Storage unavailable or full: the in-memory copy keeps the record for this page.
        }
    };

    /** Writes `mazetd.best` when the highest map record is above the stored one. */
    const syncOverall = (mapId: MapId, best: Best): void => {
        let top = best;
        let topId = mapId;
        for (const map of MAPS) {
            const other = storeOf(map.id).load();
            if (other && other.score > top.score) {
                top = other;
                topId = map.id;
            }
        }
        const current = loadOverall();
        if (current && top.score <= current.score) return;
        writeOverall({ score: top.score, label: bestLabel(topId, top.score), date: top.date });
    };

    return {
        load: (mapId) => storeOf(mapId).load(),
        record: (mapId, score) => {
            const result = storeOf(mapId).record(score, bestLabel(mapId, score));
            // Null: a score that is not finite, which changes nothing.
            if (!result) return { best: storeOf(mapId).load(), isNew: false };
            syncOverall(mapId, result.best);
            return result;
        }
    };
};

/** The page's board, shared by the Result screens. */
export const bestBoard = createBestBoard();
