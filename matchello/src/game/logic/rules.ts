// Pure rules: Othello placement plus swapping two adjacent stones.
import { BoardSize, DEFAULT_BOARD_SIZE } from '../params';

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export type Color = typeof BLACK | typeof WHITE;
export type Cell = typeof EMPTY | Color;
export type Board = Cell[];

export type Move =
    | { type: 'place'; at: number }
    // from: the mover's stone, to: the adjacent opponent stone.
    | { type: 'swap'; from: number; to: number };

export interface State {
    board: Board;
    turn: Color;
    /** Cells already used by a swap of either side. They cannot be swapped again. */
    used: number[];
    result: Color | 'draw' | null;
    /** The side that had to pass after the last move. */
    passed: Color | null;
}

export interface Flips {
    /** Opponent stones that become the mover's. */
    gained: number[];
    /** Mover's stones that become the opponent's (swap only). */
    lost: number[];
}

export interface Outcome {
    state: State;
    /** The board after the stones moved and before any flip. */
    moved: Board;
    flips: number[];
}

// Order matters for the swap hint: right, left, down, up.
const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const ALL_DIRECTIONS = [...ORTHOGONAL, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

export const opponent = (color: Color): Color => (color === BLACK ? WHITE : BLACK);

/** The side of the square board that `board` holds. */
export const boardSide = (board: Board): number => Math.round(Math.sqrt(board.length));

const step = (at: number, dx: number, dy: number, side: number): number => {
    const x = (at % side) + dx;
    const y = Math.floor(at / side) + dy;
    return x >= 0 && x < side && y >= 0 && y < side ? y * side + x : -1;
};

export const count = (board: Board, color: Color): number => board.filter((cell) => cell === color).length;

/** Stones of the other colour sandwiched by a stone of `color` standing at `at`. */
export const flipsFrom = (board: Board, at: number, color: Color): number[] => {
    const side = boardSide(board);
    const result: number[] = [];
    for (const [dx, dy] of ALL_DIRECTIONS) {
        const line: number[] = [];
        let p = step(at, dx, dy, side);
        while (p >= 0 && board[p] === opponent(color)) {
            line.push(p);
            p = step(p, dx, dy, side);
        }
        if (p >= 0 && board[p] === color) result.push(...line);
    }
    return result;
};

export const moveStones = (board: Board, move: Move, mover: Color): Board => {
    const next = [...board];
    if (move.type === 'place') {
        next[move.at] = mover;
    } else {
        next[move.to] = mover;
        next[move.from] = opponent(mover);
    }
    return next;
};

/** Both sides are judged on the same moved board; the two swapped stones never flip. */
export const flipsOf = (board: Board, move: Move, mover: Color): Flips => {
    const moved = moveStones(board, move, mover);
    if (move.type === 'place') return { gained: flipsFrom(moved, move.at, mover), lost: [] };
    const stays = (p: number) => p !== move.from && p !== move.to;
    return {
        gained: flipsFrom(moved, move.to, mover).filter(stays),
        lost: flipsFrom(moved, move.from, opponent(mover)).filter(stays),
    };
};

/** Legal moves in row-major order of the cell that the mover touches first. */
export const legalMoves = (board: Board, mover: Color, used: number[]): Move[] => {
    const side = boardSide(board);
    const moves: Move[] = [];
    board.forEach((cell, at) => {
        if (cell === EMPTY) {
            moves.push({ type: 'place', at });
        } else if (cell === mover && !used.includes(at)) {
            for (const [dx, dy] of ORTHOGONAL) {
                const to = step(at, dx, dy, side);
                if (to >= 0 && board[to] === opponent(mover) && !used.includes(to)) {
                    moves.push({ type: 'swap', from: at, to });
                }
            }
        }
    });
    return moves.filter((move) => flipsOf(board, move, mover).gained.length > 0);
};

export const initialState = (size: BoardSize = DEFAULT_BOARD_SIZE): State => {
    const board: Board = new Array<Cell>(size * size).fill(EMPTY);
    const m = size / 2;
    board[(m - 1) * size + (m - 1)] = WHITE;
    board[(m - 1) * size + m] = BLACK;
    board[m * size + (m - 1)] = BLACK;
    board[m * size + m] = WHITE;
    return { board, turn: BLACK, used: [], result: null, passed: null };
};

const winner = (board: Board): Color | 'draw' => {
    const difference = count(board, BLACK) - count(board, WHITE);
    if (difference === 0) return 'draw';
    return difference > 0 ? BLACK : WHITE;
};

export const applyMove = (state: State, move: Move): Outcome => {
    const mover = state.turn;
    const moved = moveStones(state.board, move, mover);
    const { gained, lost } = flipsOf(state.board, move, mover);
    const board = [...moved];
    for (const p of gained) board[p] = mover;
    for (const p of lost) board[p] = opponent(mover);
    const used = move.type === 'swap' ? [...state.used, move.from, move.to] : state.used;

    const other = opponent(mover);
    let turn = other;
    let passed: Color | null = null;
    let over = !board.includes(EMPTY);
    if (!over && legalMoves(board, other, used).length === 0) {
        if (legalMoves(board, mover, used).length === 0) {
            over = true;
        } else {
            turn = mover;
            passed = other;
        }
    }
    const result = over ? winner(board) : null;
    return { state: { board, turn, used, result, passed }, moved, flips: [...gained, ...lost] };
};

/** The colours whose number of stones differs between the two boards. */
export const changedCounts = (before: Board, after: Board): Color[] =>
    ([BLACK, WHITE] as const).filter((color) => count(before, color) !== count(after, color));
