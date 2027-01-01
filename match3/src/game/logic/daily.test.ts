import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { COLORS, MOVES } from '../params';
import {
    diagonalPartners,
    findMatches,
    hasMove,
    isDiagonalRule,
    isKnightRule,
    knightPartners,
    swapPartners,
} from './board';
import {
    DAILY_RULE_FROM_DATE,
    DAILY_RULES,
    DAILY_STAGE,
    createDailyBestStore,
    createDailyRound,
    dailyBestLabel,
    dailyDateKey,
    dailyPartners,
    dailyRng,
    dailyRule,
    dailySeed,
    dailyStage,
    fnv1a32,
    formatDailyBest,
    modeOf,
    mulberry32,
    pageDailyBest,
    recordDailyBest,
} from './daily';
import { findHint } from './hint';
import { Round } from './round';
import { afterTurn } from './stages';

function memory(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
    const data = { ...initial };
    return {
        data,
        getItem: (k) => data[k] ?? null,
        setItem: (k, v) => {
            data[k] = v;
        },
    };
}

const TODAY = '2026-12-31';
const NEXT_DAY = '2027-01-01';

/** `YYYY-MM-DD` of `days` after `dateKey` (UTC, so no DST shift). */
function addDays(dateKey: string, days: number): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    const at = new Date(Date.UTC(y, m - 1, d + days));
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

const BASIC_DAY = DAILY_RULE_FROM_DATE;
const DIAGONAL_DAY = addDays(DAILY_RULE_FROM_DATE, 1);
const KNIGHT_DAY = addDays(DAILY_RULE_FROM_DATE, 2);

describe('dailyDateKey', () => {
    it('formats the local calendar date as YYYY-MM-DD', () => {
        expect(dailyDateKey(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
        expect(dailyDateKey(new Date(2027, 0, 1, 0, 0, 0))).toBe('2027-01-01');
        expect(dailyDateKey(new Date(2026, 0, 5, 12, 0, 0))).toBe('2026-01-05');
    });
});

describe('dailySeed / dailyRng (docs/spec/daily-board.md "種")', () => {
    it('hashes the seed string with 32-bit FNV-1a', () => {
        expect(fnv1a32('match3-daily:2026-12-31')).toBe(2948218206);
        expect(dailySeed('2026-12-31')).toBe(2948218206);
        expect(dailySeed('2027-01-01')).toBe(1891076570);
    });

    it('starts mulberry32 with the expected values for a day', () => {
        const rng = mulberry32(dailySeed(TODAY));
        expect(rng()).toBeCloseTo(0.2819293364882469, 12);
        expect(rng()).toBeCloseTo(0.8591127931140363, 12);
        expect(rng()).toBeCloseTo(0.9224360145162791, 12);
    });

    it('gives the same stream for the same day and another stream for another day', () => {
        const a = dailyRng(TODAY);
        const b = dailyRng(TODAY);
        const c = dailyRng(NEXT_DAY);
        expect(a()).toBe(b());
        expect(dailyRng(TODAY)()).not.toBe(c());
    });
});

describe('createDailyRound', () => {
    it('plays the basic rules: 8 x 8, 6 colours, MOVES moves, neighbour swaps, no stage goal', () => {
        const round = createDailyRound(TODAY);
        expect(round.moves).toBe(MOVES);
        expect(round.score).toBe(0);
        expect(round.board).toHaveLength(8);
        expect(round.board.every((row) => row.length === 8)).toBe(true);
        expect(round.board.flat().every((v) => v !== null && v >= 0 && v < COLORS)).toBe(true);
        expect(findMatches(round.board)).toEqual([]);
        expect(hasMove(round.board)).toBe(true);
        expect(round.isSlide).toBe(false);
        expect(round.stageNumber).toBe(1);
        expect(DAILY_STAGE.moves).toBe(MOVES);
    });

    it('has the same initial board for the same day, and a different one for another day', () => {
        const a = createDailyRound(TODAY);
        const b = createDailyRound(TODAY);
        const c = createDailyRound(NEXT_DAY);
        expect(a.board).toEqual(b.board);
        expect(a.kinds).toEqual(b.kinds);
        expect(c.board).not.toEqual(a.board);
    });

    it('has the same refills for the same day and the same sequence of swaps', () => {
        const a = createDailyRound(TODAY);
        const b = createDailyRound(TODAY);
        for (let i = 0; i < 6; i++) {
            const move = findHint(a.board, a.kinds, a.partners);
            expect(move).not.toBeNull();
            if (!move) return;
            const outA = a.swap(move[0], move[1]);
            const outB = b.swap(move[0], move[1]);
            expect(outA).toEqual(outB);
            expect(a.board).toEqual(b.board);
            expect(a.kinds).toEqual(b.kinds);
            expect(a.score).toBe(b.score);
        }
    });

    it('ends when the moves run out even with a high score (there is no goal to clear)', () => {
        expect(afterTurn([DAILY_STAGE], 0, 1_000_000_000, 5)).toBe('continue');
        expect(afterTurn([DAILY_STAGE], 0, 1_000_000_000, 0)).toBe('fail');
        const round = createDailyRound(TODAY);
        round.moves = 1;
        const move = findHint(round.board, round.kinds, round.partners);
        expect(move).not.toBeNull();
        if (!move) return;
        const out = round.swap(move[0], move[1]);
        expect(out.accepted).toBe(true);
        if (out.accepted) expect(out.next).toBe('ending');
    });
});

describe("the day's swap rule (docs/spec/daily-board.md)", () => {
    it('starts on a date not yet delivered when the change ships, with the three rules in order', () => {
        expect(DAILY_RULE_FROM_DATE).toBe('2027-01-05');
        expect(DAILY_RULES).toEqual(['basic', 'diagonal', 'knight']);
    });

    it('keeps every date before the start date on the basic rule', () => {
        for (const date of ['2026-12-31', '2027-01-01', '2027-01-04', addDays(DAILY_RULE_FROM_DATE, -1)]) {
            expect(dailyRule(date)).toBe('basic');
            expect(dailyPartners(date)).toBe(swapPartners);
        }
    });

    it('rotates basic, diagonal and knight from the start date, evenly over 90 days', () => {
        expect(dailyRule(BASIC_DAY)).toBe('basic');
        expect(dailyRule(DIAGONAL_DAY)).toBe('diagonal');
        expect(dailyRule(KNIGHT_DAY)).toBe('knight');
        expect(dailyRule(addDays(KNIGHT_DAY, 1))).toBe('basic');
        expect(dailyPartners(BASIC_DAY)).toBe(swapPartners);
        expect(dailyPartners(DIAGONAL_DAY)).toBe(diagonalPartners);
        expect(dailyPartners(KNIGHT_DAY)).toBe(knightPartners);
        const counts: Record<string, number> = { basic: 0, diagonal: 0, knight: 0 };
        for (let i = 0; i < 90; i++) counts[dailyRule(addDays(DAILY_RULE_FROM_DATE, i))] += 1;
        expect(counts).toEqual({ basic: 30, diagonal: 30, knight: 30 });
    });

    it('keeps the rule and the board of dates before the start date exactly as they were', () => {
        const round = createDailyRound('2026-12-31');
        expect(round.partners).toBe(swapPartners);
        expect(round.board.map((row) => row.join(''))).toEqual([
            '15504004',
            '42524200',
            '30212320',
            '13344324',
            '21005405',
            '35445050',
            '33533122',
            '53224153',
        ]);
        const before = '2027-01-04';
        const old = new Round(dailyRng(before), { stages: [DAILY_STAGE], index: 0 });
        expect(createDailyRound(before).board).toEqual(old.board);
        expect(createDailyRound(before).partners).toBe(swapPartners);
    });

    it("builds the day's stage from DAILY_STAGE with the day's partners", () => {
        for (const date of ['2026-12-31', DIAGONAL_DAY, KNIGHT_DAY]) {
            const stage = dailyStage(date);
            expect(stage.goal).toBe(DAILY_STAGE.goal);
            expect(stage.moves).toBe(MOVES);
            expect(stage.swapPartners).toBe(dailyPartners(date));
            expect(stage.slide).toBeUndefined();
        }
    });

    it('plays a diagonal day with diagonal swaps and a hint of the day', () => {
        const round = createDailyRound(DIAGONAL_DAY);
        expect(round.partners).toBe(diagonalPartners);
        expect(isDiagonalRule(round.partners)).toBe(true);
        expect(isKnightRule(round.partners)).toBe(false);
        expect(hasMove(round.board, round.partners)).toBe(true);
        const move = findHint(round.board, round.kinds, round.partners);
        expect(move).not.toBeNull();
        if (!move) return;
        expect(Math.abs(move[0].r - move[1].r)).toBe(1);
        expect(Math.abs(move[0].c - move[1].c)).toBe(1);
        expect(round.swap(move[0], move[1]).accepted).toBe(true);
        expect(createDailyRound(DIAGONAL_DAY).swap({ r: 0, c: 0 }, { r: 0, c: 1 }).accepted).toBe(false);
    });

    it('plays a knight day with knight swaps and a hint of the day', () => {
        const round = createDailyRound(KNIGHT_DAY);
        expect(round.partners).toBe(knightPartners);
        expect(isKnightRule(round.partners)).toBe(true);
        expect(isDiagonalRule(round.partners)).toBe(false);
        expect(hasMove(round.board, round.partners)).toBe(true);
        const move = findHint(round.board, round.kinds, round.partners);
        expect(move).not.toBeNull();
        if (!move) return;
        expect(Math.abs(move[0].r - move[1].r) * Math.abs(move[0].c - move[1].c)).toBe(2);
        expect(round.swap(move[0], move[1]).accepted).toBe(true);
        expect(createDailyRound(KNIGHT_DAY).swap({ r: 0, c: 0 }, { r: 0, c: 1 }).accepted).toBe(false);
    });

    it('gives the same rule, board and refills for the same day on a diagonal and a knight day', () => {
        for (const date of [DIAGONAL_DAY, KNIGHT_DAY]) {
            const a = createDailyRound(date);
            const b = createDailyRound(date);
            expect(a.partners).toBe(b.partners);
            expect(a.board).toEqual(b.board);
            for (let i = 0; i < 6; i++) {
                let move = findHint(a.board, a.kinds, a.partners);
                if (!move) {
                    a.reshuffle();
                    b.reshuffle();
                    move = findHint(a.board, a.kinds, a.partners);
                }
                expect(move).not.toBeNull();
                if (!move) return;
                const outA = a.swap(move[0], move[1]);
                const outB = b.swap(move[0], move[1]);
                expect(outA).toEqual(outB);
                expect(a.board).toEqual(b.board);
                expect(a.kinds).toEqual(b.kinds);
                expect(a.score).toBe(b.score);
            }
        }
    });

    it('gives three different rules and boards on the three days from the start date', () => {
        const days = [BASIC_DAY, DIAGONAL_DAY, KNIGHT_DAY];
        expect(new Set(days.map(dailyRule)).size).toBe(3);
        const boards = days.map((date) => JSON.stringify(createDailyRound(date).board));
        expect(new Set(boards).size).toBe(3);
    });
});

describe('the daily best', () => {
    it('is stored under match3.best.daily with the day as its date and an English label', () => {
        const storage = memory();
        const store = createDailyBestStore(TODAY, { storage: () => storage });
        expect(store.key).toBe('match3.best.daily');
        expect(store.load()).toBeNull();
        expect(recordDailyBest(store, 1200)).toEqual({
            best: { score: 1200, label: 'DAILY 1200', date: TODAY },
            isNew: true,
        });
        expect(JSON.parse(storage.data['match3.best.daily'])).toEqual({
            score: 1200,
            label: 'DAILY 1200',
            date: TODAY,
        });
    });

    it('keeps the best of the day: a tie or a lower score is not a new best, a higher one is', () => {
        const storage = memory();
        const store = createDailyBestStore(TODAY, { storage: () => storage });
        recordDailyBest(store, 1200);
        expect(recordDailyBest(store, 1200).isNew).toBe(false);
        expect(recordDailyBest(store, 1199).isNew).toBe(false);
        expect(recordDailyBest(store, 1400)).toEqual({
            best: { score: 1400, label: 'DAILY 1400', date: TODAY },
            isNew: true,
        });
        expect(store.load()?.score).toBe(1400);
    });

    it('does not record a score of 0', () => {
        const storage = memory();
        const store = createDailyBestStore(TODAY, { storage: () => storage });
        expect(recordDailyBest(store, 0)).toEqual({ best: null, isNew: false });
        expect(storage.data).toEqual({});
    });

    it('is not shown on the next day, and a new day writes its own record', () => {
        const storage = memory();
        const today = createDailyBestStore(TODAY, { storage: () => storage });
        recordDailyBest(today, 1200);
        const tomorrow = createDailyBestStore(NEXT_DAY, { storage: () => storage });
        expect(tomorrow.load()).toBeNull();
        expect(recordDailyBest(tomorrow, 500)).toEqual({
            best: { score: 500, label: 'DAILY 500', date: NEXT_DAY },
            isNew: true,
        });
        expect(tomorrow.load()?.score).toBe(500);
        // A store reading that day again (as the page does after the day changes) sees no record.
        expect(createDailyBestStore(TODAY, { storage: () => storage }).load()).toBeNull();
    });

    it('treats a record without a date, a record of another day or a broken value as no record', () => {
        for (const raw of [
            '{"score":900,"label":"DAILY 900"}',
            '{"score":900,"label":"DAILY 900","date":"2026-12-30"}',
            'garbage',
        ]) {
            const storage = memory({ 'match3.best.daily': raw });
            expect(createDailyBestStore(TODAY, { storage: () => storage }).load()).toBeNull();
        }
    });

    it('does not touch the all-time best, and the all-time best is not the daily best', () => {
        const storage = memory();
        const normal = new BestStore('match3', { storage: () => storage, today: () => TODAY });
        normal.record(9000, '9000点');
        const daily = createDailyBestStore(TODAY, { storage: () => storage });
        expect(daily.load()).toBeNull();
        recordDailyBest(daily, 1200);
        expect(normal.load()).toEqual({ score: 9000, label: '9000点', date: TODAY });
    });

    it('keeps working in memory when the storage is missing', () => {
        const store = createDailyBestStore(TODAY, { storage: () => null });
        expect(recordDailyBest(store, 300).isNew).toBe(true);
        expect(store.load()?.score).toBe(300);
    });

    it('reuses one store per day on the page and swaps it when the day changes', () => {
        const a = pageDailyBest('2098-01-01');
        expect(pageDailyBest('2098-01-01')).toBe(a);
        const b = pageDailyBest('2098-01-02');
        expect(b).not.toBe(a);
        expect(a.key).toBe('match3.best.daily');
    });

    it('formats the daily best and its label without Japanese', () => {
        expect(dailyBestLabel(1234)).toBe('DAILY 1234');
        expect(formatDailyBest(null)).toBe('DAILY BEST ---');
        expect(formatDailyBest({ score: 1234, label: dailyBestLabel(1234) })).toBe('DAILY BEST 1234');
        expect(/[\u3040-\u30ff\u4e00-\u9fff]/.test(dailyBestLabel(1234) + formatDailyBest(null))).toBe(false);
    });
});

describe('modeOf', () => {
    it('is daily only for the daily mode, and stage otherwise', () => {
        expect(modeOf({ mode: 'daily' })).toBe('daily');
        expect(modeOf({ mode: 'stage' })).toBe('stage');
        expect(modeOf({ mode: 'other' })).toBe('stage');
        expect(modeOf({})).toBe('stage');
        expect(modeOf(undefined)).toBe('stage');
    });
});
