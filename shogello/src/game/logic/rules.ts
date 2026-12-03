import { MOVE_LIMIT, STONE_STOCK } from '../params';
import { type Board, type Cell, cloneBoard, countPieces, createBoard, opponent, type Owner, type Piece } from './board';
import { allMoves, flippedBy, type Move } from './moves';

/** `king`: the king was flipped. `taken`: the king was captured. */
export type EndReason = 'king' | 'taken' | 'limit' | 'stuck';

export interface Outcome {
    /** Who won; a draw only happens at the move limit with equal piece counts. */
    winner: Owner | 'draw';
    reason: EndReason;
    /** The cell of the fallen king when the game ended by `king` or `taken`. */
    kingCell: Cell | null;
}

export interface GameState {
    board: Board;
    /** Stones in hand, per owner (a capture adds one). */
    stock: [number, number];
    turn: Owner;
    /** Moves played so far, both sides together (a stone placement counts). */
    plies: number;
    outcome: Outcome | null;
}

export interface MoveResult {
    state: GameState;
    /** Cells that changed owner with this move. */
    flips: Cell[];
}

export function newGame(): GameState {
    return { board: createBoard(), stock: [STONE_STOCK, STONE_STOCK], turn: 0, plies: 0, outcome: null };
}

/** How the opponent's king fell with this move, and where. */
interface FallenKing {
    reason: 'king' | 'taken';
    kingCell: Cell;
}

/** The result of the game when `mover` has just moved and the board is `board`; null while it goes on. */
function judge(board: Board, mover: Owner, plies: number, stock: [number, number], fallen: FallenKing | null): Outcome | null {
    if (fallen) return { winner: mover, ...fallen };
    if (plies >= MOVE_LIMIT) {
        const mine = countPieces(board, 0);
        const theirs = countPieces(board, 1);
        const winner = mine === theirs ? 'draw' : mine > theirs ? 0 : 1;
        return { winner, reason: 'limit', kingCell: null };
    }
    const next = opponent(mover);
    if (allMoves(board, next, stock[next]).length === 0) return { winner: mover, reason: 'stuck', kingCell: null };
    return null;
}

/** Plays `move` for the side to move and returns the new state (the argument is left untouched). */
export function applyMove(state: GameState, move: Move): MoveResult {
    const mover = state.turn;
    const board = cloneBoard(state.board);
    const stock: [number, number] = [state.stock[0], state.stock[1]];
    let piece: Piece;
    if (move.from === null) {
        piece = { kind: 'O', promoted: false, owner: mover };
        stock[mover] -= 1;
    } else {
        piece = { ...board[move.from.y][move.from.x]! };
        board[move.from.y][move.from.x] = null;
        if (move.promote) piece.promoted = true;
    }
    // A taken piece leaves the board and becomes one stone in the mover's hand, whatever it was.
    const taken = board[move.to.y][move.to.x];
    if (taken) stock[mover] += 1;
    board[move.to.y][move.to.x] = piece;
    const flips = flippedBy(board, move.to.x, move.to.y, mover);
    let fallen: FallenKing | null = taken?.kind === 'K' ? { reason: 'taken', kingCell: move.to } : null;
    for (const c of flips) {
        const target = board[c.y][c.x]!;
        if (target.kind === 'K') fallen = { reason: 'king', kingCell: c };
        board[c.y][c.x] = { ...target, owner: mover };
    }
    const plies = state.plies + 1;
    return {
        state: { board, stock, turn: opponent(mover), plies, outcome: judge(board, mover, plies, stock, fallen) },
        flips,
    };
}
