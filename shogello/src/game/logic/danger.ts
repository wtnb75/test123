import { BOARD_SIZE } from '../params';
import { type Board, type Cell, cloneBoard, opponent, type Owner, type Piece } from './board';
import type { Interaction } from './interaction';
import type { GameMode } from './mode';
import { allMoves, flippedBy, type Move } from './moves';
import { applyMove, type GameState } from './rules';

/** Key under which the danger hint is kept for the lifetime of the page (Phaser's game-wide registry). */
export const DANGER_HINT_KEY = 'dangerHint';

/** Only a stored `true` turns the hint on; the default is off. */
export const parseDangerHint = (value: unknown): boolean => value === true;

/** H (either case) toggles the danger hint. */
export const isDangerHintKey = (key: string): boolean => key === 'h' || key === 'H';

export interface DangerCell {
    cell: Cell;
    /** The king is drawn differently from the other pieces. */
    king: boolean;
}

export interface DestinationWarning {
    to: Cell;
    /** The opponent's next move can take or flip the player's king after this move. */
    king: boolean;
    /** The opponent's next move can take or flip the moved piece (or the placed stone). */
    piece: boolean;
}

export interface DangerOverlay {
    /** Dangerous pieces on the board as it is now. */
    cells: DangerCell[];
    /** Warnings on the destinations of the moves being chosen. */
    destinations: DestinationWarning[];
}

const keyOf = (c: Cell): number => c.y * BOARD_SIZE + c.x;

/**
 * The piece `move` takes and the cells it flips, read from a copy of `board` (the board is not changed).
 * Promotion is left out: it changes neither the owner nor whether a piece is a king, so it does not affect
 * what can be taken or flipped afterwards.
 */
function applyOnBoard(board: Board, move: Move, mover: Owner): { taken: Piece | null; flips: Cell[] } {
    const after = cloneBoard(board);
    let moving: Piece;
    if (move.from === null) {
        moving = { kind: 'O', promoted: false, owner: mover };
    } else {
        const src = after[move.from.y][move.from.x]!;
        moving = { kind: src.kind, promoted: src.promoted, owner: mover };
        after[move.from.y][move.from.x] = null;
    }
    const taken = after[move.to.y][move.to.x];
    after[move.to.y][move.to.x] = moving;
    return { taken, flips: flippedBy(after, move.to.x, move.to.y, mover) };
}

/**
 * The side to move's pieces (stones included) that the opponent can take or flip with its next single move (a
 * piece move, or a stone drop while the opponent has a stone). Sorted top to bottom, left to right, with no
 * duplicates; the board and the stock are left untouched.
 */
export function boardDangers(state: GameState): DangerCell[] {
    if (state.outcome) return [];
    const defender = state.turn;
    const attacker = opponent(defender);
    const found = new Map<number, DangerCell>();
    const mark = (cell: Cell, king: boolean): void => {
        const key = keyOf(cell);
        if (!found.has(key)) found.set(key, { cell: { x: cell.x, y: cell.y }, king });
    };
    for (const move of allMoves(state.board, attacker, state.stock[attacker])) {
        const { taken, flips } = applyOnBoard(state.board, move, attacker);
        if (taken) mark(move.to, taken.kind === 'K');
        for (const c of flips) mark(c, state.board[c.y][c.x]!.kind === 'K');
    }
    return [...found.values()].sort((a, b) => a.cell.y - b.cell.y || a.cell.x - b.cell.x);
}

/** Whether the opponent's next move can fell the mover's king, or take / flip the piece at `dest`. */
function risksAfter(after: GameState, enemy: Owner, dest: Cell): { king: boolean; piece: boolean } {
    let king = false;
    let piece = false;
    for (const reply of allMoves(after.board, enemy, after.stock[enemy])) {
        const { taken, flips } = applyOnBoard(after.board, reply, enemy);
        if (taken) {
            if (taken.kind === 'K') king = true;
            if (reply.to.x === dest.x && reply.to.y === dest.y) piece = true;
        }
        for (const c of flips) {
            if (after.board[c.y][c.x]!.kind === 'K') king = true;
            if (c.x === dest.x && c.y === dest.y) piece = true;
        }
        if (king && piece) break;
    }
    return { king, piece };
}

/**
 * The warnings for the destinations of `moves` (the legal moves being chosen). A move that decides the game
 * gets no warning. Otherwise, after the move, the opponent's next single move may fell the mover's king
 * (`king`), or take / flip the moved piece or placed stone (`piece`). Moves to the same cell are merged.
 * The board and the stock are left untouched.
 */
export function destinationWarnings(state: GameState, moves: readonly Move[]): DestinationWarning[] {
    if (state.outcome || moves.length === 0) return [];
    const mover = state.turn;
    const enemy = opponent(mover);
    const found = new Map<number, DestinationWarning>();
    for (const move of moves) {
        const after = applyMove(state, move).state;
        if (after.outcome) continue;
        const risk = risksAfter(after, enemy, move.to);
        if (!risk.king && !risk.piece) continue;
        const key = keyOf(move.to);
        const prev = found.get(key);
        if (!prev) {
            found.set(key, { to: { x: move.to.x, y: move.to.y }, king: risk.king, piece: risk.piece });
        } else {
            prev.king ||= risk.king;
            prev.piece ||= risk.piece;
        }
    }
    return [...found.values()].sort((a, b) => a.to.y - b.to.y || a.to.x - b.to.x);
}

/** The moves whose destinations get a warning in each phase: the highlighted targets, or the pending promote. */
function destinationMoves(ix: Interaction): readonly Move[] {
    switch (ix.phase) {
        case 'selected':
        case 'stone':
            return ix.targets;
        case 'promote':
            return ix.pending;
        case 'idle':
            return [];
    }
}

/**
 * What the danger hint shows: nothing while OFF, on the CPU's turn (in hotseat either side is a player), or
 * after the game; otherwise the current board dangers and the warnings on the destinations of the moves
 * being chosen.
 */
export function dangerOverlay(
    state: GameState,
    ix: Interaction,
    enabled: boolean,
    mode: GameMode = 'cpu',
): DangerOverlay {
    if (!enabled || state.outcome !== null || (mode === 'cpu' && state.turn !== 0)) {
        return { cells: [], destinations: [] };
    }
    return { cells: boardDangers(state), destinations: destinationWarnings(state, destinationMoves(ix)) };
}
