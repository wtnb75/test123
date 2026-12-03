import { describe, expect, it } from 'vitest';
import { CPU_FLIP_SCORE, CPU_KING_FLIP_SCORE, CPU_PROMOTE_SCORE } from '../params';
import { chooseMove, scoreMove } from './cpu';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { allMoves, type Move } from './moves';
import { applyMove, newGame } from './rules';

const stateWith = (c: Record<string, string>, over = {}) => stateFrom(boardFrom(rowsWith(c)), over);
const drop = (x: number, y: number): Move => ({ from: null, to: { x, y }, promote: false });
const mid = () => 0.5; // jitter factor exactly 1, constant tie-break

describe('scoreMove', () => {
    it('scores CPU_FLIP_SCORE per flipped piece', () => {
        // The CPU stone anchors (0,4); a stone at (3,4) flips the two player pieces between.
        const s = stateWith({ '0,4': 'o', '1,4': 'P', '2,4': 'P', '8,0': 'k' }, { turn: 1 });
        expect(scoreMove(s, drop(3, 4))).toBe(2 * CPU_FLIP_SCORE);
    });

    it('adds CPU_PROMOTE_SCORE for a promoting move', () => {
        const s = stateWith({ '4,5': 's', '8,0': 'K' }, { turn: 1 });
        const promote: Move = { from: { x: 4, y: 5 }, to: { x: 4, y: 6 }, promote: true };
        expect(scoreMove(s, promote)).toBe(CPU_PROMOTE_SCORE);
        expect(scoreMove(s, { ...promote, promote: false })).toBe(0);
    });

    it('adds CPU_KING_FLIP_SCORE for flipping the player king', () => {
        const s = stateWith({ '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k' }, { turn: 1 });
        const m: Move = { from: { x: 4, y: 6 }, to: { x: 4, y: 5 }, promote: false };
        expect(scoreMove(s, m)).toBe(CPU_FLIP_SCORE + CPU_KING_FLIP_SCORE);
    });

    it('scores 0 for a quiet move', () => {
        const s = newGame();
        expect(scoreMove({ ...s, turn: 1 }, { from: { x: 4, y: 2 }, to: { x: 4, y: 3 }, promote: false })).toBe(0);
    });
});

describe('chooseMove', () => {
    it('picks a move that fells the player king over every other move', () => {
        // The king can be flipped (gold to (4,5)) or taken (pawn from (4,3)); either wins. Taking the rook at
        // (8,6) is worth more than one flip, so only the king score puts a winning move first.
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '8,5': 'g', '8,6': 'R' },
            { turn: 1, stock: [10, 0] },
        );
        const outcome = applyMove(s, chooseMove(s, mid)!).state.outcome;
        expect(outcome).toMatchObject({ winner: 1, kingCell: { x: 4, y: 4 } });
    });

    it('fells the king even when another move flips more pieces', () => {
        // Winning by the king scores at least 1000. A stone at (3,1) would flip two pieces (20).
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '0,1': 'o', '1,1': 'P', '2,1': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v)!;
            expect(applyMove(s, m).state.outcome).toMatchObject({ winner: 1, kingCell: { x: 4, y: 4 } });
        }
    });

    it('prefers the move that flips more pieces', () => {
        // Two stone placements: (3,4) flips two pieces, (2,7) flips one.
        const s = stateWith(
            { '0,4': 'o', '1,4': 'P', '2,4': 'P', '0,7': 'o', '1,7': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        expect(chooseMove(s, mid)!.to).toEqual({ x: 3, y: 4 });
    });

    it('lets the tie-break random number decide between equally good moves', () => {
        // Two placements that each flip one piece: (2,5) comes first in scan order, (2,7) second.
        const s = stateWith(
            { '0,5': 'o', '1,5': 'P', '0,7': 'o', '1,7': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        const seq = (values: number[]) => {
            let i = 0;
            return () => values[i++];
        };
        // Per move: first the jitter number (0.5 = no change), then the tie-break number.
        expect(chooseMove(s, seq([0.5, 0.1, 0.5, 0.9]))!.to).toEqual({ x: 2, y: 7 });
        expect(chooseMove(s, seq([0.5, 0.9, 0.5, 0.1]))!.to).toEqual({ x: 2, y: 5 });
    });

    it('multiplies the score by the jitter factor (1 + (2r - 1) * 0.1), which can outweigh the tie-break', () => {
        // Two placements that each flip one piece (score 10): (2,5) is scanned first, (2,7) second.
        const s = stateWith({ '0,5': 'o', '1,5': 'P', '0,7': 'o', '1,7': 'P' }, { turn: 1, stock: [10, 1] });
        const seq = (values: number[]) => {
            let i = 0;
            return () => values[i++];
        };
        // First move: jitter 0.99 -> 10 * 1.098 = 10.98, tie-break 0. Second: jitter 0 -> 10 * 0.9 = 9, tie-break 0.99.
        // Without the jitter the second move (10 + 0.99) would win; with it the first does.
        expect(chooseMove(s, seq([0.99, 0, 0, 0.99]))!.to).toEqual({ x: 2, y: 5 });
        // Mirrored numbers: the second move gets the high jitter and wins.
        expect(chooseMove(s, seq([0, 0.99, 0.99, 0]))!.to).toEqual({ x: 2, y: 7 });
    });

    it('keeps a larger flip count ahead of the jitter of the other candidates', () => {
        // Jitter alone must not turn a 2-flip move below a 1-flip move (±10% against a factor of 2).
        const s = stateWith(
            { '0,4': 'o', '1,4': 'P', '2,4': 'P', '0,7': 'o', '1,7': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        for (const v of [0, 0.25, 0.75, 0.999]) expect(chooseMove(s, () => v)!.to).toEqual({ x: 3, y: 4 });
    });

    it('is deterministic for a fixed random source and varies with the seed', () => {
        const s = { ...newGame(), turn: 1 as const };
        expect(chooseMove(s, seeded(7))).toEqual(chooseMove(s, seeded(7)));
        const picks = new Set<string>();
        for (let seed = 1; seed <= 40; seed++) picks.add(JSON.stringify(chooseMove(s, seeded(seed))));
        expect(picks.size).toBeGreaterThan(1);
    });

    it('returns one of the legal moves when nothing flips', () => {
        const s = { ...newGame(), turn: 1 as const };
        const m = chooseMove(s, seeded(3))!;
        expect(allMoves(s.board, 1, 10)).toContainEqual(m);
    });

    it('returns null when the side to move has no legal move', () => {
        const s = stateWith({ '4,8': 'p', '4,0': 'K' }, { turn: 1, stock: [10, 0] });
        expect(chooseMove(s, mid)).toBeNull();
    });

    it('also considers stone placements when it has stones', () => {
        const s = stateWith({ '0,4': 'o', '1,4': 'P' }, { turn: 1, stock: [10, 1] });
        const m = chooseMove(s, mid)!;
        expect(m.from).toBeNull();
        expect(m.to).toEqual({ x: 2, y: 4 });
    });

    it('treats a promoting and a non-promoting move as two candidates and prefers the promoting one', () => {
        const s = stateWith({ '4,5': 's', '8,0': 'K', '0,0': 'k' }, { turn: 1 });
        // Moves of the silver into row 6 (the CPU's promotion zone) exist in both forms.
        const moves = allMoves(s.board, 1, 0).filter((m) => m.from?.x === 4 && m.from?.y === 5);
        expect(moves.some((m) => m.promote)).toBe(true);
        expect(moves.some((m) => !m.promote)).toBe(true);
        // Only the king moves of 'k' and the silver compete; the best-scored move is a promoting silver move.
        expect(chooseMove(s, mid)!.promote).toBe(true);
    });
});

describe('scoreMove: captures', () => {
    const take = (target: string, promoted = false) => {
        // The CPU gold at (4,4) takes the player piece at (4,5); nothing flips and row 5 is outside its zone.
        const s = stateWith({ '4,4': 'g', '4,5': target, '0,0': 'k' }, { turn: 1 });
        s.board[5][4]!.promoted = promoted;
        return scoreMove(s, { from: { x: 4, y: 4 }, to: { x: 4, y: 5 }, promote: false });
    };

    it('values the taken piece by its kind', () => {
        expect(['P', 'L', 'N', 'S', 'G', 'B', 'R', 'O'].map((k) => take(k))).toEqual([5, 10, 10, 15, 15, 25, 25, 5]);
    });

    it('adds the promoted bonus to a taken promoted piece', () => {
        expect(['P', 'L', 'N', 'S', 'B', 'R'].map((k) => take(k, true))).toEqual([10, 15, 15, 20, 30, 30]);
    });

    it('scores a taken king as the king score alone', () => {
        expect(take('K')).toBe(CPU_KING_FLIP_SCORE);
    });

    it('adds the promotion score to a promoting capture of the king', () => {
        const s = stateWith({ '4,5': 's', '4,6': 'K', '0,0': 'k' }, { turn: 1 });
        const m: Move = { from: { x: 4, y: 5 }, to: { x: 4, y: 6 }, promote: true };
        expect(scoreMove(s, m)).toBe(CPU_KING_FLIP_SCORE + CPU_PROMOTE_SCORE);
    });

    it('adds the flips to the value of the capture', () => {
        const s = stateWith({ '4,0': 'r', '4,4': 'P', '4,5': 'P', '4,6': 'g', '0,0': 'k' }, { turn: 1 });
        expect(scoreMove(s, { from: { x: 4, y: 0 }, to: { x: 4, y: 4 }, promote: false })).toBe(5 + CPU_FLIP_SCORE);
    });
});

describe('chooseMove: captures', () => {
    it('takes the rook rather than the pawn', () => {
        // The rook is on the side that is scanned later, so equal values would pick the pawn.
        const s = stateWith({ '4,4': 'g', '3,4': 'R', '4,5': 'P', '0,0': 'k' }, { turn: 1, stock: [10, 0] });
        for (const v of [0, 0.5, 0.99]) expect(chooseMove(s, () => v)!.to).toEqual({ x: 3, y: 4 });
    });

    it('takes the king over taking a rook', () => {
        const s = stateWith({ '4,4': 'g', '4,5': 'K', '0,3': 'r', '0,5': 'R', '8,0': 'k' }, { turn: 1, stock: [10, 0] });
        for (const v of [0, 0.5, 0.99]) expect(applyMove(s, chooseMove(s, () => v)!).state.outcome?.reason).toBe('taken');
    });
});
