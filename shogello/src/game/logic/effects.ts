import { POP_FLIP_SCALE, POP_MOVED_SCALE, POP_STAGGER_MS } from '../params';
import type { Board, Cell } from './board';

export interface PopTarget {
    cell: Cell;
    /** The peak scale of the pop (docs/spec.md "盤の表示"). */
    scale: number;
    /** Milliseconds after the move is confirmed before this pop starts (the moved cell is 0). */
    delayMs: number;
}

/** The ring and light on the king a move flipped (docs/spec.md "王の輪と光"). */
export interface KingEffect {
    cell: Cell;
    /** Milliseconds after the move is confirmed before the ring and light start. */
    delayMs: number;
}

export interface MoveEffects {
    pops: PopTarget[];
    king: KingEffect | null;
}

/** Steps from the placed cell to a cell on the same straight line (any of the 8 directions), nearest = 1. */
const distance = (to: Cell, cell: Cell): number => Math.max(Math.abs(cell.x - to.x), Math.abs(cell.y - to.y));

/**
 * The cells that pop after a move and how far and when: the cell the piece moved to (or the stone was placed on)
 * at POP_MOVED_SCALE with no delay, then every flipped cell at POP_FLIP_SCALE, nearer the placed cell first and
 * POP_STAGGER_MS later for each cell of distance (ties keep the order the flips came in). The two never share a cell.
 */
export function popTargets(to: Cell, flips: readonly Cell[]): PopTarget[] {
    const moved: PopTarget = { cell: to, scale: POP_MOVED_SCALE, delayMs: 0 };
    // Array.prototype.sort is stable, so flips at the same distance keep the order they came in.
    const staggered = flips
        .map((cell): PopTarget => ({ cell, scale: POP_FLIP_SCALE, delayMs: distance(to, cell) * POP_STAGGER_MS }))
        .sort((a, b) => a.delayMs - b.delayMs);
    return [moved, ...staggered];
}

/**
 * The king's effect of a move: the cell of the opponent's king when the move flipped it, at the delay of that
 * king's pop; null otherwise. `board` is the board after the move. Capturing the king is not a flip.
 */
export function kingEffect(board: Board, to: Cell, flips: readonly Cell[]): KingEffect | null {
    const cell = flips.find((c) => board[c.y][c.x]!.kind === 'K');
    return cell ? { cell, delayMs: distance(to, cell) * POP_STAGGER_MS } : null;
}

/** Everything a move plays: its pops and, when it flipped the king, the king's effect. */
export function moveEffects(board: Board, to: Cell, flips: readonly Cell[]): MoveEffects {
    return { pops: popTargets(to, flips), king: kingEffect(board, to, flips) };
}

/** The effects being shown: one run per move, and every new move replaces the whole set with its own. */
export interface EffectRun {
    /** How many moves have started effects; a delayed draw of an older run must not show. */
    readonly move: number;
    readonly pops: readonly PopTarget[];
    readonly king: KingEffect | null;
}

export const NO_EFFECT_RUN: EffectRun = { move: 0, pops: [], king: null };

/** Starts a move's effects, dropping whatever the previous move was still playing (no carry-over). */
export function beginEffects(previous: EffectRun, effects: MoveEffects): EffectRun {
    return { move: previous.move + 1, pops: effects.pops, king: effects.king };
}

/** Whether `run` is still the latest: a callback delayed by an older move checks this and draws nothing. */
export function isCurrentRun(current: EffectRun, run: EffectRun): boolean {
    return current.move === run.move;
}
