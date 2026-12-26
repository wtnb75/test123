import { describe, expect, it } from 'vitest';
import { MOVES } from '../params';
import { diagonalPartners, knightPartners, swapPartners } from './board';
import { Round } from './round';
import { STAGES, afterTurn, type StageDef } from './stages';
import { controlled, pos, setBoard, stamp, uniqueBoard } from './testing';

describe('STAGES (docs/spec/stages.md "面のデータ")', () => {
    it('has twelve stages with a growing goal (stages 1-4 unchanged)', () => {
        expect(STAGES).toHaveLength(12);
        expect(STAGES.slice(0, 4).map((s) => s.goal)).toEqual([1500, 3300, 5000, 7500]);
        expect(STAGES.slice(0, 4).map((s) => s.moves)).toEqual([MOVES, 25, 20, 20]);
        for (let i = 1; i < STAGES.length; i++) expect(STAGES[i].goal).toBeGreaterThan(STAGES[i - 1].goal);
    });

    it('replaces swapPartners on stages 4-6 (diagonal) and 7-9 (knight), and slides on stages 10-12', () => {
        expect(STAGES.map((s) => s.swapPartners)).toEqual([
            undefined,
            undefined,
            undefined,
            diagonalPartners,
            diagonalPartners,
            diagonalPartners,
            knightPartners,
            knightPartners,
            knightPartners,
            undefined,
            undefined,
            undefined,
        ]);
        expect(STAGES.map((s) => s.slide)).toEqual([
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            true,
            true,
            true,
        ]);
    });
});

describe('afterTurn (docs/spec/stages.md "面の進み方")', () => {
    it('clears the stage when the score reaches the goal, and keeps going when it does not', () => {
        expect(afterTurn(STAGES, 0, 1500, 5)).toBe('stageClear');
        expect(afterTurn(STAGES, 0, 1499, 5)).toBe('continue');
    });

    it('goes on from stage 6 to stage 7, from stage 9 to stage 10, and clearing stage 12 is the all clear', () => {
        expect(afterTurn(STAGES, 2, 5000, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 3, 7500, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 5, STAGES[5].goal, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 6, STAGES[6].goal, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 7, STAGES[7].goal, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 8, STAGES[8].goal, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 9, STAGES[9].goal, 3)).toBe('stageClear');
        expect(afterTurn(STAGES, 11, STAGES[11].goal, 3)).toBe('allClear');
    });

    it('lets the clear win over running out of moves, and fails at 0 moves below the goal', () => {
        expect(afterTurn(STAGES, 1, 3300, 0)).toBe('stageClear');
        expect(afterTurn(STAGES, 1, 3299, 0)).toBe('fail');
    });
});

/** Row 7 holds 9 9 . and a 9 above the gap: swapping (6,2) with (7,2) makes a 3-run in row 7 (30 points). */
const bottomPair = () => stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 2]]);

function play(stages: readonly StageDef[], index = 0, score = 0) {
    const ctl = controlled(3);
    const round = new Round(ctl.rng, { stages, index, score });
    setBoard(round.board, bottomPair());
    return round;
}

describe('Round with stages', () => {
    it('starts stage 1 with the current rules and a carried score on later stages', () => {
        const round = new Round(controlled(3).rng);
        expect(round.moves).toBe(MOVES);
        expect(round.goal).toBe(1500);
        expect(round.stageNumber).toBe(1);
        const third = new Round(controlled(3).rng, { index: 2, score: 4000 });
        expect([third.moves, third.goal, third.score, third.stageNumber]).toEqual([20, 5000, 4000, 3]);
    });

    it('reports stageClear when a swap brings the score to the goal with moves left', () => {
        const round = play([{ goal: 30, moves: 5 }, { goal: 99, moves: 5 }]);
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out).toMatchObject({ accepted: true, next: 'stageClear' });
        expect(round.moves).toBe(4);
    });

    it('reports stageClear from stage 9 into stage 10, and allClear from stage 12 once the goal is reached', () => {
        const ctl = controlled(3);
        const round = new Round(ctl.rng, { index: 8, score: STAGES[8].goal - 30 });
        // A knight swap: (5,1) down 2 right 1 to (7,2) completes row 7 (30 points).
        setBoard(round.board, stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [5, 1]]));
        expect(round.swap(pos(5, 1), pos(7, 2))).toMatchObject({ accepted: true, next: 'stageClear' });

        const last = new Round(ctl.rng, { index: 11, score: STAGES[11].goal - 30 });
        // A slide right of row 2: (2,0) goes to (2,1) and completes the 9s in column 1 (30 points).
        setBoard(last.board, stamp(uniqueBoard(8, 8), 9, [[2, 0], [1, 1], [3, 1]]));
        expect(last.slide(pos(2, 0), 'right')).toMatchObject({ accepted: true, next: 'allClear' });
    });

    it('reports allClear on the last stage, even with the last move', () => {
        const round = play([{ goal: 30, moves: 1 }]);
        expect(round.swap(pos(6, 2), pos(7, 2))).toMatchObject({ accepted: true, next: 'allClear' });
    });

    it('reports ending (a failure) when the moves run out below the goal', () => {
        const round = play([{ goal: 100000, moves: 1 }]);
        expect(round.swap(pos(6, 2), pos(7, 2))).toMatchObject({ accepted: true, next: 'ending' });
    });

    it('swaps only with the partners of the stage when it replaces swapPartners', () => {
        const diagonal = (p: { r: number; c: number }) => [{ r: p.r + 1, c: p.c + 1 }];
        const round = play([{ goal: 100000, moves: 5, swapPartners: diagonal }]);
        expect(round.swap(pos(6, 2), pos(7, 2))).toEqual({ accepted: false }); // a neighbour is no longer a partner
        expect(swapPartners(pos(6, 2), 8, 8).length).toBe(4); // the default rule is unchanged
    });

    it('accepts a swap with a partner the stage names, and keeps the stage rules out of the default Round', () => {
        const diagonal = (p: { r: number; c: number }) => [{ r: p.r + 1, c: p.c + 1 }];
        const ctl = controlled(3);
        const round = new Round(ctl.rng, { stages: [{ goal: 100000, moves: 5, swapPartners: diagonal }] });
        setBoard(round.board, stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 1]]));
        expect(round.swap(pos(6, 1), pos(7, 2))).toMatchObject({ accepted: true });
        expect(round.moves).toBe(4);
    });
});
