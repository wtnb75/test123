// The board size chosen on the Title, kept in the browser's local storage.
import { BOARD_SIZES, BoardSize, DEFAULT_BOARD_SIZE } from '../params';

export const BOARD_SIZE_KEY = 'matchello.boardSize';

/** The part of Web Storage used here; a test or an unavailable browser can pass its own. */
export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export const isBoardSize = (value: unknown): value is BoardSize =>
    typeof value === 'number' && (BOARD_SIZES as readonly number[]).includes(value);

/** Anything other than a stored 4, 6 or 8 means the default 8x8. */
export const parseBoardSize = (raw: string | null): BoardSize => {
    const value = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
    return isBoardSize(value) ? value : DEFAULT_BOARD_SIZE;
};

const resolveStorage = (storage: StorageLike | null | undefined): StorageLike | null =>
    storage === undefined ? (globalThis.localStorage ?? null) : storage;

export const readBoardSize = (storage?: StorageLike | null): BoardSize => {
    try {
        return parseBoardSize(resolveStorage(storage)?.getItem(BOARD_SIZE_KEY) ?? null);
    } catch {
        return DEFAULT_BOARD_SIZE;
    }
};

/** Saving is best effort: when it fails, the choice still applies to this session. */
export const writeBoardSize = (size: BoardSize, storage?: StorageLike | null): void => {
    try {
        resolveStorage(storage)?.setItem(BOARD_SIZE_KEY, String(size));
    } catch {
        // Ignored: a browser that refuses storage still lets the player choose.
    }
};
