// Pure game rules of the prototype (no Phaser imports).
import { PARAMS } from './params';

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export type Color = typeof BLACK | typeof WHITE;
export type Cell = typeof EMPTY | Color;

export type Move =
    | { type: 'place'; at: number }
    // from: own stone, to: adjacent opponent stone.
    | { type: 'swap'; from: number; to: number };

export interface State {
    board: Cell[];
    turn: Color;
    /** Cells already used by a swap (either player). They cannot be swapped again. */
    used: number[];
    over: boolean;
    passed: boolean;
}

export interface Outcome {
    state: State;
    /** Every stone that changed colour. */
    flips: number[];
}

const N = PARAMS.boardSize;

export const opponent = (c: Color): Color => (c === BLACK ? WHITE : BLACK);

const step = (at: number, dx: number, dy: number): number => {
    const x = (at % N) + dx;
    const y = Math.floor(at / N) + dy;
    return x >= 0 && x < N && y >= 0 && y < N ? y * N + x : -1;
};

export const initialState = (): State => {
    const board: Cell[] = new Array<Cell>(N * N).fill(EMPTY);
    const m = N / 2;
    board[(m - 1) * N + (m - 1)] = WHITE;
    board[(m - 1) * N + m] = BLACK;
    board[m * N + (m - 1)] = BLACK;
    board[m * N + m] = WHITE;
    return { board, turn: BLACK, used: [], over: false, passed: false };
};

/** Opponent stones sandwiched by a stone of `me` standing at `at`. */
export const flipsFrom = (board: Cell[], at: number, me: Color): number[] => {
    const result: number[] = [];
    for (const [dx, dy] of PARAMS.flipDirections) {
        const line: number[] = [];
        let p = step(at, dx, dy);
        while (p >= 0 && board[p] === opponent(me)) {
            line.push(p);
            p = step(p, dx, dy);
        }
        if (p >= 0 && board[p] === me) result.push(...line);
    }
    return result;
};

/** Board after the stone movement of a move, before flipping. */
export const moveStones = (board: Cell[], move: Move, me: Color): Cell[] => {
    const next = [...board];
    if (move.type === 'place') {
        next[move.at] = me;
    } else {
        next[move.to] = me;
        next[move.from] = opponent(me);
    }
    return next;
};

export const target = (move: Move): number => (move.type === 'place' ? move.at : move.to);

export interface Flips {
    /** Opponent stones that become the mover's. */
    gained: number[];
    /** Mover's stones that become the opponent's (swap only). */
    lost: number[];
}

/**
 * Both sides are judged on the same board (after the stones moved, before any flip).
 * The two swapped stones themselves never flip.
 */
export const flipsOf = (board: Cell[], move: Move, me: Color): Flips => {
    const moved = moveStones(board, move, me);
    if (move.type === 'place') return { gained: flipsFrom(moved, move.at, me), lost: [] };
    const stays = (p: number) => p !== move.from && p !== move.to;
    return {
        gained: flipsFrom(moved, move.to, me).filter(stays),
        lost: flipsFrom(moved, move.from, opponent(me)).filter(stays),
    };
};

export const legalMoves = (board: Cell[], me: Color, used: number[]): Move[] => {
    const moves: Move[] = [];
    board.forEach((cell, at) => {
        if (cell === EMPTY) {
            moves.push({ type: 'place', at });
        } else if (cell === me && !used.includes(at)) {
            for (const [dx, dy] of PARAMS.swapDirections) {
                const to = step(at, dx, dy);
                if (to >= 0 && board[to] === opponent(me) && !used.includes(to)) {
                    moves.push({ type: 'swap', from: at, to });
                }
            }
        }
    });
    return moves.filter((move) => flipsOf(board, move, me).gained.length > 0);
};

export const count = (board: Cell[], c: Color): number => board.filter((v) => v === c).length;

export const applyMove = (state: State, move: Move): Outcome => {
    const me = state.turn;
    const board = moveStones(state.board, move, me);
    const { gained, lost } = flipsOf(state.board, move, me);
    for (const p of gained) board[p] = me;
    for (const p of lost) board[p] = opponent(me);
    const flips = [...gained, ...lost];
    const used = move.type === 'swap' ? [...state.used, move.from, move.to] : state.used;

    let turn = opponent(me);
    let passed = false;
    let over = !board.includes(EMPTY);
    if (!over && legalMoves(board, turn, used).length === 0) {
        turn = me;
        passed = true;
        over = legalMoves(board, me, used).length === 0;
    }
    return { state: { board, turn, used, over, passed }, flips };
};

export const chooseCpuMove = (state: State, random: () => number = Math.random): Move => {
    const corners = [0, N - 1, N * (N - 1), N * N - 1];
    let best: Move[] = [];
    // A swap can lose more stones than it gains, so the score may be negative.
    let bestScore = -Infinity;
    for (const move of legalMoves(state.board, state.turn, state.used)) {
        const bonus = corners.includes(target(move)) ? PARAMS.cornerBonus : 0;
        const { gained, lost } = flipsOf(state.board, move, state.turn);
        const score = gained.length - lost.length + bonus;
        if (score > bestScore) {
            best = [];
            bestScore = score;
        }
        if (score === bestScore) best.push(move);
    }
    return best[Math.floor(random() * best.length)];
};
