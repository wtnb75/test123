import { describe, expect, it } from 'vitest';
import { BLUNDER_THRESHOLD } from '../params';
import {
    advanceBlunderAnalysis,
    analysisDone,
    createBlunderAnalysis,
    visibleBlunder,
} from './blunder';
import { strongValue } from './cpu';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { formatKifu } from './kifu';
import { recommendMove } from './moveHint';
import { allMoves, type Move } from './moves';
import { createReview, playInReview, returnToMain, stepBack } from './review';
import { applyMove, type GameState, newGame } from './rules';

const mv = (fx: number, fy: number, tx: number, ty: number, promote = false): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote,
});

const stateWith = (cells: Record<string, string>, over: Partial<GameState> = {}) =>
    stateFrom(boardFrom(rowsWith(cells)), over);

/** A random game of exactly `plies` legal moves (both sides), so the record has player and CPU moves. */
function randomRecord(seed: number, plies: number): Move[] {
    for (let s = seed; ; s++) {
        const rand = seeded(s);
        const moves: Move[] = [];
        let state = newGame();
        while (moves.length < plies && !state.outcome) {
            const legal = allMoves(state.board, state.turn, state.stock[state.turn]);
            const move = legal[Math.floor(rand() * legal.length)];
            moves.push(move);
            state = applyMove(state, move).state;
        }
        if (moves.length === plies) return moves;
    }
}

const reviewAt = (record: readonly Move[], cursor: number, initial?: GameState) => {
    let r = createReview(record, initial);
    while (r.cursor > cursor) r = stepBack(r);
    return r;
};

describe('the blunder threshold', () => {
    // The player's rook at (4,8) takes the CPU pawn at (4,4); the CPU gold at (4,3) takes the rook back:
    // 5 - 25 = -20, while any safe move is worth 0. The difference is exactly 20.
    const twenty = () => ({
        state: stateWith({ '4,8': 'R', '4,4': 'p', '4,3': 'g', '0,8': 'K', '8,0': 'k' }, { stock: [0, 0] }),
        move: mv(4, 8, 4, 4),
    });

    // The player's knight at (2,3) must promote at (1,1): score 3, then the CPU king takes the lance at (1,4)
    // for 10, so 3 - 10 = -7. The lance at (1,4) taking the gold at (1,3) is worth 15 - 3 = 12. The difference is 19.
    const nineteen = (): { state: GameState; move: Move } => {
        const state = stateFrom(
            boardFrom([
                '.........',
                '.........',
                '.........',
                '.gN......',
                '.L.......',
                '..k......',
                '.........',
                '..p.....K',
                '.........',
            ]),
            { turn: 0, stock: [0, 0], plies: 4 },
        );
        return { state, move: mv(2, 3, 1, 1, true) };
    };

    it('marks a move whose difference from the best is 20 as a blunder', () => {
        const { state, move } = twenty();
        const best = recommendMove(state)!;
        expect(strongValue(state, best) - strongValue(state, move)).toBe(BLUNDER_THRESHOLD);
        const analysis = advanceBlunderAnalysis(createBlunderAnalysis([move], state));
        expect(analysis.judgments).toHaveLength(1);
        const [j] = analysis.judgments;
        expect(j).toMatchObject({ index: 0, move, blunder: true, difference: 20, recommended: best });
    });

    it('does not mark a move whose difference from the best is 19', () => {
        const { state, move } = nineteen();
        const best = recommendMove(state)!;
        expect(strongValue(state, best) - strongValue(state, move)).toBe(19);
        const analysis = advanceBlunderAnalysis(createBlunderAnalysis([move], state));
        const [j] = analysis.judgments;
        expect(j).toMatchObject({ index: 0, move, blunder: false, difference: 19, recommended: best });
        expect(visibleBlunder(analysis, reviewAt([move], 0, state))).toBeNull();
    });

    it('does not mark the best move or a CPU move', () => {
        const { state } = twenty();
        const best = recommendMove(state)!;
        const bestAnalysis = advanceBlunderAnalysis(createBlunderAnalysis([best], state));
        expect(bestAnalysis.judgments[0]).toMatchObject({ index: 0, blunder: false, difference: 0 });
        expect(visibleBlunder(bestAnalysis, reviewAt([best], 0, state))).toBeNull();

        // A record that starts with a CPU move: no judgment, no visible mark.
        const cpuStart = stateWith({ '4,4': 'g', '4,7': 'P', '0,8': 'K', '8,0': 'k' }, { turn: 1, stock: [0, 0] });
        const cpuMove = allMoves(cpuStart.board, 1, cpuStart.stock[1])[0];
        const cpuAnalysis = createBlunderAnalysis([cpuMove], cpuStart);
        expect(analysisDone(cpuAnalysis)).toBe(true);
        expect(cpuAnalysis.judgments).toEqual([]);
        expect(advanceBlunderAnalysis(cpuAnalysis)).toEqual(cpuAnalysis);
        expect(visibleBlunder(cpuAnalysis, createReview([cpuMove], cpuStart))).toBeNull();
    });

    it('has nothing to analyze for an empty record or a position that is already decided', () => {
        expect(analysisDone(createBlunderAnalysis([]))).toBe(true);
        expect(advanceBlunderAnalysis(createBlunderAnalysis([])).judgments).toEqual([]);
        expect(visibleBlunder(createBlunderAnalysis([]), createReview([]))).toBeNull();
        const ended = stateWith(
            { '0,8': 'K', '8,0': 'k' },
            { outcome: { winner: 0, reason: 'taken', kingCell: null } },
        );
        const move = mv(0, 8, 0, 7);
        const analysis = createBlunderAnalysis([move], ended);
        expect(analysisDone(analysis)).toBe(true);
        expect(analysis.judgments).toEqual([]);
    });

    it('does not mark a move in a position with no legal move, nor a record move that is not legal there', () => {
        // Turn 0 with no legal move: a pawn on the back row that cannot advance and no stones in hand.
        const stuck = stateWith({ '0,0': 'P', '8,0': 'k' }, { stock: [0, 0] });
        expect(stuck.outcome).toBeNull();
        expect(allMoves(stuck.board, 0, 0)).toEqual([]);
        const stuckMove = mv(0, 0, 0, 1);
        const stuckAnalysis = advanceBlunderAnalysis(createBlunderAnalysis([stuckMove], stuck));
        expect(stuckAnalysis.judgments).toEqual([
            { index: 0, move: stuckMove, blunder: false, recommended: null, difference: 0 },
        ]);
        expect(visibleBlunder(stuckAnalysis, reviewAt([stuckMove], 0, stuck))).toBeNull();

        // Legal moves exist, but the record move is not one of them: unmarked, with the best move as the recommendation.
        const state = stateWith({ '4,4': 'P', '0,8': 'K', '8,0': 'k' }, { stock: [0,0] });
        const illegal = mv(4, 4, 4, 2);
        const analysis = advanceBlunderAnalysis(createBlunderAnalysis([illegal], state));
        expect(analysis.judgments).toEqual([
            { index: 0, move: illegal, blunder: false, recommended: recommendMove(state), difference: 0 },
        ]);
        expect(visibleBlunder(analysis, reviewAt([illegal], 0, state))).toBeNull();
    });
});

describe('advancing the analysis', () => {
    it('judges exactly one of the player moves per call and finally all of them, never a CPU move', () => {
        const record = randomRecord(7, 6); // player moves at 0, 2, 4; CPU moves at 1, 3, 5
        let analysis = createBlunderAnalysis(record);
        expect(analysis.judgments).toEqual([]);
        expect(analysisDone(analysis)).toBe(false);
        const judged: number[] = [];
        while (!analysisDone(analysis)) {
            const before = analysis.judgments;
            analysis = advanceBlunderAnalysis(analysis);
            expect(analysis.judgments).toHaveLength(before.length + 1);
            expect(analysis.judgments.slice(0, before.length)).toEqual(before);
            const added = analysis.judgments[analysis.judgments.length - 1];
            expect(added.move).toEqual(record[added.index]);
            judged.push(added.index);
        }
        expect(judged).toEqual([0, 2, 4]);
        expect(analysisDone(analysis)).toBe(true);
        expect(advanceBlunderAnalysis(analysis)).toEqual(analysis);

        // Each judgment matches the same evaluation the hint uses.
        let state = newGame();
        for (let i = 0; i < record.length; i++) {
            const j = analysis.judgments.find((x) => x.index === i);
            if (state.turn === 0) {
                const best = recommendMove(state)!;
                const difference = strongValue(state, best) - strongValue(state, record[i]);
                expect(j).toEqual({
                    index: i,
                    move: record[i],
                    blunder: difference >= BLUNDER_THRESHOLD,
                    difference,
                    recommended: best,
                });
            } else {
                expect(j).toBeUndefined();
            }
            state = applyMove(state, record[i]).state;
        }
    });

    it('shows marks only for positions that have already been judged', () => {
        const record = randomRecord(11, 6);
        let analysis = createBlunderAnalysis(record);
        for (const expectedCount of [0, 1, 2, 3]) {
            if (expectedCount > 0) analysis = advanceBlunderAnalysis(analysis);
            for (let cursor = 0; cursor <= record.length; cursor++) {
                const j = analysis.judgments.find((x) => x.index === cursor);
                const mark = visibleBlunder(analysis, reviewAt(record, cursor));
                if (j?.blunder && j.recommended) {
                    expect(mark).toEqual({ actual: j.move, recommended: j.recommended });
                } else {
                    expect(mark).toBeNull();
                }
            }
        }
    });
});

describe('where the blunder mark shows', () => {
    const setup = () => {
        const state = stateWith({ '4,8': 'R', '4,4': 'p', '4,3': 'g', '0,8': 'K', '8,0': 'k' }, { stock: [0, 0] });
        const move = mv(4, 8, 4, 4);
        const record = [move];
        const analysis = advanceBlunderAnalysis(createBlunderAnalysis(record, state));
        const recommended = analysis.judgments[0].recommended!;
        return { state, move, record, analysis, recommended };
    };

    it('shows the actual move and the recommendation at the before-move position on the main line only', () => {
        const { state, move, record, analysis, recommended } = setup();
        expect(visibleBlunder(analysis, reviewAt(record, 0, state))).toEqual({ actual: move, recommended });
        // At the position after the move (the final position), not a before-move blunder position.
        expect(visibleBlunder(analysis, createReview(record, state))).toBeNull();
        // At a position with no record move (the end of a longer record), nothing shows.
        expect(visibleBlunder(analysis, reviewAt([...record, mv(4, 4, 4, 5)], 2, state))).toBeNull();
    });

    it('hides the mark while branching and restores it after returning to the main line, changing neither the judgments nor the kifu', () => {
        const { state, move, record, analysis, recommended } = setup();
        const atStart = reviewAt(record, 0, state);
        const branchMove = allMoves(state.board, 0, 0)[0];
        const branched = playInReview(atStart, branchMove);
        expect(visibleBlunder(analysis, branched)).toBeNull();
        expect(visibleBlunder(analysis, returnToMain(branched))).toEqual({ actual: move, recommended });

        const snapshot = analysis.judgments.map((j) => ({ ...j }));
        const kifu = formatKifu(record);
        playInReview(atStart, branchMove);
        expect(analysis.judgments).toEqual(snapshot);
        expect(formatKifu(record)).toBe(kifu);
        expect(record).toEqual([move]);
    });
});
