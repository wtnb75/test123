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
    it('picks the move that flips the player king over every other move', () => {
        // No stones left, so the only king-flipping move is the gold stepping back to (4,5).
        const s = stateWith({ '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '8,2': 'p' }, { turn: 1, stock: [10, 0] });
        const m = chooseMove(s, mid)!;
        expect(m.from).toEqual({ x: 4, y: 6 });
        expect(m.to).toEqual({ x: 4, y: 5 });
    });

    it('takes the king flip even when another move flips more pieces', () => {
        // The gold stepping back flips only the king (10 + 1000). A stone at (3,1) would flip two pieces (20).
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '0,1': 'o', '1,1': 'P', '2,1': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v)!;
            expect(applyMove(s, m).state.outcome?.reason).toBe('king');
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
