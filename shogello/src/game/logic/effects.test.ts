import { describe, expect, it } from 'vitest';
import {
    CELL,
    KING_EFFECT_MS,
    KING_RING_RADIUS,
    KING_RING_WIDTH,
    PIECE_SIZE,
    POP_FLIP_SCALE,
    POP_MOVED_SCALE,
    POP_MS,
    POP_STAGGER_MS,
} from '../params';
import { beginEffects, isCurrentRun, kingEffect, moveEffects, NO_EFFECT_RUN, popTargets } from './effects';
import { boardFrom, rowsWith, stateFrom } from './fixtures';
import { applyMove } from './rules';

describe('popTargets', () => {
    it('pops the moved piece at once and every flipped piece at the flip scale', () => {
        const targets = popTargets({ x: 4, y: 4 }, [
            { x: 4, y: 3 },
            { x: 5, y: 4 },
        ]);
        expect(targets).toEqual([
            { cell: { x: 4, y: 4 }, scale: 1.15, delayMs: 0 },
            { cell: { x: 4, y: 3 }, scale: 1.25, delayMs: 60 },
            { cell: { x: 5, y: 4 }, scale: 1.25, delayMs: 60 },
        ]);
    });

    it('pops only the moved cell when nothing flipped', () => {
        expect(popTargets({ x: 0, y: 8 }, [])).toEqual([
            { cell: { x: 0, y: 8 }, scale: POP_MOVED_SCALE, delayMs: 0 },
        ]);
    });

    it('lists the moved cell first', () => {
        const [first] = popTargets({ x: 2, y: 2 }, [{ x: 2, y: 3 }]);
        expect(first.cell).toEqual({ x: 2, y: 2 });
    });

    it('starts the flipped pieces nearer the placed cell first, one stagger per cell of distance', () => {
        const targets = popTargets({ x: 4, y: 4 }, [
            { x: 4, y: 2 }, // distance 2
            { x: 5, y: 4 }, // distance 1
            { x: 4, y: 1 }, // distance 3
            { x: 4, y: 3 }, // distance 1
        ]);
        expect(targets).toEqual([
            { cell: { x: 4, y: 4 }, scale: POP_MOVED_SCALE, delayMs: 0 },
            { cell: { x: 5, y: 4 }, scale: POP_FLIP_SCALE, delayMs: POP_STAGGER_MS },
            { cell: { x: 4, y: 3 }, scale: POP_FLIP_SCALE, delayMs: POP_STAGGER_MS },
            { cell: { x: 4, y: 2 }, scale: POP_FLIP_SCALE, delayMs: 2 * POP_STAGGER_MS },
            { cell: { x: 4, y: 1 }, scale: POP_FLIP_SCALE, delayMs: 3 * POP_STAGGER_MS },
        ]);
    });

    it('counts a diagonal step as distance 1 (the cells along a flipped line are consecutive)', () => {
        const [, diagonal] = popTargets({ x: 4, y: 4 }, [
            { x: 5, y: 5 },
            { x: 6, y: 6 },
        ]);
        expect(diagonal.delayMs).toBe(POP_STAGGER_MS);
        expect(popTargets({ x: 4, y: 4 }, [{ x: 6, y: 6 }])[1].delayMs).toBe(2 * POP_STAGGER_MS);
    });

    it('lists distinct cells for a real piece move that flips (the moved cell is never among the flips)', () => {
        // The player's G steps to (4,4) and closes the CPU pawns at (4,3) and (4,2) against the K at (4,1).
        const s = stateFrom(boardFrom(rowsWith({ '4,5': 'G', '4,3': 'p', '4,2': 'p', '4,1': 'K', '8,0': 'k' })));
        const move = { from: { x: 4, y: 5 }, to: { x: 4, y: 4 }, promote: false };
        const { flips } = applyMove(s, move);
        expect(flips).toHaveLength(2);
        const targets = popTargets(move.to, flips);
        const cells = targets.map((t) => `${t.cell.x},${t.cell.y}`);
        expect(cells).toEqual(['4,4', '4,3', '4,2']);
        expect(new Set(cells).size).toBe(cells.length);
        expect(targets.map((t) => t.delayMs)).toEqual([0, POP_STAGGER_MS, 2 * POP_STAGGER_MS]);
    });

    it('lists distinct cells for a real stone placement: the stone pops at the moved scale, the flipped piece at the flip scale', () => {
        const s = stateFrom(boardFrom(rowsWith({ '4,3': 'p', '4,2': 'K', '8,0': 'k' })));
        const move = { from: null, to: { x: 4, y: 4 }, promote: false };
        const { flips } = applyMove(s, move);
        expect(flips).toEqual([{ x: 4, y: 3 }]);
        expect(popTargets(move.to, flips)).toEqual([
            { cell: { x: 4, y: 4 }, scale: POP_MOVED_SCALE, delayMs: 0 },
            { cell: { x: 4, y: 3 }, scale: POP_FLIP_SCALE, delayMs: POP_STAGGER_MS },
        ]);
    });
});

describe('kingEffect', () => {
    it('gives the flipped king its cell and the staggered delay of its pop', () => {
        // The player's G steps to (4,4) and flips the CPU pawn at (4,3) and the CPU king at (4,2).
        const s = stateFrom(boardFrom(rowsWith({ '4,5': 'G', '4,3': 'p', '4,2': 'k', '4,1': 'K' })));
        const move = { from: { x: 4, y: 5 }, to: { x: 4, y: 4 }, promote: false };
        const { state, flips } = applyMove(s, move);
        expect(state.outcome?.reason).toBe('king');
        expect(moveEffects(state.board, move.to, flips)).toEqual({
            pops: popTargets(move.to, flips),
            king: { cell: { x: 4, y: 2 }, delayMs: 2 * POP_STAGGER_MS },
        });
    });

    it('gives the king effect when a stone drop flips the king', () => {
        const s = stateFrom(boardFrom(rowsWith({ '4,3': 'p', '4,2': 'k', '4,1': 'K' })));
        const move = { from: null, to: { x: 4, y: 4 }, promote: false };
        const { state, flips } = applyMove(s, move);
        expect(flips).toHaveLength(2);
        expect(kingEffect(state.board, move.to, flips)).toEqual({ cell: { x: 4, y: 2 }, delayMs: 2 * POP_STAGGER_MS });
    });

    it('stays null when the move flips pieces but no king', () => {
        const s = stateFrom(boardFrom(rowsWith({ '4,5': 'G', '4,3': 'p', '4,2': 'p', '4,1': 'K', '8,0': 'k' })));
        const move = { from: { x: 4, y: 5 }, to: { x: 4, y: 4 }, promote: false };
        const { state, flips } = applyMove(s, move);
        expect(flips).toHaveLength(2);
        expect(moveEffects(state.board, move.to, flips).king).toBeNull();
    });

    it('stays null when the move captures the king (a capture is not a flip)', () => {
        const s = stateFrom(boardFrom(rowsWith({ '4,5': 'R', '4,2': 'k' })));
        const move = { from: { x: 4, y: 5 }, to: { x: 4, y: 2 }, promote: false };
        const { state, flips } = applyMove(s, move);
        expect(state.outcome?.reason).toBe('taken');
        expect(kingEffect(state.board, move.to, flips)).toBeNull();
    });
});

describe('the move effects run', () => {
    it('starts empty', () => {
        expect(NO_EFFECT_RUN.pops).toEqual([]);
        expect(NO_EFFECT_RUN.king).toBeNull();
    });

    it('replaces the previous move\'s pops and king effect when the next move starts', () => {
        const first = beginEffects(NO_EFFECT_RUN, {
            pops: popTargets({ x: 4, y: 4 }, [
                { x: 4, y: 3 },
                { x: 4, y: 2 },
            ]),
            king: { cell: { x: 4, y: 2 }, delayMs: 2 * POP_STAGGER_MS },
        });
        expect(isCurrentRun(first, first)).toBe(true);

        const second = beginEffects(first, { pops: popTargets({ x: 0, y: 8 }, []), king: null });

        // A delayed draw of the first move is stale and draws nothing.
        expect(isCurrentRun(second, first)).toBe(false);
        expect(isCurrentRun(second, second)).toBe(true);
        // The new run carries none of the first move's pops or king effect.
        expect(second.move).toBe(2);
        expect(second.pops).toEqual([{ cell: { x: 0, y: 8 }, scale: POP_MOVED_SCALE, delayMs: 0 }]);
        expect(second.king).toBeNull();
        // The first run is not rewritten.
        expect(first.pops).toHaveLength(3);
        expect(first.king).toEqual({ cell: { x: 4, y: 2 }, delayMs: 2 * POP_STAGGER_MS });
    });
});

describe('the pop parameters (docs/spec.md パラメータ表)', () => {
    it('has the table values', () => {
        expect(POP_MS).toBe(150);
        expect(POP_MOVED_SCALE).toBe(1.15);
        expect(POP_FLIP_SCALE).toBe(1.25);
        expect(PIECE_SIZE).toBe(44);
        expect(POP_STAGGER_MS).toBe(60);
        expect(KING_EFFECT_MS).toBe(420);
        expect(KING_RING_RADIUS).toBe(24);
        expect(KING_RING_WIDTH).toBe(4);
    });

    it('makes both scales grow the piece, the flipped ones at least as much as the moved one', () => {
        expect(POP_MOVED_SCALE).toBeGreaterThan(1);
        expect(POP_FLIP_SCALE).toBeGreaterThanOrEqual(POP_MOVED_SCALE);
    });

    it('keeps the largest pop (44 x 1.25 = 55px) inside its 56px cell, so it never reaches a neighbour', () => {
        expect(PIECE_SIZE * POP_FLIP_SCALE).toBeLessThanOrEqual(CELL);
        expect(PIECE_SIZE * POP_FLIP_SCALE).toBe(55);
    });

    it('keeps the king ring inside its 56px cell, so the heavier effect never reaches a neighbour', () => {
        expect(KING_RING_RADIUS + KING_RING_WIDTH / 2).toBeLessThanOrEqual(CELL / 2);
        expect(KING_RING_RADIUS + KING_RING_WIDTH / 2).toBe(26);
    });
});
