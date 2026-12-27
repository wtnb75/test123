import { describe, expect, it } from 'vitest';
import { boardFrom, rowsWith } from './fixtures';
import { IDLE, type Input, type Interaction, step, stoneEnabled, type View } from './interaction';

const view = (cells: Record<string, string>, stock = 10): View => ({ board: boardFrom(rowsWith(cells)), stock });
const cell = (x: number, y: number): Input => ({ kind: 'cell', cell: { x, y } });
const AWAY: Input = { kind: 'away' };
const CANCEL: Input = { kind: 'cancel' };
const STONE: Input = { kind: 'stone' };

// A pawn that can move, a pawn on the last row (it can never move), the king, and a CPU piece.
// No stone placement is possible here: no CPU piece lies on a line between an empty cell and an own piece.
const plain = view({ '4,6': 'P', '2,0': 'P', '4,8': 'K', '6,2': 'p' });
// An own K at (4,2) and a CPU pawn at (4,3): a stone at (4,4) would flip it. The pawn at (0,6) can move,
// the pawn on the last row at (8,0) cannot.
const withDrop = view({ '4,2': 'K', '4,3': 'p', '0,6': 'P', '8,0': 'P' });

const selectedPawn = (): Interaction => step(IDLE, cell(4, 6), plain).next;
const stoneMode = (): Interaction => step(IDLE, STONE, withDrop).next;

describe('stoneEnabled', () => {
    it('needs a stone in stock', () => {
        expect(stoneEnabled(view({ '4,2': 'K', '4,3': 'p' }, 0))).toBe(false);
    });

    it('needs a cell where the stone would flip something', () => {
        expect(stoneEnabled(plain)).toBe(false);
        expect(stoneEnabled(withDrop)).toBe(true);
    });
});

describe('phase idle', () => {
    it('selects an own piece that can move, with its moves highlighted', () => {
        const { next, commit } = step(IDLE, cell(4, 6), plain);
        expect(commit).toBeNull();
        expect(next.phase).toBe('selected');
        expect(next.from).toEqual({ x: 4, y: 6 });
        expect(next.targets.map((m) => `${m.to.x},${m.to.y}`)).toEqual(['4,5']);
    });

    it.each([
        ['an own piece with no move', cell(2, 0)],
        ['an empty cell', cell(0, 0)],
        ['a CPU piece', cell(6, 2)],
        ['outside the board', AWAY],
        ['Esc', CANCEL],
        ['a promotion button', { kind: 'choose', promote: true } as Input],
    ])('ignores a tap on %s', (_name, input) => {
        expect(step(IDLE, input, plain)).toEqual({ next: IDLE, commit: null });
    });

    it('enters stone mode when a placement exists and shows where stones can go', () => {
        const { next } = step(IDLE, STONE, withDrop);
        expect(next.phase).toBe('stone');
        expect(next.targets.map((m) => `${m.to.x},${m.to.y}`)).toEqual(['4,4']);
    });

    it('ignores the stone button when it cannot be pressed', () => {
        expect(step(IDLE, STONE, plain)).toEqual({ next: IDLE, commit: null });
        expect(step(IDLE, STONE, view({ '4,2': 'K', '4,3': 'p' }, 0))).toEqual({ next: IDLE, commit: null });
    });
});

describe('phase selected', () => {
    it('commits the move when a highlighted cell is tapped', () => {
        const { next, commit } = step(selectedPawn(), cell(4, 5), plain);
        expect(next).toEqual(IDLE);
        expect(commit).toEqual({ from: { x: 4, y: 6 }, to: { x: 4, y: 5 }, promote: false });
    });

    it('deselects when the same piece is tapped again', () => {
        expect(step(selectedPawn(), cell(4, 6), plain)).toEqual({ next: IDLE, commit: null });
    });

    it('switches to another own piece that can move', () => {
        const { next } = step(selectedPawn(), cell(4, 8), plain);
        expect(next.phase).toBe('selected');
        expect(next.from).toEqual({ x: 4, y: 8 });
    });

    it.each([
        ['an empty cell that is not highlighted', cell(0, 0)],
        ['a CPU piece', cell(6, 2)],
        ['an own piece with no move', cell(2, 0)],
        ['outside the board', AWAY],
        ['Esc', CANCEL],
    ])('deselects on a tap on %s', (_name, input) => {
        expect(step(selectedPawn(), input, plain)).toEqual({ next: IDLE, commit: null });
    });

    it('goes to stone mode with the stone button when a placement exists', () => {
        const selected = step(IDLE, cell(0, 6), withDrop).next;
        expect(selected.phase).toBe('selected');
        expect(step(selected, STONE, withDrop).next.phase).toBe('stone');
    });

    it('stays selected when the stone button cannot be pressed', () => {
        const sel = selectedPawn();
        expect(step(sel, STONE, plain)).toEqual({ next: sel, commit: null });
    });

    it('ignores a promotion choice (no such prompt is open)', () => {
        const sel = selectedPawn();
        expect(step(sel, { kind: 'choose', promote: true }, plain)).toEqual({ next: sel, commit: null });
    });
});

describe('promotion choice', () => {
    // A silver at (4,3): stepping into row 2 can promote or not.
    const silver = view({ '4,3': 'S', '8,8': 'K' });
    const atPrompt = (): Interaction => {
        const sel = step(IDLE, cell(4, 3), silver).next;
        return step(sel, cell(4, 2), silver).next;
    };

    it('asks when the move can promote or not, committing nothing yet and keeping the piece shown', () => {
        const sel = step(IDLE, cell(4, 3), silver).next;
        const { next, commit } = step(sel, cell(4, 2), silver);
        expect(commit).toBeNull();
        expect(next.phase).toBe('promote');
        expect(next.from).toEqual({ x: 4, y: 3 });
        expect(next.pending.map((m) => m.promote).sort()).toEqual([false, true]);
        expect(next.pending.every((m) => m.to.x === 4 && m.to.y === 2)).toBe(true);
    });

    it('commits the promoting move on "成る"', () => {
        const { next, commit } = step(atPrompt(), { kind: 'choose', promote: true }, silver);
        expect(next).toEqual(IDLE);
        expect(commit).toEqual({ from: { x: 4, y: 3 }, to: { x: 4, y: 2 }, promote: true });
    });

    it('commits the plain move on "成らない"', () => {
        const { commit } = step(atPrompt(), { kind: 'choose', promote: false }, silver);
        expect(commit).toEqual({ from: { x: 4, y: 3 }, to: { x: 4, y: 2 }, promote: false });
    });

    it.each([
        ['the destination cell', cell(4, 2)],
        ['an unrelated board cell', cell(0, 0)],
        ['outside the board', AWAY],
        ['Esc', CANCEL],
        ['the stone key', STONE],
    ])('cancels the move on %s without committing', (_name, input) => {
        expect(step(atPrompt(), input, silver)).toEqual({ next: IDLE, commit: null });
    });

    it('commits a forced promotion at once, with no prompt', () => {
        const pawn = view({ '4,1': 'P', '8,8': 'K' });
        const sel = step(IDLE, cell(4, 1), pawn).next;
        const { next, commit } = step(sel, cell(4, 0), pawn);
        expect(next).toEqual(IDLE);
        expect(commit).toEqual({ from: { x: 4, y: 1 }, to: { x: 4, y: 0 }, promote: true });
    });

    it('ignores a choice that matches no pending move by cancelling', () => {
        const odd: Interaction = { phase: 'promote', from: null, targets: [], pending: [] };
        expect(step(odd, { kind: 'choose', promote: true }, silver)).toEqual({ next: IDLE, commit: null });
    });
});

describe('phase stone', () => {
    it('commits a stone placement on a highlighted cell', () => {
        const { next, commit } = step(stoneMode(), cell(4, 4), withDrop);
        expect(next).toEqual(IDLE);
        expect(commit).toEqual({ from: null, to: { x: 4, y: 4 }, promote: false });
    });

    it('leaves stone mode when the stone button is pressed again', () => {
        expect(step(stoneMode(), STONE, withDrop)).toEqual({ next: IDLE, commit: null });
    });

    it.each([
        ['an empty cell that is not highlighted', cell(0, 0)],
        ['a CPU piece', cell(4, 3)],
        ['an own piece with no move', cell(8, 0)],
        ['outside the board', AWAY],
        ['Esc', CANCEL],
    ])('leaves stone mode on a tap on %s', (_name, input) => {
        expect(step(stoneMode(), input, withDrop)).toEqual({ next: IDLE, commit: null });
    });

    it('switches to a piece selection when an own piece that can move is tapped', () => {
        const { next } = step(stoneMode(), cell(0, 6), withDrop);
        expect(next.phase).toBe('selected');
        expect(next.from).toEqual({ x: 0, y: 6 });
    });

    it('ignores a promotion choice', () => {
        const mode = stoneMode();
        expect(step(mode, { kind: 'choose', promote: false }, withDrop)).toEqual({ next: mode, commit: null });
    });
});

describe('the other side (review branching)', () => {
    // A CPU pawn at (4,2) that can move, and a CPU gold at (4,6) with a player pawn at (4,5):
    // a CPU stone at (4,4) would flip it. The player's K can move but is not the side to move.
    const cpuView: View = {
        board: boardFrom(rowsWith({ '4,2': 'p', '4,5': 'P', '4,6': 'g', '8,8': 'K' })),
        stock: 2,
        owner: 1,
    };

    it('selects only the side to move pieces and highlights their moves', () => {
        expect(step(IDLE, cell(8, 8), cpuView)).toEqual({ next: IDLE, commit: null });
        const { next, commit } = step(IDLE, cell(4, 2), cpuView);
        expect(commit).toBeNull();
        expect(next.phase).toBe('selected');
        expect(next.targets.map((m) => `${m.to.x},${m.to.y}`)).toEqual(['4,3']);
        expect(step(next, cell(4, 3), cpuView).commit).toEqual({
            from: { x: 4, y: 2 },
            to: { x: 4, y: 3 },
            promote: false,
        });
    });

    it('enters stone mode and commits a placement using the side to move stones', () => {
        expect(stoneEnabled(cpuView)).toBe(true);
        const stone = step(IDLE, STONE, cpuView).next;
        expect(stone.phase).toBe('stone');
        expect(stone.targets.map((m) => `${m.to.x},${m.to.y}`)).toEqual(['4,4']);
        expect(step(stone, cell(4, 4), cpuView).commit).toEqual({
            from: null,
            to: { x: 4, y: 4 },
            promote: false,
        });
        expect(stoneEnabled({ ...cpuView, stock: 0 })).toBe(false);
    });
});

describe('capturing', () => {
    // The player pawn at (4,6) has one move only: taking the CPU pawn in front of it.
    const onlyCapture = view({ '4,6': 'P', '4,5': 'p' });

    it('selects a piece whose only move is a capture and highlights the enemy cell', () => {
        const { next } = step(IDLE, cell(4, 6), onlyCapture);
        expect(next.phase).toBe('selected');
        expect(next.targets.map((m) => m.to)).toEqual([{ x: 4, y: 5 }]);
    });

    it('commits the capture when the highlighted enemy piece is tapped', () => {
        const selected = step(IDLE, cell(4, 6), onlyCapture).next;
        expect(step(selected, cell(4, 5), onlyCapture)).toEqual({
            next: IDLE,
            commit: { from: { x: 4, y: 6 }, to: { x: 4, y: 5 }, promote: false },
        });
    });

    it('asks whether to promote when a capture may promote', () => {
        const zone = view({ '4,3': 'S', '4,2': 'p' });
        const selected = step(IDLE, cell(4, 3), zone).next;
        const { next, commit } = step(selected, cell(4, 2), zone);
        expect(commit).toBeNull();
        expect(next.phase).toBe('promote');
    });

    it('deselects on a tap on an enemy piece that cannot be taken', () => {
        const board = view({ '4,6': 'P', '4,5': 'p', '0,0': 'k' });
        const selected = step(IDLE, cell(4, 6), board).next;
        expect(step(selected, cell(0, 0), board)).toEqual({ next: IDLE, commit: null });
    });
});
