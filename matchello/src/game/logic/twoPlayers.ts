// Whether the second player is a person on the same device, kept in the browser's local storage.
import type { StorageLike } from './cpuLevel';

export const TWO_PLAYERS_KEY = 'matchello.twoPlayers';

/** Stored as "two" for two people on one device; anything else means the CPU plays White. */
export const parseTwoPlayers = (raw: string | null): boolean => raw === 'two';

const resolveStorage = (storage: StorageLike | null | undefined): StorageLike | null =>
    storage === undefined ? (globalThis.localStorage ?? null) : storage;

export const readTwoPlayers = (storage?: StorageLike | null): boolean => {
    try {
        return parseTwoPlayers(resolveStorage(storage)?.getItem(TWO_PLAYERS_KEY) ?? null);
    } catch {
        return false;
    }
};

/** Saving is best effort: when it fails, the choice still applies to this session. */
export const writeTwoPlayers = (twoPlayers: boolean, storage?: StorageLike | null): void => {
    try {
        resolveStorage(storage)?.setItem(TWO_PLAYERS_KEY, twoPlayers ? 'two' : 'cpu');
    } catch {
        // Ignored: a browser that refuses storage still lets the player choose.
    }
};
