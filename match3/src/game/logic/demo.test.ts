// The Title demo's bot and run (docs/spec/title-demo.md "ボット" "デモの進め方" "テスト観点").
import { describe, expect, it, vi } from 'vitest';
import { TitleDemoRunner } from 'title-demo';
import {
    COLS,
    DEMO_DECOYS,
    DEMO_FADE_MS,
    DEMO_HOLD_MS,
    DEMO_MOVES_PER_RUN,
    DEMO_THINK_MS,
    DEMO_WAIT_MS,
    MOVES,
    ROWS,
} from '../params';
import { diagonalPartners, knightPartners, normalKinds, swapPartners } from './board';
import {
    candidateMoves,
    chooseMove,
    createDemoGame,
    DEMO_OPTIONS,
    demoPartners,
    pickDecoys,
    rankMoves,
    thinkTimeline,
    type DemoDetail,
    type DemoState,
    type Move,
} from './demo';
import { Round } from './round';
import { pos, seeded, setBoard, stamp, uniqueBoard } from './testing';

/** Stamps colour `color` at `cols` of `row` on a board with no match: a gap in the pattern leaves a 3-run one swap away. */
function withThree(board: ReturnType<typeof uniqueBoard>, row: number, color: number, cols: number[]) {
    return stamp(board, color, cols.map((c) => [row, c] as [number, number]));
}

const kinds = () => normalKinds(ROWS, COLS);

describe('candidateMoves (the search order)', () => {
    it('lists every neighbouring pair once: 2 x 8 x 7 = 112 moves', () => {
        expect(candidateMoves()).toHaveLength(112);
    });

    it('starts with the top-left stone, its right neighbour before its lower one', () => {
        const moves = candidateMoves();
        expect(moves[0]).toEqual([pos(0, 0), pos(0, 1)]);
        expect(moves[1]).toEqual([pos(0, 0), pos(1, 0)]);
    });

    it('puts the left or upper stone first in every pair', () => {
        for (const [a, b] of candidateMoves()) {
            if (a.r === b.r) expect(a.c + 1).toBe(b.c);
            else expect(a.r + 1).toBe(b.r);
        }
    });

    it('lists the 98 diagonal pairs of a diagonal day, down-right before down-left', () => {
        const moves = candidateMoves(diagonalPartners);
        expect(moves).toHaveLength(98);
        expect(moves.slice(0, 3)).toEqual([
            [pos(0, 0), pos(1, 1)],
            [pos(0, 1), pos(1, 2)],
            [pos(0, 1), pos(1, 0)],
        ]);
        for (const [a, b] of moves) {
            expect(Math.abs(a.r - b.r)).toBe(1);
            expect(Math.abs(a.c - b.c)).toBe(1);
        }
    });

    it('lists the 168 knight pairs of a knight day, in the rule order', () => {
        const moves = candidateMoves(knightPartners);
        expect(moves).toHaveLength(168);
        expect(moves.slice(0, 4)).toEqual([
            [pos(0, 0), pos(2, 1)],
            [pos(0, 0), pos(1, 2)],
            [pos(0, 1), pos(2, 2)],
            [pos(0, 1), pos(2, 0)],
        ]);
        for (const [a, b] of moves) {
            expect(Math.abs(a.r - b.r) * Math.abs(a.c - b.c)).toBe(2);
        }
    });
});

describe('the bot on a diagonal or knight day (docs/spec/daily-board.md)', () => {
    /** Row 0 is 7, gap, 7 and the third 7 sits diagonally below the gap (1, 2): only a diagonal swap clears. */
    const diagonalBoard = () => stamp(uniqueBoard(ROWS, COLS), 7, [[0, 0], [0, 2], [1, 2]]);
    /** Column 0 is 7, 7, gap and the third 7 sits a knight's move away (0, 1): only a knight swap clears. */
    const knightBoard = () => stamp(uniqueBoard(ROWS, COLS), 7, [[0, 0], [1, 0], [0, 1]]);

    it('picks the diagonal swap that makes the row and none under the basic rule', () => {
        const board = diagonalBoard();
        expect(chooseMove(board, kinds(), null)).toBeNull();
        expect(chooseMove(board, kinds(), null, knightPartners)).toBeNull();
        expect(chooseMove(board, kinds(), null, diagonalPartners)).toEqual([pos(0, 1), pos(1, 2)]);
    });

    it('picks the knight swap that makes the column and none under the basic rule', () => {
        const board = knightBoard();
        expect(chooseMove(board, kinds(), null)).toBeNull();
        expect(chooseMove(board, kinds(), null, diagonalPartners)).toBeNull();
        expect(chooseMove(board, kinds(), null, knightPartners)).toEqual([pos(0, 1), pos(2, 0)]);
    });

    it('ranks and chooses only moves of the rule it is given', () => {
        const board = diagonalBoard();
        expect(rankMoves(board, kinds(), null)).toEqual([]);
        expect(rankMoves(board, kinds(), null, diagonalPartners)).toEqual([[pos(0, 1), pos(1, 2)]]);
        expect(rankMoves(board, kinds(), null, knightPartners)).toEqual([]);
    });

    it('runs the demo round with the given rule: plan and play use that rule', () => {
        for (const [partners, shape] of [
            [diagonalPartners, (a: { r: number; c: number }, b: { r: number; c: number }) => Math.abs(a.r - b.r) === 1 && Math.abs(a.c - b.c) === 1],
            [knightPartners, (a: { r: number; c: number }, b: { r: number; c: number }) => Math.abs(a.r - b.r) * Math.abs(a.c - b.c) === 2],
        ] as const) {
            const game = createDemoGame(seeded(1), () => false, partners);
            const state = game.start();
            expect(state.round.partners).toBe(partners);
            const plan = game.plan(state) as Move[];
            expect(plan).toHaveLength(1);
            const [[a, b]] = plan;
            expect(shape(a, b)).toBe(true);
            const result = game.play(state, plan[0]);
            expect(result.moved).toBe(true);
            expect(result.detail.steps.length).toBeGreaterThan(0);
            expect(result.detail.decoys.every((d) => !(d.r === a.r && d.c === a.c))).toBe(true);
        }
    });
});

describe('demoPartners (the Title demo rule for the selected mode)', () => {
    const BASIC_DAY = '2027-02-01';
    const DIAGONAL_DAY = '2027-02-02';
    const KNIGHT_DAY = '2027-02-03';

    it('uses the day rule for DAILY and the basic rule for STAGE', () => {
        expect(demoPartners('daily', BASIC_DAY)).toBe(swapPartners);
        expect(demoPartners('daily', '2026-12-31')).toBe(diagonalPartners);
        expect(demoPartners('daily', DIAGONAL_DAY)).toBe(diagonalPartners);
        expect(demoPartners('daily', KNIGHT_DAY)).toBe(knightPartners);
        expect(demoPartners('stage', BASIC_DAY)).toBe(swapPartners);
        expect(demoPartners('stage', DIAGONAL_DAY)).toBe(swapPartners);
        expect(demoPartners('stage', KNIGHT_DAY)).toBe(swapPartners);
    });

    it('builds the demo game of the selected mode with that rule', () => {
        const daily = createDemoGame(seeded(1), () => false, demoPartners('daily', DIAGONAL_DAY));
        expect(daily.start().round.partners).toBe(diagonalPartners);
        const stage = createDemoGame(seeded(1), () => false, demoPartners('stage', DIAGONAL_DAY));
        expect(stage.start().round.partners).toBe(swapPartners);
    });
});

describe('chooseMove (hand-made boards)', () => {
    it('picks the only swap that makes a clear', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        expect(chooseMove(board, kinds(), null)).toEqual([pos(0, 2), pos(0, 3)]);
    });

    it('picks the swap whose first clear removes more stones (4 beats 3, though the 3 is higher up)', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 5, 8, [0, 1, 3, 4]);
        stamp(board, 8, [[4, 2]]); // dropping it into the gap makes a run of 4
        expect(chooseMove(board, kinds(), null)).toEqual([pos(4, 2), pos(5, 2)]);
    });

    it('counts the stones a special stone removes: a line stone in the run clears its row', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 3, 8, [0, 1, 3]);
        const k = kinds();
        k[3][1] = 'lineRow';
        expect(chooseMove(board, k, null)).toEqual([pos(3, 2), pos(3, 3)]);
    });

    it('moves the stone kinds with the swap: a line stone swapped into the run clears its row', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 3, 8, [0, 1, 3]);
        const k = kinds();
        k[3][3] = 'lineRow'; // it travels from column 3 into the run at column 2
        expect(chooseMove(board, k, null)).toEqual([pos(3, 2), pos(3, 3)]);
    });

    it('takes the upper row on a tie', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 5, 8, [0, 1, 3]);
        withThree(board, 0, 7, [0, 1, 3]);
        expect(chooseMove(board, kinds(), null)).toEqual([pos(0, 2), pos(0, 3)]);
    });

    it('takes the left one on a tie in the same row', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 0, 9, [4, 5, 7]);
        expect(chooseMove(board, kinds(), null)).toEqual([pos(0, 2), pos(0, 3)]);
    });

    it('leaves out the previous move (also when it is given the other way round)', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 5, 8, [0, 1, 3]);
        const upper: Move = [pos(0, 2), pos(0, 3)];
        expect(chooseMove(board, kinds(), upper)).toEqual([pos(5, 2), pos(5, 3)]);
        expect(chooseMove(board, kinds(), [upper[1], upper[0]])).toEqual([pos(5, 2), pos(5, 3)]);
    });

    it('plays the previous move again when it is the only one left', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        const only: Move = [pos(0, 2), pos(0, 3)];
        expect(chooseMove(board, kinds(), only)).toEqual(only);
    });

    it('returns null when no swap makes a clear', () => {
        expect(chooseMove(uniqueBoard(ROWS, COLS), kinds(), null)).toBeNull();
    });

    it('leaves the board and the stone kinds as they were', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        const k = kinds();
        const before = JSON.stringify([board, k]);
        chooseMove(board, k, null);
        expect(JSON.stringify([board, k])).toBe(before);
    });

    it('chooses the same move for the same board (no randomness)', () => {
        const round = new Round(seeded(3));
        expect(chooseMove(round.board, round.kinds, null)).toEqual(chooseMove(round.board, round.kinds, null));
    });
});

describe('rankMoves', () => {
    it('lists the moves best first: more stones first, the search order on a tie', () => {
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 2, 9, [0, 1, 3]);
        withThree(board, 5, 8, [0, 1, 3, 4]);
        stamp(board, 8, [[4, 2]]);
        const ranked = rankMoves(board, kinds(), null);
        expect(ranked.slice(0, 3)).toEqual([
            [pos(4, 2), pos(5, 2)], // 4 stones
            [pos(0, 2), pos(0, 3)], // 3 stones, upper rows first
            [pos(2, 2), pos(2, 3)],
        ]);
    });

    it('starts with the move chooseMove picks, and is empty when no swap makes a clear', () => {
        const round = new Round(seeded(6));
        expect(rankMoves(round.board, round.kinds, null)[0]).toEqual(chooseMove(round.board, round.kinds, null));
        expect(rankMoves(uniqueBoard(ROWS, COLS), kinds(), null)).toEqual([]);
    });
});

describe('pickDecoys (the first stone of the runner-up moves)', () => {
    const m = (ar: number, ac: number, br: number, bc: number): Move => [pos(ar, ac), pos(br, bc)];

    it('takes the first stone of the next moves in order, up to the count', () => {
        const ranked = [m(4, 2, 5, 2), m(0, 2, 0, 3), m(2, 2, 2, 3), m(6, 1, 6, 2)];
        expect(pickDecoys(ranked, ranked[0])).toEqual([pos(0, 2), pos(2, 2)]);
        expect(pickDecoys(ranked, ranked[0], 1)).toEqual([pos(0, 2)]);
        expect(DEMO_DECOYS).toBe(2);
    });

    it('skips the chosen stone and a stone already taken', () => {
        const ranked = [m(4, 2, 5, 2), m(4, 2, 4, 3), m(0, 2, 0, 3), m(0, 2, 1, 2), m(2, 2, 2, 3)];
        expect(pickDecoys(ranked, ranked[0])).toEqual([pos(0, 2), pos(2, 2)]);
    });

    it('gives fewer when the moves run out (one move: none, two moves: one)', () => {
        const one = [m(4, 2, 5, 2)];
        expect(pickDecoys(one, one[0])).toEqual([]);
        const two = [m(4, 2, 5, 2), m(0, 2, 0, 3)];
        expect(pickDecoys(two, two[0])).toEqual([pos(0, 2)]);
    });

    it('never takes the chosen stone, even when a later move starts on it', () => {
        const ranked = [m(4, 2, 5, 2), m(1, 1, 1, 2), m(4, 2, 4, 3)];
        expect(pickDecoys(ranked, ranked[0])).toEqual([pos(1, 1)]);
    });
});

describe('thinkTimeline (the frame resting on each stone)', () => {
    it('rests on every decoy, then on the chosen stone, 450 ms each, so the swap starts at 1350 ms with 2 decoys', () => {
        const rests = thinkTimeline([pos(0, 2), pos(2, 2)], pos(4, 2));
        expect(DEMO_THINK_MS).toBe(450);
        expect(rests).toEqual([
            { cell: pos(0, 2), startMs: 0, endMs: 450 },
            { cell: pos(2, 2), startMs: 450, endMs: 900 },
            { cell: pos(4, 2), startMs: 900, endMs: 1350 },
        ]);
    });

    it('rests only on the chosen stone with no decoy: the swap starts at 450 ms', () => {
        expect(thinkTimeline([], pos(4, 2))).toEqual([{ cell: pos(4, 2), startMs: 0, endMs: 450 }]);
    });
});

describe('createDemoGame', () => {
    const idle = () => false;

    it('starts a fresh round with all the moves and no previous move', () => {
        const state = createDemoGame(seeded(1), idle).start();
        expect(state.round.moves).toBe(MOVES);
        expect(state.round.score).toBe(0);
        expect(state.lastMove).toBeNull();
    });

    it('builds the same board from the same random numbers, a new one for each start', () => {
        const a = createDemoGame(seeded(4), idle).start();
        const b = createDemoGame(seeded(4), idle).start();
        expect(a.round.board).toEqual(b.round.board);
        const game = createDemoGame(seeded(4), idle);
        expect(game.start()).not.toBe(game.start());
    });

    it('waits (pending) while the last move is still being replayed', () => {
        const game = createDemoGame(seeded(1), () => true);
        expect(game.plan(game.start())).toBe('pending');
    });

    it('plans the bot move as a one-move plan once the replay is over', () => {
        const game = createDemoGame(seeded(1), idle);
        const state = game.start();
        expect(game.plan(state)).toEqual([chooseMove(state.round.board, state.round.kinds, null)]);
    });

    it('plans nothing when no moves are left or the board has no move', () => {
        const game = createDemoGame(seeded(1), idle);
        const out = game.start();
        out.round.moves = 0;
        expect(game.plan(out)).toBeNull();
        const stuck = game.start();
        setBoard(stuck.round.board, uniqueBoard(ROWS, COLS));
        expect(game.plan(stuck)).toBeNull();
    });

    it('plays the planned move: the round advances, the move is remembered, the chain is in the detail', () => {
        const game = createDemoGame(seeded(1), idle);
        const state = game.start();
        const plan = game.plan(state) as Move[];
        const result = game.play(state, plan[0]);
        expect(result.moved).toBe(true);
        expect(result.roundDone).toBe(true);
        expect(result.detail.steps.length).toBeGreaterThan(0);
        expect(result.detail.a).toEqual(plan[0][0]);
        expect(result.detail.b).toEqual(plan[0][1]);
        expect(result.detail.shuffled).toBe(false);
        expect(state.round.moves).toBe(MOVES - 1);
        expect(state.lastMove).toEqual(plan[0]);
    });

    it('puts the decoys of the board before the move in the detail (a hand-made board)', () => {
        const game = createDemoGame(seeded(1), idle);
        const state = game.start();
        const board = withThree(uniqueBoard(ROWS, COLS), 0, 7, [0, 1, 3]);
        withThree(board, 2, 9, [0, 1, 3]);
        withThree(board, 5, 8, [0, 1, 3, 4]);
        stamp(board, 8, [[4, 2]]);
        setBoard(state.round.board, board);
        const plan = game.plan(state) as Move[];
        expect(plan[0]).toEqual([pos(4, 2), pos(5, 2)]);
        const { detail } = game.play(state, plan[0]);
        expect(detail.decoys).toEqual([pos(0, 2), pos(2, 2)]);
    });

    it('reports a swap that makes no clear as not moved, with no steps', () => {
        const game = createDemoGame(seeded(1), idle);
        const state = game.start();
        setBoard(state.round.board, uniqueBoard(ROWS, COLS));
        const result = game.play(state, [pos(0, 0), pos(0, 1)]);
        expect(result.moved).toBe(false);
        expect(result.roundDone).toBe(false);
        expect(result.detail.steps).toEqual([]);
        expect(state.round.moves).toBe(MOVES);
    });

    // The mock stands in for a move that leaves the board stuck (hard to build by hand); `Round`'s own tests cover
    // that `swap` returns `next: 'shuffle'` and that `reshuffle` restores a move.
    it('rearranges a stuck board right after the move and says so in the detail', () => {
        const game = createDemoGame(seeded(1), idle);
        const state = game.start();
        const swap = vi.spyOn(state.round, 'swap').mockReturnValue({ accepted: true, steps: [], next: 'shuffle' });
        const reshuffle = vi.spyOn(state.round, 'reshuffle');
        const result = game.play(state, [pos(0, 0), pos(0, 1)]);
        expect(swap).toHaveBeenCalledWith(pos(0, 0), pos(0, 1));
        expect(reshuffle).toHaveBeenCalledTimes(1);
        expect(result.detail.shuffled).toBe(true);
    });

    it('does not rearrange a board that still has a move', () => {
        const game = createDemoGame(seeded(2), idle);
        const state = game.start();
        const reshuffle = vi.spyOn(state.round, 'reshuffle');
        game.play(state, (game.plan(state) as Move[])[0]);
        expect(reshuffle).not.toHaveBeenCalled();
    });

    it('does not touch the Game: a Round built from the same seed has the same first board after a demo run', () => {
        const before = new Round(seeded(5)).board;
        const game = createDemoGame(seeded(9), idle);
        const state = game.start();
        for (let i = 0; i < DEMO_MOVES_PER_RUN; i++) game.play(state, (game.plan(state) as Move[])[0]);
        expect(new Round(seeded(5)).board).toEqual(before);
    });
});

describe('the bot over whole runs (docs/spec/title-demo.md "品質の性質")', () => {
    it('never gets stuck, always makes a clear, and shows chains and special stones (seeds 1 to 40)', () => {
        let nulls = 0;
        let accepted = 0;
        let chains = 0;
        let specials = 0;
        let longest = 0;
        const decoyProblems: string[] = [];
        for (let seed = 1; seed <= 40; seed++) {
            const game = createDemoGame(seeded(seed), () => false);
            const state = game.start();
            for (let m = 0; m < DEMO_MOVES_PER_RUN; m++) {
                const plan = game.plan(state);
                if (!Array.isArray(plan)) {
                    nulls++;
                    break;
                }
                const { moved, detail } = game.play(state, plan[0]);
                if (!moved) continue;
                const cells = detail.decoys.map((p) => `${p.r},${p.c}`);
                if (detail.decoys.length > DEMO_DECOYS || new Set(cells).size !== cells.length || cells.includes(`${detail.a.r},${detail.a.c}`)) {
                    decoyProblems.push(`seed ${seed} move ${m}: ${cells.join(' ')}`);
                }
                accepted++;
                if (detail.steps.length >= 2) chains++;
                if (detail.steps.some((s) => s.spawned.length > 0)) specials++;
                longest = Math.max(longest, detail.steps.length);
            }
        }
        // Measured with these seeds: 0 / 320 / 100 / 81 / 5 (docs/spec/title-demo.md).
        expect(decoyProblems).toEqual([]);
        expect(nulls).toBe(0);
        expect(accepted).toBe(40 * DEMO_MOVES_PER_RUN);
        expect(chains).toBeGreaterThanOrEqual(80);
        expect(specials).toBeGreaterThanOrEqual(60);
        expect(longest).toBeGreaterThanOrEqual(2);
    });
});

describe('the run on the shared clock (TitleDemoRunner)', () => {
    type Seen = { kind: string; at: number };
    type Runner = TitleDemoRunner<DemoState, Move, DemoDetail>;

    /** Feeds the runner 1 ms at a time until `until`, recording every event with the clock it came at. */
    function run(busyAt: (clock: number) => boolean, until: number, onEvent?: (e: Seen, runner: Runner) => void) {
        const runner: Runner = new TitleDemoRunner(createDemoGame(seeded(1), () => busyAt(runner.clock)), DEMO_OPTIONS);
        const seen: Seen[] = [];
        while (runner.clock < until) {
            const event = runner.update(1);
            if (!event) continue;
            const e = { kind: event.kind, at: runner.clock };
            seen.push(e);
            onEvent?.(e, runner);
        }
        return seen;
    }
    const at = (seen: Seen[], kind: string) => seen.filter((e) => e.kind === kind).map((e) => e.at);
    /** A playback of `ms` after every move: busy from the move until then (hesitation + replay + hold). */
    const playbackOf = (ms: number) => {
        let busyUntil = 0;
        return {
            busy: (clock: number) => clock < busyUntil,
            onEvent: (e: Seen) => {
                if (e.kind === 'action') busyUntil = e.at + ms;
            },
        };
    };

    it('uses the agreed options: a run of 8 moves (the 9th round never comes), a wait and a fade from the table', () => {
        expect(DEMO_OPTIONS.rounds).toBe(DEMO_MOVES_PER_RUN + 1);
        expect(DEMO_OPTIONS.timing.waitMs).toBe(DEMO_WAIT_MS);
        expect(DEMO_OPTIONS.timing.fadeMs).toBe(DEMO_FADE_MS);
        expect([DEMO_WAIT_MS, DEMO_THINK_MS, DEMO_HOLD_MS]).toEqual([1000, 450, 600]);
    });

    it('does not move at 999 ms', () => {
        expect(run(() => false, 999)).toEqual([]);
    });

    it('with an instant replay: a move every 1000 ms, no 9th move; the run ends at 9000, rebuilds, and starts again 1600 ms after that', () => {
        const seen = run(() => false, 10700);
        expect(at(seen, 'action')).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 10600]);
        expect(at(seen, 'fade-out')).toEqual([9000]);
        expect(at(seen, 'fade-in')).toEqual([9300]);
    });

    it('waits for the whole playback (hesitation 1350 + replay 530 + hold 600 = 2480): moves at 1000, 3480, 5960', () => {
        const p = playbackOf(1350 + 530 + DEMO_HOLD_MS);
        const seen = run(p.busy, 6000, p.onEvent);
        expect(at(seen, 'action')).toEqual([1000, 3480, 5960]);
    });

    it('does not cut the last move: the run ends 2480 ms after the 8th move, then 300 ms to the fade-in', () => {
        const p = playbackOf(2480);
        const seen = run(p.busy, 21200, p.onEvent);
        expect(at(seen, 'action')).toEqual([1000, 3480, 5960, 8440, 10920, 13400, 15880, 18360]);
        expect(at(seen, 'fade-out')).toEqual([20840]);
        expect(at(seen, 'fade-in')).toEqual([21140]);
    });

    it('starts a fresh round (all moves, no score) at the fade-in', () => {
        let fresh: { moves: number; score: number } | null = null;
        run(
            () => false,
            9300,
            (e, runner) => {
                if (e.kind === 'fade-in') fresh = { moves: runner.state.round.moves, score: runner.state.round.score };
            },
        );
        expect(fresh).toEqual({ moves: MOVES, score: 0 });
    });

    it('does not stall on a board with no move: it fades out at 1000 ms, fades in 300 ms later, and starts a new run', () => {
        const base = createDemoGame(seeded(1), () => false);
        const stuck = {
            ...base,
            // Only the first run is stuck; the rebuilt run is a normal one.
            start: (() => {
                let first = true;
                return () => {
                    const s = base.start();
                    if (first) setBoard(s.round.board, uniqueBoard(ROWS, COLS));
                    first = false;
                    return s;
                };
            })(),
        };
        const runner: Runner = new TitleDemoRunner(stuck, DEMO_OPTIONS);
        const seen: Seen[] = [];
        while (runner.clock < 2700) {
            const event = runner.update(1);
            if (event) seen.push({ kind: event.kind, at: runner.clock });
        }
        expect(seen).toEqual([
            { kind: 'fade-out', at: 1000 },
            { kind: 'fade-in', at: 1300 },
            { kind: 'action', at: 2600 },
        ]);
    });

    it('plays at most one move in a long frame', () => {
        const runner: Runner = new TitleDemoRunner(createDemoGame(seeded(1), () => false), DEMO_OPTIONS);
        expect(runner.update(10000)?.kind).toBe('action');
        expect(runner.update(0)?.kind).not.toBe('action');
    });

    it('stops the clock once a start is accepted', () => {
        const runner: Runner = new TitleDemoRunner(createDemoGame(seeded(1), () => false), DEMO_OPTIONS);
        expect(runner.requestStart()).toBe(true);
        expect(runner.requestStart()).toBe(false);
        expect(runner.update(1000)).toBeNull();
        expect(runner.clock).toBe(0);
    });
});
