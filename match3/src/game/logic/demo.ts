// The Title's demo (docs/spec/title-demo.md): a bot that plays the pure Round, and the DemoGame the shared
// `title-demo` package drives. Pure: no Phaser, no time; the random numbers and the "is the last move still
// being replayed" check come in as arguments.
import type { DemoGame, DemoOptions } from 'title-demo';
import { COLS, DEMO_DECOYS, DEMO_FADE_MS, DEMO_MOVES_PER_RUN, DEMO_THINK_MS, DEMO_WAIT_MS, MOVES, ROWS } from '../params';
import {
    type Board,
    type Kinds,
    type Partners,
    type Pos,
    type Rng,
    canSwap,
    samePos,
    swapCells,
    swapPartners,
} from './board';
import { DAILY_STAGE, dailyPartners, type Mode } from './daily';
import { Round, type Step } from './round';
import { planClear } from './special';
import type { StageDef } from './stages';

/** Measuring a move only needs the count, so the colour swept by a caught colour stone is fixed. */
const measureRng = () => 0;

/** A move: two stones the swap rule joins; `a` is the one first in the search order (left or upper). */
export type Move = [Pos, Pos];

/** The demo's swap rule: DAILY shows that day's rule, STAGE the basic one (docs/spec/title-demo.md). */
export const demoPartners = (mode: Mode, dateKey: string): Partners =>
    mode === 'daily' ? dailyPartners(dateKey) : swapPartners;

const sameMove = (x: Move, y: Move): boolean =>
    (samePos(x[0], y[0]) && samePos(x[1], y[1])) || (samePos(x[0], y[1]) && samePos(x[1], y[0]));

/**
 * Every pair the rule joins once, row by row from the top, left to right, in the order of the rule's partners
 * (basic: the right neighbour before the lower one; diagonal: down-right before down-left; knight: the rule order).
 */
export function candidateMoves(partners: Partners = swapPartners): Move[] {
    const out: Move[] = [];
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const a = { r, c };
            for (const b of partners(a, ROWS, COLS)) {
                if ((b.r > a.r || (b.r === a.r && b.c > a.c)) && canSwap(a, b, ROWS, COLS, partners)) out.push([a, b]);
            }
        }
    }
    return out;
}

/** How many stones the first clear of the swap removes (stones that turn special included); null when it makes no clear. */
function firstClearCount(board: Board, kinds: Kinds, [a, b]: Move): number | null {
    const trial = board.map((row) => [...row]);
    const trialKinds = kinds.map((row) => [...row]);
    swapCells(trial, a, b);
    [trialKinds[a.r][a.c], trialKinds[b.r][b.c]] = [trialKinds[b.r][b.c], trialKinds[a.r][a.c]];
    return planClear(trial, trialKinds, [a, b], measureRng)?.count ?? null;
}

/**
 * The swaps that make a clear, best first: the most stones in the first clear, the earlier one in the search order
 * on a tie. The previous move is left out, unless it is the only one. Refills are not looked ahead (they depend on
 * the random numbers). The first one is the bot's move.
 */
export function rankMoves(
    board: Board,
    kinds: Kinds,
    last: Move | null,
    partners: Partners = swapPartners,
): Move[] {
    const scored: { move: Move; count: number }[] = [];
    for (const move of candidateMoves(partners)) {
        const count = firstClearCount(board, kinds, move);
        if (count !== null) scored.push({ move, count });
    }
    const fresh = last ? scored.filter((s) => !sameMove(s.move, last)) : scored;
    const pool = fresh.length > 0 ? fresh : scored;
    // Array.prototype.sort is stable: equal counts keep the search order.
    return [...pool].sort((x, y) => y.count - x.count).map((s) => s.move);
}

/** The bot's move: the best of `rankMoves`; null when no swap makes a clear. */
export function chooseMove(
    board: Board,
    kinds: Kinds,
    last: Move | null,
    partners: Partners = swapPartners,
): Move | null {
    return rankMoves(board, kinds, last, partners)[0] ?? null;
}

/**
 * The stones the demo's frame passes before it rests on the chosen stone: the first stone of the runner-up moves in
 * turn, leaving out the chosen stone and stones already taken. Fewer than `count` when the moves run out.
 */
export function pickDecoys(ranked: Move[], chosen: Move, count: number = DEMO_DECOYS): Pos[] {
    const out: Pos[] = [];
    for (const move of ranked) {
        if (out.length >= count) break;
        const a = move[0];
        if (samePos(a, chosen[0]) || out.some((p) => samePos(p, a))) continue;
        out.push(a);
    }
    return out;
}

/** One rest of the demo's frame: on `cell` from `startMs` to `endMs` after the move was decided. */
export interface Rest {
    cell: Pos;
    startMs: number;
    endMs: number;
}

/** The frame's rests: every decoy, then the chosen stone `a`, each `DEMO_THINK_MS`. The swap starts at the last `endMs` (the view waits each rest's length in turn, so a frame or so of drift is allowed). */
export function thinkTimeline(decoys: Pos[], a: Pos): Rest[] {
    return [...decoys, a].map((cell, i) => ({ cell, startMs: i * DEMO_THINK_MS, endMs: (i + 1) * DEMO_THINK_MS }));
}

export interface DemoState {
    round: Round;
    lastMove: Move | null;
}

/** What the Scene replays for one move. */
export interface DemoDetail {
    a: Pos;
    b: Pos;
    /** The stones the frame passes before it rests on `a` (docs/spec/title-demo.md "迷う動き"). */
    decoys: Pos[];
    steps: Step[];
    /** The board was stuck after the move and was rearranged (the Scene redraws it after the replay). */
    shuffled: boolean;
}

export const DEMO_OPTIONS: DemoOptions = {
    // One more than a run plays: `plan` ends the run (null) after DEMO_MOVES_PER_RUN moves, once the playback is over.
    rounds: DEMO_MOVES_PER_RUN + 1,
    timing: { stepMs: DEMO_WAIT_MS, waitMs: DEMO_WAIT_MS, fadeMs: DEMO_FADE_MS },
};

/**
 * One run is `DEMO_MOVES_PER_RUN` moves of a fresh Round (its own random numbers, not the Game's) with the swap
 * rule `partners` (basic when left out). While the last move is still being replayed (`isBusy`), the next move waits.
 */
export function createDemoGame(
    rng: Rng,
    isBusy: () => boolean,
    partners: Partners = swapPartners,
): DemoGame<DemoState, Move, DemoDetail> {
    const stage: StageDef = { ...DAILY_STAGE, swapPartners: partners };
    return {
        start: () => ({ round: new Round(rng, { stages: [stage], index: 0 }), lastMove: null }),
        plan: (s) => {
            if (isBusy()) return 'pending';
            const done = s.round.moves <= MOVES - DEMO_MOVES_PER_RUN;
            const move = done ? null : chooseMove(s.round.board, s.round.kinds, s.lastMove, partners);
            return move ? [move] : null;
        },
        play: (s, move) => {
            const [a, b] = move;
            // The decoys come from the board and the previous move the plan was made from (before the swap).
            const decoys = pickDecoys(rankMoves(s.round.board, s.round.kinds, s.lastMove, partners), move);
            const out = s.round.swap(a, b);
            s.lastMove = move;
            if (!out.accepted) return { moved: false, roundDone: false, detail: { a, b, decoys, steps: [], shuffled: false } };
            const shuffled = out.next === 'shuffle';
            if (shuffled) s.round.reshuffle();
            return { moved: true, roundDone: true, detail: { a, b, decoys, steps: out.steps, shuffled } };
        },
    };
}
