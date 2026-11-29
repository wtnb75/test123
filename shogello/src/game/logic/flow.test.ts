import { describe, expect, it } from 'vitest';
import { acceptsBoardInput, CURSOR_START, flowAfter, moveCursor, showCursor } from './flow';
import { newGame } from './rules';

describe('flowAfter', () => {
    it('goes on to the CPU after the player moves', () => {
        expect(flowAfter({ ...newGame(), turn: 1 })).toBe('cpu');
    });

    it('hands the turn back to the player after the CPU moves', () => {
        expect(flowAfter({ ...newGame(), turn: 0 })).toBe('idle');
    });

    it('ends the game whenever an outcome is set, whoever is to move', () => {
        const outcome = { winner: 0 as const, reason: 'king' as const, kingCell: { x: 4, y: 0 } };
        expect(flowAfter({ ...newGame(), turn: 1, outcome })).toBe('ended');
        expect(flowAfter({ ...newGame(), turn: 0, outcome })).toBe('ended');
    });
});

describe('acceptsBoardInput', () => {
    it('accepts input only on the player turn', () => {
        expect(acceptsBoardInput('idle', false)).toBe(true);
        expect(acceptsBoardInput('cpu', false)).toBe(false);
        expect(acceptsBoardInput('ended', false)).toBe(false);
    });

    it('refuses input while the rotate notice is shown', () => {
        expect(acceptsBoardInput('idle', true)).toBe(false);
    });
});

describe('moveCursor', () => {
    it('only shows the cursor at (4,8) for the first key (any direction, or Enter / Space with no direction)', () => {
        expect(CURSOR_START).toEqual({ x: 4, y: 8 });
        expect(moveCursor(null, 0, 0)).toEqual({ x: 4, y: 8 });
        // Changed with the spec: the first arrow key shows the cursor, it does not also move it.
        expect(moveCursor(null, -1, 0)).toEqual({ x: 4, y: 8 });
        expect(moveCursor(null, 0, -1)).toEqual({ x: 4, y: 8 });
    });

    it('shows the cursor at (4,8) as a new cell, so changing it never changes the start constant', () => {
        const a = showCursor();
        expect(a).toEqual({ x: 4, y: 8 });
        expect(a).not.toBe(CURSOR_START);
        a.x = 0;
        expect(CURSOR_START).toEqual({ x: 4, y: 8 });
        expect(showCursor()).toEqual({ x: 4, y: 8 });
        // The first arrow key hands out such a new cell too.
        const b = moveCursor(null, 1, 0);
        expect(b).not.toBe(CURSOR_START);
    });

    it('moves one cell from the second key on', () => {
        const shown = moveCursor(null, -1, 0);
        expect(moveCursor(shown, -1, 0)).toEqual({ x: 3, y: 8 });
        expect(moveCursor(shown, 0, -1)).toEqual({ x: 4, y: 7 });
    });

    it('moves one cell in the arrow direction', () => {
        expect(moveCursor({ x: 4, y: 4 }, 1, 0)).toEqual({ x: 5, y: 4 });
        expect(moveCursor({ x: 4, y: 4 }, 0, -1)).toEqual({ x: 4, y: 3 });
    });

    it('stops at each edge of the board instead of wrapping', () => {
        expect(moveCursor({ x: 0, y: 3 }, -1, 0)).toEqual({ x: 0, y: 3 });
        expect(moveCursor({ x: 8, y: 3 }, 1, 0)).toEqual({ x: 8, y: 3 });
        expect(moveCursor({ x: 3, y: 0 }, 0, -1)).toEqual({ x: 3, y: 0 });
        expect(moveCursor({ x: 3, y: 8 }, 0, 1)).toEqual({ x: 3, y: 8 });
    });
});
