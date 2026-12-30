// What differs between the normal mode and the spell-from-meaning mode (docs/spec/spell-mode.md). The rules of a
// play (Round) are the same in both.
import { BestStore, browserStorage, parseBest, type KeyValueStorage } from 'best-store';
import { cueState, NO_CUE, type CueState } from './chance';
import { matchedMask } from './tray';
import type { Word } from './words';

export type Mode = 'normal' | 'spell';

/** Shown in place of a letter the spell mode still hides. */
export const HIDDEN_LETTER = '_';

/** The mode a Scene was started in: normal unless the spell mode was asked for. */
export const modeOf = (data?: { mode?: unknown }): Mode => (data?.mode === 'spell' ? 'spell' : 'normal');

export interface LetterFace {
    /** The text shown at this position of the target word. */
    ch: string;
    /** Whether the tray covers the position. */
    matched: boolean;
}

/** A target word as shown: the spell mode hides what the tray doesn't cover, except the first letter. */
export function targetFaces(mode: Mode, tray: readonly string[], word: string): LetterFace[] {
    const mask = matchedMask(tray, word);
    return [...word].map((c, i) => ({ ch: mode === 'normal' || i === 0 || mask[i] ? c : HIDDEN_LETTER, matched: mask[i] }));
}

/** Chance that a spawn is a panel: the spell mode has none (a panel would give the spelling away). */
export const panelRatioFor = (mode: Mode, ratio: number): number => (mode === 'spell' ? 0 : ratio);

/** The aim cue: none in the spell mode (it would point at the answer). */
export const cueFor = (mode: Mode, tray: readonly string[], targets: readonly Word[]): CueState =>
    mode === 'spell' ? NO_CUE : cueState(tray, targets);

/** The spell mode's key before it became `wordfall.best.spell` (B-223). Read for its score, kept, never deleted. */
export const LEGACY_SPELL_BEST_KEY = 'wordfall-spell.best';

const readItem = (storage: KeyValueStorage, key: string): string | null => {
    try {
        return storage.getItem(key);
    } catch {
        return null;
    }
};

/** Reads `key`, falling back to the legacy spell record when it is valid and higher (a corrupt legacy key is no record). */
const spellStoredValue = (storage: KeyValueStorage, key: string): string | null => {
    const currentRaw = readItem(storage, key);
    const current = parseBest(currentRaw);
    const legacyRaw = readItem(storage, LEGACY_SPELL_BEST_KEY);
    const legacy = parseBest(legacyRaw);
    return legacy && (!current || legacy.score > current.score) ? legacyRaw : currentRaw;
};

/** Writes go to the new key; reads pick the higher of the new and legacy records. */
const spellStorage = (read: () => KeyValueStorage | null): (() => KeyValueStorage | null) => () => {
    const storage = read();
    if (!storage) return null;
    return {
        getItem: (key) => spellStoredValue(storage, key),
        setItem: (key, value) => storage.setItem(key, value),
    };
};

/** One best record per mode; the normal one is what the index page reads. */
export const createBestStores = (storage?: () => KeyValueStorage | null): Record<Mode, BestStore> => ({
    normal: new BestStore('wordfall', { storage }),
    spell: new BestStore('wordfall', { mode: 'spell', storage: spellStorage(storage ?? browserStorage) }),
});
