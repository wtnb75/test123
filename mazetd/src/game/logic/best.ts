// High scores per map (docs/spec.md "スコア"). The value shape and the storage guards come from the shared
// `best-store` package; the per-map keys live here because `BestStore` handles only one `<game-dir>.best` key.
import { bestKey, browserStorage, localDateString, parseBest, type Best, type KeyValueStorage } from 'best-store';
import { MAPS, type MapId, mapById } from './maps';

/** The game directory name: the overall record the index page shows is `mazetd.best`. */
export const GAME_ID = 'mazetd';

/** The key of the highest record of all maps; the top page reads this one. */
export const OVERALL_KEY = bestKey(GAME_ID);

/** A map's key, `<game-dir>.best.<map id>` (e.g. `mazetd.best.meadow`). */
export const mapBestKey = (mapId: MapId): string => `${OVERALL_KEY}.${mapId}`;

/** The label saved with a record: the map name and the score, shown as-is on the index page. */
export const bestLabel = (mapId: MapId, score: number): string => `${mapById(mapId).name} ${score}`;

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
    // Holds records the storage could not keep (lives for this page only).
    const memory = new Map<string, Best>();

    const loadKey = (key: string): Best | null => {
        let stored: Best | null;
        try {
            stored = parseBest(storage()?.getItem(key) ?? null);
        } catch {
            stored = null;
        }
        const kept = memory.get(key);
        if (kept && (!stored || kept.score > stored.score)) return kept;
        return stored;
    };

    const writeKey = (key: string, value: Best): void => {
        memory.set(key, value);
        try {
            storage()?.setItem(key, JSON.stringify(value));
        } catch {
            // Storage unavailable or full: the in-memory copy keeps the record for this page.
        }
    };

    /** Writes `mazetd.best` when the highest map record is above the stored one. */
    const syncOverall = (mapId: MapId, best: Best): void => {
        let top = best;
        let topId = mapId;
        for (const map of MAPS) {
            const other = loadKey(mapBestKey(map.id));
            if (other && other.score > top.score) {
                top = other;
                topId = map.id;
            }
        }
        const current = loadKey(OVERALL_KEY);
        if (current && top.score <= current.score) return;
        writeKey(OVERALL_KEY, { score: top.score, label: bestLabel(topId, top.score), date: top.date });
    };

    return {
        load: (mapId) => loadKey(mapBestKey(mapId)),
        record: (mapId, score) => {
            const key = mapBestKey(mapId);
            const previous = loadKey(key);
            if (!Number.isFinite(score)) return { best: previous, isNew: false };
            if (previous && score <= previous.score) {
                syncOverall(mapId, previous);
                return { best: previous, isNew: false };
            }
            const best: Best = { score, label: bestLabel(mapId, score), date: today() };
            writeKey(key, best);
            syncOverall(mapId, best);
            return { best, isNew: true };
        }
    };
};

/** The page's board, shared by the Result screens. */
export const bestBoard = createBestBoard();
