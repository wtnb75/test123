import { describe, expect, it } from 'vitest';
import type { Cell } from './board';
import {
    boardDangers,
    dangerOverlay,
    destinationWarnings,
    DANGER_HINT_KEY,
    isDangerHintKey,
    parseDangerHint,
} from './danger';
import { boardFrom, rowsWith, stateFrom } from './fixtures';
import { IDLE, type Interaction } from './interaction';
import { dropsOf, type Move } from './moves';
import { type GameState, newGame } from './rules';

const move = (fx: number, fy: number, tx: number, ty: number, promote = false): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote,
});
const drop = (tx: number, ty: number): Move => ({ from: null, to: { x: tx, y: ty }, promote: false });
const stateWith = (cells: Record<string, string>, over: Partial<GameState> = {}) =>
    stateFrom(boardFrom(rowsWith(cells)), over);
const cellText = (list: { cell: Cell; king: boolean }[]): string[] =>
    list.map((d) => `${d.cell.x},${d.cell.y}${d.king ? ':K' : ''}`);
const done: GameState['outcome'] = { winner: 0, reason: 'taken', kingCell: null };

describe('boardDangers', () => {
    it('finds nothing on the initial position', () => {
        expect(boardDangers(newGame())).toEqual([]);
    });

    it('marks a piece the CPU can take next', () => {
        const s = stateWith({ '4,4': 'R', '4,3': 'p', '0,8': 'K', '8,0': 'k' });
        expect(cellText(boardDangers(s))).toEqual(['4,4']);
    });

    it('marks a piece the CPU can flip next', () => {
        const s = stateWith({ '4,3': 'g', '4,5': 'R', '4,6': 'p', '0,8': 'K', '8,0': 'k' });
        expect(cellText(boardDangers(s))).toEqual(['4,5']);
    });

    it('marks a stone taken by a move and a stone flipped by a CPU stone drop', () => {
        const taken = stateWith({ '4,4': 'O', '4,3': 'p', '0,8': 'K', '8,0': 'k' });
        expect(cellText(boardDangers(taken))).toEqual(['4,4']);
        const dropped = stateWith({ '4,4': 'O', '4,5': 'p', '0,8': 'K', '8,0': 'k' });
        expect(cellText(boardDangers(dropped))).toEqual(['4,4']);
    });

    it('has no stone-drop danger when the CPU has no stones', () => {
        const noStone = stateWith({ '4,4': 'O', '4,5': 'p', '0,8': 'K', '8,0': 'k' }, { stock: [10, 0] });
        expect(boardDangers(noStone)).toEqual([]);
    });

    it('marks a king taken or flipped and keeps it distinct', () => {
        const taken = stateWith({ '4,2': 'r', '4,8': 'K', '8,0': 'k' });
        expect(boardDangers(taken)).toEqual([{ cell: { x: 4, y: 8 }, king: true }]);
        const flipped = stateWith({ '4,3': 'g', '4,5': 'K', '4,6': 'p', '8,0': 'k' });
        expect(boardDangers(flipped)).toEqual([{ cell: { x: 4, y: 5 }, king: true }]);
    });

    it('marks a piece once even when it can be both taken and flipped, with no extra marks', () => {
        const s = stateWith({ '4,4': 'R', '4,3': 'p', '5,3': 'g', '3,4': 'p', '0,8': 'K', '8,0': 'k' });
        expect(cellText(boardDangers(s))).toEqual(['4,4']);
    });

    it('lists the dangerous cells in board order (top to bottom, left to right)', () => {
        const s = stateWith({
            '3,3': 'p',
            '5,3': 'p',
            '4,0': 'r',
            '3,4': 'R',
            '5,4': 'R',
            '4,6': 'R',
            '0,8': 'K',
            '8,8': 'k',
        });
        expect(cellText(boardDangers(s))).toEqual(['3,4', '5,4', '4,6']);
    });

    it('returns nothing after the game is decided and never changes the state', () => {
        const s = stateWith({ '4,4': 'R', '4,3': 'p', '0,8': 'K', '8,0': 'k' });
        const before = JSON.stringify(s);
        expect(cellText(boardDangers(s))).toEqual(['4,4']);
        expect(JSON.stringify(s)).toBe(before);
        expect(boardDangers({ ...s, outcome: done })).toEqual([]);
    });
});

describe('destinationWarnings', () => {
    it('gives no warning for a safe move and none for a move that ends the game', () => {
        const safe = stateWith({ '0,6': 'P', '0,0': 'k', '8,8': 'K' });
        expect(destinationWarnings(safe, [move(0, 6, 0, 5)])).toEqual([]);
        const winning = stateWith({ '4,5': 'R', '4,0': 'k', '0,8': 'K' });
        expect(destinationWarnings(winning, [move(4, 5, 4, 0)])).toEqual([]);
    });

    it('warns that the moved piece can be taken', () => {
        const s = stateWith({ '4,7': 'R', '4,4': 'p', '0,8': 'K', '8,0': 'k' });
        expect(destinationWarnings(s, [move(4, 7, 4, 5)])).toEqual([{ to: { x: 4, y: 5 }, king: false, piece: true }]);
    });

    it('warns that the moved piece can be flipped', () => {
        const s = stateWith({ '3,5': 'G', '4,3': 'p', '4,6': 'p', '0,8': 'K', '8,0': 'k' });
        expect(destinationWarnings(s, [move(3, 5, 4, 5)])).toEqual([{ to: { x: 4, y: 5 }, king: false, piece: true }]);
    });

    it('warns that the king can be taken, separately from the moved piece', () => {
        const s = stateWith({ '4,6': 'G', '4,0': 'r', '4,8': 'K', '8,0': 'k' });
        expect(destinationWarnings(s, [move(4, 6, 3, 5)])).toEqual([{ to: { x: 3, y: 5 }, king: true, piece: false }]);
    });

    it('warns that the king can be flipped when the CPU has a stone, and not without one', () => {
        const s = stateWith({ '4,4': 'K', '4,5': 'p', '0,6': 'P', '8,0': 'k' }, { stock: [10, 1] });
        expect(destinationWarnings(s, [move(0, 6, 0, 5)])).toEqual([{ to: { x: 0, y: 5 }, king: true, piece: false }]);
        const noStone = stateWith({ '4,4': 'K', '4,5': 'p', '0,6': 'P', '8,0': 'k' }, { stock: [10, 0] });
        expect(destinationWarnings(noStone, [move(0, 6, 0, 5)])).toEqual([]);
    });

    it('sets both flags when the moved king itself can be taken', () => {
        const s = stateWith({ '4,8': 'K', '4,0': 'r', '8,0': 'k' });
        expect(destinationWarnings(s, [move(4, 8, 4, 7)])).toEqual([{ to: { x: 4, y: 7 }, king: true, piece: true }]);
    });

    it('warns about a stone that can be flipped and gives nothing for a safe drop', () => {
        // (2,2) flips the pawn at (1,1) using the pawn at (0,0) and is then taken by the pawn at (2,1);
        // (6,6) flips the pawn at (7,6) using the rook at (8,6) and is safe afterwards.
        const s = stateWith({ '0,0': 'P', '1,1': 'p', '2,1': 'p', '7,6': 'p', '8,6': 'R', '0,8': 'K', '8,0': 'k' });
        expect(dropsOf(s.board, 0)).toEqual([drop(2, 2), drop(6, 6)]);
        expect(destinationWarnings(s, [drop(2, 2)])).toEqual([{ to: { x: 2, y: 2 }, king: false, piece: true }]);
        expect(destinationWarnings(s, [drop(6, 6)])).toEqual([]);
    });

    it('groups promote and non-promote moves to the same cell into one warning', () => {
        const s = stateWith({ '4,3': 'P', '4,1': 'p', '0,8': 'K', '8,0': 'k' });
        const moves = [move(4, 3, 4, 2, false), move(4, 3, 4, 2, true)];
        expect(destinationWarnings(s, moves)).toEqual([{ to: { x: 4, y: 2 }, king: false, piece: true }]);
    });

    it('lists the warnings in destination order (top to bottom, left to right)', () => {
        const s = stateWith({ '4,7': 'R', '2,7': 'R', '4,4': 'p', '2,4': 'p', '0,8': 'K', '8,8': 'k' });
        const moves = [move(4, 7, 4, 5), move(2, 7, 2, 5)];
        expect(destinationWarnings(s, moves)).toEqual([
            { to: { x: 2, y: 5 }, king: false, piece: true },
            { to: { x: 4, y: 5 }, king: false, piece: true },
        ]);
    });

    it('returns nothing without moves or after the game, and never changes the state', () => {
        const s = stateWith({ '4,7': 'R', '4,4': 'p', '0,8': 'K', '8,0': 'k' });
        const before = JSON.stringify(s);
        expect(destinationWarnings(s, [])).toEqual([]);
        expect(destinationWarnings(s, [move(4, 7, 4, 5)])).toHaveLength(1);
        expect(JSON.stringify(s)).toBe(before);
        expect(destinationWarnings({ ...s, outcome: done }, [move(4, 7, 4, 5)])).toEqual([]);
    });
});

describe('dangerOverlay', () => {
    const none = { cells: [], destinations: [] };

    it('shows nothing while OFF, on the CPU turn or after the game', () => {
        const s = stateWith({ '4,4': 'R', '4,3': 'p', '0,8': 'K', '8,0': 'k' });
        expect(dangerOverlay(s, IDLE, false)).toEqual(none);
        expect(dangerOverlay({ ...s, turn: 1 }, IDLE, true)).toEqual(none);
        expect(dangerOverlay({ ...s, outcome: done }, IDLE, true)).toEqual(none);
    });

    it('shows the current board dangers while idle', () => {
        const s = stateWith({ '4,4': 'R', '4,3': 'p', '0,8': 'K', '8,0': 'k' });
        expect(dangerOverlay(s, IDLE, true)).toEqual({
            cells: [{ cell: { x: 4, y: 4 }, king: false }],
            destinations: [],
        });
    });

    it('adds the destination warnings for a selected piece', () => {
        const s = stateWith({ '4,7': 'R', '4,4': 'p', '0,8': 'K', '8,0': 'k' });
        const ix: Interaction = { phase: 'selected', from: { x: 4, y: 7 }, targets: [move(4, 7, 4, 5)], pending: [] };
        expect(dangerOverlay(s, ix, true)).toEqual({
            cells: [],
            destinations: [{ to: { x: 4, y: 5 }, king: false, piece: true }],
        });
    });

    it('adds the destination warnings for stone mode and for a pending promote', () => {
        const dropState = stateWith({ '0,0': 'P', '1,1': 'p', '2,1': 'p', '0,8': 'K', '8,0': 'k' });
        const stone: Interaction = { phase: 'stone', from: null, targets: dropsOf(dropState.board, 0), pending: [] };
        expect(dangerOverlay(dropState, stone, true)).toEqual({
            cells: [],
            destinations: [{ to: { x: 2, y: 2 }, king: false, piece: true }],
        });
        const promoteState = stateWith({ '4,3': 'P', '4,1': 'p', '0,8': 'K', '8,0': 'k' });
        const promote: Interaction = {
            phase: 'promote',
            from: { x: 4, y: 3 },
            targets: [],
            pending: [move(4, 3, 4, 2, false), move(4, 3, 4, 2, true)],
        };
        expect(dangerOverlay(promoteState, promote, true)).toEqual({
            cells: [],
            destinations: [{ to: { x: 4, y: 2 }, king: false, piece: true }],
        });
    });
});

describe('danger hint setting', () => {
    it('is off unless the stored value is true', () => {
        expect(DANGER_HINT_KEY).toBe('dangerHint');
        expect(parseDangerHint(undefined)).toBe(false);
        expect(parseDangerHint(false)).toBe(false);
        expect(parseDangerHint('true')).toBe(false);
        expect(parseDangerHint(true)).toBe(true);
    });

    it('toggles on H in either case and on no other key', () => {
        expect(isDangerHintKey('h')).toBe(true);
        expect(isDangerHintKey('H')).toBe(true);
        expect(isDangerHintKey('s')).toBe(false);
        expect(isDangerHintKey('Escape')).toBe(false);
    });
});
