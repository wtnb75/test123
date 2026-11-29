import { describe, expect, it } from 'vitest';
import { CELL, PIECE_SIZE, POP_FLIP_SCALE, POP_MOVED_SCALE, POP_MS } from '../params';
import { popTargets } from './effects';
import { boardFrom, rowsWith, stateFrom } from './fixtures';
import { applyMove } from './rules';

describe('popTargets', () => {
    it('pops the moved piece at the moved scale and every flipped piece at the flip scale', () => {
        const targets = popTargets({ x: 4, y: 4 }, [
            { x: 4, y: 3 },
            { x: 5, y: 4 },
        ]);
        expect(targets).toEqual([
            { cell: { x: 4, y: 4 }, scale: 1.15 },
            { cell: { x: 4, y: 3 }, scale: 1.25 },
            { cell: { x: 5, y: 4 }, scale: 1.25 },
        ]);
    });

    it('pops only the moved cell when nothing flipped', () => {
        expect(popTargets({ x: 0, y: 8 }, [])).toEqual([{ cell: { x: 0, y: 8 }, scale: POP_MOVED_SCALE }]);
    });

    it('lists the moved cell first', () => {
        const [first] = popTargets({ x: 2, y: 2 }, [{ x: 2, y: 3 }]);
        expect(first.cell).toEqual({ x: 2, y: 2 });
    });

    it('lists distinct cells for a real piece move that flips (the moved cell is never among the flips)', () => {
        // The player's G steps to (4,4) and closes the CPU pawns at (4,3) and (4,2) against the K at (4,1).
        const s = stateFrom(boardFrom(rowsWith({ '4,5': 'G', '4,3': 'p', '4,2': 'p', '4,1': 'K', '8,0': 'k' })));
        const move = { from: { x: 4, y: 5 }, to: { x: 4, y: 4 }, promote: false };
        const { flips } = applyMove(s, move);
        expect(flips).toHaveLength(2);
        const cells = popTargets(move.to, flips).map((t) => `${t.cell.x},${t.cell.y}`);
        expect(cells).toEqual(['4,4', '4,3', '4,2']);
        expect(new Set(cells).size).toBe(cells.length);
    });

    it('lists distinct cells for a real stone placement: the stone pops at the moved scale, the flipped piece at the flip scale', () => {
        const s = stateFrom(boardFrom(rowsWith({ '4,3': 'p', '4,2': 'K', '8,0': 'k' })));
        const move = { from: null, to: { x: 4, y: 4 }, promote: false };
        const { flips } = applyMove(s, move);
        expect(flips).toEqual([{ x: 4, y: 3 }]);
        expect(popTargets(move.to, flips)).toEqual([
            { cell: { x: 4, y: 4 }, scale: POP_MOVED_SCALE },
            { cell: { x: 4, y: 3 }, scale: POP_FLIP_SCALE },
        ]);
    });
});

describe('the pop parameters (docs/spec.md パラメータ表)', () => {
    it('has the table values', () => {
        expect(POP_MS).toBe(150);
        expect(POP_MOVED_SCALE).toBe(1.15);
        expect(POP_FLIP_SCALE).toBe(1.25);
        expect(PIECE_SIZE).toBe(44);
    });

    it('makes both scales grow the piece, the flipped ones at least as much as the moved one', () => {
        expect(POP_MOVED_SCALE).toBeGreaterThan(1);
        expect(POP_FLIP_SCALE).toBeGreaterThanOrEqual(POP_MOVED_SCALE);
    });

    it('keeps the largest pop (44 x 1.25 = 55px) inside its 56px cell, so it never reaches a neighbour', () => {
        expect(PIECE_SIZE * POP_FLIP_SCALE).toBeLessThanOrEqual(CELL);
        expect(PIECE_SIZE * POP_FLIP_SCALE).toBe(55);
    });
});
