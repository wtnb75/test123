import { describe, expect, it } from 'vitest';
import { formatKifu } from './kifu';
import type { Move } from './moves';
import { applyMove, type GameState, newGame } from './rules';
import { applyUndo, NO_UNDO_USED, undoPlies } from './undo';

const mv = (fx: number, fy: number, tx: number, ty: number, promote = false): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote,
});

// Opening: player pawn 76, CPU pawn 34, player pawn 75, CPU pawn 35.
const FOUR: Move[] = [mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(2, 5, 2, 4), mv(6, 3, 6, 4)];

function play(moves: readonly Move[]): GameState {
    return moves.reduce((s, m) => applyMove(s, m).state, newGame());
}

describe('undoPlies', () => {
    it('takes back the CPU reply and the player move (two plies) on the player turn', () => {
        const state = play(FOUR);
        expect(state.turn).toBe(0);
        expect(undoPlies(state, FOUR, 'cpu', NO_UNDO_USED)).toBe(2);
        expect(undoPlies(state, FOUR.slice(0, 2), 'cpu', NO_UNDO_USED)).toBe(2);
    });

    it('is not available before the player has moved twice, on the CPU turn, or after the game ended', () => {
        expect(undoPlies(newGame(), [], 'cpu', NO_UNDO_USED)).toBe(0);
        const afterOne = play(FOUR.slice(0, 1));
        expect(afterOne.turn).toBe(1);
        expect(undoPlies(afterOne, FOUR.slice(0, 1), 'cpu', NO_UNDO_USED)).toBe(0);
        // A record whose length does not leave the player to move cannot be taken back as two plies.
        const odd = { ...play(FOUR.slice(0, 1)), turn: 0 as const };
        expect(undoPlies(odd, FOUR.slice(0, 1), 'cpu', NO_UNDO_USED)).toBe(0);
        const ended: GameState = { ...play(FOUR), outcome: { winner: 1, reason: 'resign', kingCell: null } };
        expect(undoPlies(ended, FOUR, 'cpu', NO_UNDO_USED)).toBe(0);
    });

    it('allows only one takeback per game for the player', () => {
        expect(undoPlies(play(FOUR), FOUR, 'cpu', [true, false])).toBe(0);
        // The CPU side's flag does not stop the player.
        expect(undoPlies(play(FOUR), FOUR, 'cpu', [false, true])).toBe(2);
    });

    it('in hotseat takes back the last single move, counted against the side that played it', () => {
        const afterOne = play(FOUR.slice(0, 1));
        expect(undoPlies(afterOne, FOUR.slice(0, 1), 'hotseat', NO_UNDO_USED)).toBe(1);
        expect(undoPlies(afterOne, FOUR.slice(0, 1), 'hotseat', [true, false])).toBe(0);
        expect(undoPlies(afterOne, FOUR.slice(0, 1), 'hotseat', [false, true])).toBe(1);

        const afterTwo = play(FOUR.slice(0, 2));
        expect(undoPlies(afterTwo, FOUR.slice(0, 2), 'hotseat', NO_UNDO_USED)).toBe(1);
        expect(undoPlies(afterTwo, FOUR.slice(0, 2), 'hotseat', [false, true])).toBe(0);
        expect(undoPlies(afterTwo, FOUR.slice(0, 2), 'hotseat', [true, false])).toBe(1);

        expect(undoPlies(newGame(), [], 'hotseat', NO_UNDO_USED)).toBe(0);
        // If the side to move were the side that just moved, there is nothing to take back.
        const same = { ...afterOne, turn: 0 as const };
        expect(undoPlies(same, FOUR.slice(0, 1), 'hotseat', NO_UNDO_USED)).toBe(0);
        const ended: GameState = { ...afterTwo, outcome: { winner: 0, reason: 'resign', kingCell: null } };
        expect(undoPlies(ended, FOUR.slice(0, 2), 'hotseat', NO_UNDO_USED)).toBe(0);
    });
});

describe('applyUndo', () => {
    it('restores the board, stock, turn and move count from before the last two plies, and removes them from the record', () => {
        const state = play(FOUR);
        const r = applyUndo(state, FOUR, 'cpu', NO_UNDO_USED);
        expect(r.state).toEqual(play(FOUR.slice(0, 2)));
        expect(r.state.turn).toBe(0);
        expect(r.state.plies).toBe(2);
        expect(r.state.stock).toEqual(state.stock);
        expect(r.record).toEqual(FOUR.slice(0, 2));
        // The caller's record is not changed.
        expect(FOUR).toHaveLength(4);
        expect(r.used).toEqual([true, false]);
    });

    it('restores the pieces, the stones and the turn from before a capture', () => {
        // 3: the player bishop takes the CPU bishop; 4: the CPU silver takes the player bishop on (7,1).
        const moves: Move[] = [mv(2, 6, 2, 5), mv(6, 2, 6, 3), mv(1, 7, 7, 1, true), mv(6, 0, 7, 1)];
        const after = play(moves);
        expect(after.stock).toEqual([11, 11]);
        expect(after.turn).toBe(0);
        const r = applyUndo(after, moves, 'cpu', NO_UNDO_USED);
        expect(r.state).toEqual(play(moves.slice(0, 2)));
        expect(r.state.stock).toEqual([10, 10]);
        expect(r.state.board[7][1]).toMatchObject({ kind: 'B', promoted: false, owner: 0 });
        expect(r.record).toEqual(moves.slice(0, 2));
    });

    it('leaves no trace of the taken-back moves in the kifu written from the record', () => {
        const r = applyUndo(play(FOUR), FOUR, 'cpu', NO_UNDO_USED);
        expect(formatKifu(r.record)).toBe(formatKifu(FOUR.slice(0, 2)));
        expect(formatKifu(r.record)).not.toContain('７五歩');
    });

    it('does nothing when the takeback is not allowed', () => {
        const state = newGame();
        const r = applyUndo(state, [], 'cpu', NO_UNDO_USED);
        expect(r.state).toBe(state);
        expect(r.record).toEqual([]);
        expect(r.used).toEqual([false, false]);
    });

    it('in hotseat removes one ply and charges the side that played it', () => {
        const state = play(FOUR.slice(0, 2));
        const r = applyUndo(state, FOUR.slice(0, 2), 'hotseat', NO_UNDO_USED);
        expect(r.state).toEqual(play(FOUR.slice(0, 1)));
        expect(r.state.turn).toBe(1);
        expect(r.record).toEqual(FOUR.slice(0, 1));
        expect(r.used).toEqual([false, true]);
        // Each side has its own one takeback: the other side's move can still be taken back.
        const again = applyUndo(r.state, r.record, 'hotseat', r.used);
        expect(again.state).toEqual(newGame());
        expect(again.record).toEqual([]);
        expect(again.used).toEqual([true, true]);
        const third = applyUndo(again.state, again.record, 'hotseat', again.used);
        expect(third.state).toBe(again.state);
        expect(third.record).toEqual([]);
    });
});
