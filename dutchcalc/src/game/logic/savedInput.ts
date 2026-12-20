// The form input kept across page loads: the field texts as typed, in one localStorage key.
// Pure logic: the storage is injected, and no function here ever throws.
import { MAX_CANDIDATES, MIN_CANDIDATES } from './allocate';

export const STORAGE_KEY = 'dutchcalc.input';

export type SavedInput = {
    odds: string[];
    totalUnits: string;
    budget: string;
    unitPrice: string;
};

// The subset of Web Storage used here.
export type InputStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

// The form as it is when nothing is saved, and after "clear".
export function initialInput(): SavedInput {
    return { odds: Array<string>(MIN_CANDIDATES).fill(''), totalUnits: '10', budget: '', unitPrice: '100' };
}

// The browser's localStorage, or null when there is none. Reaching it can itself throw.
function browserStorage(): InputStorage | null {
    return globalThis.localStorage ?? null;
}

function isSavedInput(value: unknown): value is SavedInput {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const { odds, totalUnits, budget, unitPrice } = value as Record<string, unknown>;
    return (
        Array.isArray(odds) &&
        odds.length >= MIN_CANDIDATES &&
        odds.length <= MAX_CANDIDATES &&
        odds.every((text) => typeof text === 'string') &&
        typeof totalUnits === 'string' &&
        typeof budget === 'string' &&
        typeof unitPrice === 'string'
    );
}

// Null when nothing is saved, or what is saved cannot be read or has another shape.
export function loadInput(storage: () => InputStorage | null = browserStorage): SavedInput | null {
    try {
        const value: unknown = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? 'null');
        return isSavedInput(value) ? value : null;
    } catch {
        return null;
    }
}

export function saveInput(input: SavedInput, storage: () => InputStorage | null = browserStorage): void {
    try {
        storage()?.setItem(STORAGE_KEY, JSON.stringify(input));
    } catch {
        // Storage blocked or full: the tool works without saving.
    }
}

export function clearInput(storage: () => InputStorage | null = browserStorage): void {
    try {
        storage()?.removeItem(STORAGE_KEY);
    } catch {
        // Storage blocked: there is nothing to clear.
    }
}
