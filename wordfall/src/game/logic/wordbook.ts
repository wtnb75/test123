// Wordbook (docs/spec/wordbook.md): the words completed so far, kept across plays. Same spirit as the shared
// `best-store`: the key is `<game-dir>.<name>`, the storage is injected, and a storage that fails never stops the
// game (the words are then kept in memory for the page's lifetime).
import { browserStorage, type KeyValueStorage } from 'best-store';
import { WORDS } from './words';

export const WORDBOOK_KEY = 'wordfall.wordbook';

export interface WordbookRow {
    en: string;
    ja: string;
}

/** The saved words of a raw value, in order and without duplicates; anything unreadable is "no record". */
export function parseWordbook(raw: string | null): string[] {
    if (raw === null) return [];
    try {
        const v: unknown = JSON.parse(raw);
        const words = typeof v === 'object' && v !== null ? (v as { words?: unknown }).words : undefined;
        if (!Array.isArray(words)) return [];
        return unique(words.filter((w): w is string => typeof w === 'string'));
    } catch {
        return [];
    }
}

const unique = (words: readonly string[]): string[] => [...new Set(words)];

export class Wordbook {
    /** Every word recorded on this page, whether or not the storage took it. */
    private memory: string[] = [];

    /** `storage` is read on every call, so one that becomes unavailable later does not throw. */
    constructor(private readonly storage: () => KeyValueStorage | null = browserStorage) {}

    /** Completed words, in order of first completion: the saved ones, then those only held in memory. */
    load(): string[] {
        return unique([...this.read(), ...this.memory]);
    }

    /** Records words that were completed; the ones already there are not added again. Never throws. */
    add(words: readonly string[]): void {
        const before = this.load();
        const all = unique([...before, ...words]);
        if (all.length === before.length) return;
        // Always kept in memory too: a read that fails would otherwise lose what a write just saved.
        this.memory = all;
        try {
            this.storage()?.setItem(WORDBOOK_KEY, JSON.stringify({ words: all }));
        } catch {
            // Only the memory copy survives, for the rest of the page's life.
        }
    }

    private read(): string[] {
        try {
            return parseWordbook(this.storage()?.getItem(WORDBOOK_KEY) ?? null);
        } catch {
            return [];
        }
    }
}

/** List rows, newest first; words that are not in the word list are left out. */
export function wordbookRows(words: readonly string[]): WordbookRow[] {
    const meaning = new Map(WORDS.map((w) => [w.en, w.ja]));
    return words
        .filter((en) => meaning.has(en))
        .reverse()
        .map((en) => ({ en, ja: meaning.get(en) ?? '' }));
}

/** `完成 12 / 108`: completed words (those in the list) out of the list size. */
export const formatWordbookCount = (completed: number): string => `完成 ${completed} / ${WORDS.length}`;
