import { describe, expect, it } from 'vitest';
import { resign, resignInput } from './resign';
import { newGame } from './rules';

describe('resign', () => {
    it('makes the side to move lose, without adding a move', () => {
        const player = { ...newGame(), turn: 0 as const, plies: 5 };
        const a = resign(player);
        expect(a.outcome).toEqual({ winner: 1, reason: 'resign', kingCell: null });
        expect(a.plies).toBe(5);
        expect(a.board).toBe(player.board);
        expect(a.turn).toBe(0);

        const cpu = { ...newGame(), turn: 1 as const, plies: 4 };
        expect(resign(cpu).outcome).toEqual({ winner: 0, reason: 'resign', kingCell: null });
    });

    it('leaves a game that has already ended as it is', () => {
        const ended = { ...newGame(), outcome: { winner: 0 as const, reason: 'king' as const, kingCell: { x: 4, y: 0 } } };
        expect(resign(ended)).toBe(ended);
    });
});

describe('resignInput', () => {
    it('arms on the first press and confirms on the second', () => {
        expect(resignInput(false, 'press')).toEqual({ armed: true, confirmed: false });
        expect(resignInput(true, 'press')).toEqual({ armed: false, confirmed: true });
    });

    it('cancels the arming on any other input', () => {
        expect(resignInput(true, 'other')).toEqual({ armed: false, confirmed: false });
        expect(resignInput(false, 'other')).toEqual({ armed: false, confirmed: false });
    });
});
