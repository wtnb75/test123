// The daily board (docs/spec/daily-board.md): a seeded 30-move play whose board and refills come from the
// device's local date, and that day's own best record. Pure: the date, the storage and the rng are injected.
import { BestStore, browserStorage, localDateString, parseBest, type Best, type KeyValueStorage } from 'best-store';
import { GAME_ID, MOVES } from '../params';
import { Round } from './round';
import { isNewBest } from './score';
import type { StageDef } from './stages';

export type Mode = 'stage' | 'daily';

/** The mode a Scene was started in: daily only when asked for, stage otherwise. */
export const modeOf = (data?: { mode?: unknown }): Mode => (data?.mode === 'daily' ? 'daily' : 'stage');

/** The prefix of the string hashed into a day's seed. */
export const DAILY_SEED_PREFIX = 'match3-daily:';
/** The daily play's one stage: the basic rules, 30 moves and no goal (it ends when the moves run out). */
export const DAILY_STAGE: StageDef = { goal: Number.POSITIVE_INFINITY, moves: MOVES };

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** The device's local calendar date as `YYYY-MM-DD`. */
export const dailyDateKey = (date: Date): string => localDateString(date);

/** 32-bit FNV-1a over the ASCII bytes of `text`. */
export const fnv1a32 = (text: string): number => {
    let hash = FNV_OFFSET;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i) & 0xff;
        hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> 0;
};

export const dailySeed = (dateKey: string): number => fnv1a32(`${DAILY_SEED_PREFIX}${dateKey}`);

/** The same mulberry32 as diggle's `createRng`: a stream that only depends on the seed. */
export const mulberry32 = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export const dailyRng = (dateKey: string): (() => number) => mulberry32(dailySeed(dateKey));

/** A daily play: the basic rules (8 x 8, 6 colours, MOVES moves, neighbour swaps) with no stage goal. */
export const createDailyRound = (dateKey: string): Round =>
    new Round(dailyRng(dateKey), { stages: [DAILY_STAGE], index: 0, score: 0 });

/** The label saved with a daily best (never shown on the index page, which reads `match3.best`). */
export const dailyBestLabel = (score: number): string => `DAILY ${score}`;

/** `DAILY BEST 1230`, or `DAILY BEST ---` when that day has no record yet. */
export const formatDailyBest = (best: Best | null): string => (best ? `DAILY BEST ${best.score}` : 'DAILY BEST ---');

/** The day's best in `match3.best.daily`, read only while its date is still `dateKey`. */
export const createDailyBestStore = (
    dateKey: string,
    options: { storage?: () => KeyValueStorage | null } = {},
): BestStore => {
    const read = options.storage ?? browserStorage;
    const datedStorage = (): KeyValueStorage | null => {
        const storage = read();
        if (!storage) return null;
        return {
            getItem: (key) => {
                const raw = storage.getItem(key);
                const best = parseBest(raw);
                return best !== null && best.date === dateKey ? raw : null;
            },
            setItem: (key, value) => storage.setItem(key, value),
        };
    };
    return new BestStore(GAME_ID, { mode: 'daily', storage: datedStorage, today: () => dateKey });
};

/** Records `score` as today's daily best when it is a new record (`isNewBest` rules); 0 is never recorded. */
export const recordDailyBest = (store: BestStore, score: number): { best: Best | null; isNew: boolean } => {
    const previous = store.load();
    const isNew = isNewBest(previous?.score ?? null, score);
    if (isNew) store.record(score, dailyBestLabel(score));
    return { best: store.load(), isNew };
};

let cached: { dateKey: string; store: BestStore } | null = null;

/** The page's one store for `dateKey`; a new day makes a new store (yesterday's memory copy is left behind). */
export const pageDailyBest = (dateKey: string): BestStore => {
    if (cached?.dateKey !== dateKey) cached = { dateKey, store: createDailyBestStore(dateKey) };
    return cached.store;
};
