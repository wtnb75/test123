// Best score per digit count (docs/spec.md "ベスト記録"). Storage (value shape, fallbacks) is the
// shared `best-store` package; this module only decides what to save and what to show.
import { BestStore, browserStorage, type KeyValueStorage } from 'best-store';

const GAME_ID = 'primtris';

/** Centre of the best rows as a ratio of the screen height, and their text size. */
export const TITLE_BEST_Y_RATIO = 0.29;
export const RESULT_BEST_Y_RATIO = 0.28;
export const BEST_FONT_PX = 26;

export interface BestResult {
    /** The digit count's best including this run; null only when nothing could be recorded. */
    best: number | null;
    /** True only when a saved best was exceeded (not for the first record, not for a tie). */
    isNew: boolean;
}

export interface BestBoard {
    load: (digitCount: number) => number | null;
    record: (digitCount: number, score: number) => BestResult;
}

/**
 * The stores live as long as the board, so the in-memory fallback of `best-store` survives scene
 * changes when the browser storage cannot be used.
 */
export const createBestBoard = (storage: () => KeyValueStorage | null = browserStorage): BestBoard => {
    // The index page shows the label of `primtris.best`: the highest score of all digit counts.
    const overall = new BestStore(GAME_ID, { storage });
    const perDigit = new Map<number, BestStore>();

    const storeFor = (digitCount: number): BestStore => {
        const store = perDigit.get(digitCount) ?? new BestStore(`${GAME_ID}.${digitCount}`, { storage });
        perDigit.set(digitCount, store);
        return store;
    };

    return {
        load: (digitCount) => storeFor(digitCount).load()?.score ?? null,
        record: (digitCount, score) => {
            const store = storeFor(digitCount);
            const previous = store.load();
            const result = store.record(score, String(score));
            overall.record(score, `${digitCount}桁 ${score}`);

            return {
                best: result?.best.score ?? previous?.score ?? null,
                isNew: previous !== null && (result?.isNew ?? false)
            };
        }
    };
};

/** The page's board, shared by Title and Result. */
export const bestBoard = createBestBoard();

export const bestText = (best: number | null): string => `ベスト ${best ?? '--'}`;

export const resultBestText = ({ best, isNew }: BestResult): string =>
    isNew ? `新記録！\n${bestText(best)}` : bestText(best);
