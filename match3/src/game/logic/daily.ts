// The daily board (docs/spec/daily-board.md): a seeded 30-move play whose board and refills come from the
// device's local date, and that day's own best record. Pure: the date, the storage and the rng are injected.
import { BestStore, browserStorage, localDateString, parseBest, type Best, type KeyValueStorage } from 'best-store';
import { GAME_ID, MOVES } from '../params';
import { type Partners, diagonalPartners, knightPartners, swapPartners } from './board';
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

/** How the stones of a daily day may swap (docs/spec/daily-board.md "日付と交換ルール"). */
export type DailyRule = 'basic' | 'diagonal' | 'knight';
/** The three rules in the order the days take them from `DAILY_RULE_FROM_DATE` on. */
export const DAILY_RULES: readonly DailyRule[] = ['basic', 'diagonal', 'knight'];
/** Dates before this one (`YYYY-MM-DD`) keep the basic rule and the board they had (a day not yet delivered). */
export const DAILY_RULE_FROM_DATE = '2027-02-01';

const DAY_MS = 86400000;
const RULE_PARTNERS: Record<DailyRule, Partners> = {
    basic: swapPartners,
    diagonal: diagonalPartners,
    knight: knightPartners,
};

/** The day's number (days since 1970-01-01, UTC so no time zone or DST shift). */
function dayNumber(dateKey: string): number {
    const [year, month, day] = dateKey.split('-').map(Number);
    return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

/** The swap rule of a day: basic before the start date, then basic, diagonal and knight day by day. */
export const dailyRule = (dateKey: string): DailyRule => {
    if (dateKey < DAILY_RULE_FROM_DATE) return 'basic';
    const offset = dayNumber(dateKey) - dayNumber(DAILY_RULE_FROM_DATE);
    return DAILY_RULES[((offset % 3) + 3) % 3];
};

/** Who may swap with whom on that day (docs/spec/daily-board.md). */
export const dailyPartners = (dateKey: string): Partners => RULE_PARTNERS[dailyRule(dateKey)];

/** The day's single stage: no goal, `MOVES` moves and the day's swap rule. */
export const dailyStage = (dateKey: string): StageDef => ({ ...DAILY_STAGE, swapPartners: dailyPartners(dateKey) });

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

/** A daily play: 8 x 8, 6 colours, `MOVES` moves, the day's swap rule and no stage goal. */
export const createDailyRound = (dateKey: string): Round =>
    new Round(dailyRng(dateKey), { stages: [dailyStage(dateKey)], index: 0, score: 0 });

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
