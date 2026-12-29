import {
    BOARD_SIZE, FORBID_SWAP_BACK, LINE_SCORE, SWAP_DIRECTIONS, TURN_LIMIT, WIN_SCORE,
} from '../params';

/** The player always uses the circle, the CPU the cross. */
export const PLAYER = 1;
export const CPU = 2;
export type Owner = typeof PLAYER | typeof CPU;
export type Cell = 0 | Owner;

export type Move =
    | { kind: 'place'; at: number }
    | { kind: 'swap'; a: number; b: number };

export type Result = Owner | 'draw' | null;
export type Scores = Record<Owner, number>;

export interface State {
    board: Cell[];
    turn: Owner;
    first: Owner;
    scores: Scores;
    /** Moves made so far. */
    turns: number;
    lastSwap: readonly [number, number] | null;
    /** The first mover reached the goal and the other side has one reply left. */
    lastChance: boolean;
    result: Result;
}

export interface Line {
    owner: Owner;
    cells: number[];
}

export interface Outcome {
    state: State;
    /** Board right after the move, before completed lines are removed. */
    placed: Cell[];
    lines: Line[];
}

export const other = (owner: Owner): Owner => (owner === PLAYER ? CPU : PLAYER);

export const newState = (first: Owner = PLAYER): State => ({
    board: new Array<Cell>(BOARD_SIZE * BOARD_SIZE).fill(0),
    turn: first,
    first,
    scores: { [PLAYER]: 0, [CPU]: 0 },
    turns: 0,
    lastSwap: null,
    lastChance: false,
    result: null,
});

/** Rows from the top, columns from the left, then both diagonals. */
const buildLines = (): number[][] => {
    const range = [...new Array<number>(BOARD_SIZE).keys()];
    const at = (x: number, y: number) => y * BOARD_SIZE + x;
    return [
        ...range.map((y) => range.map((x) => at(x, y))),
        ...range.map((x) => range.map((y) => at(x, y))),
        range.map((i) => at(i, i)),
        range.map((i) => at(BOARD_SIZE - 1 - i, i)),
    ];
};

export const LINES: ReadonlyArray<readonly number[]> = buildLines();

const areNeighbors = (a: number, b: number): boolean => {
    const dx = (b % BOARD_SIZE) - (a % BOARD_SIZE);
    const dy = Math.floor(b / BOARD_SIZE) - Math.floor(a / BOARD_SIZE);
    return SWAP_DIRECTIONS.some(([x, y]) => (x === dx && y === dy) || (x === -dx && y === -dy));
};

const isUndo = (lastSwap: State['lastSwap'], a: number, b: number): boolean =>
    lastSwap !== null && ((lastSwap[0] === a && lastSwap[1] === b) || (lastSwap[0] === b && lastSwap[1] === a));

export const isSwappable = (state: State, a: number, b: number): boolean => {
    const { board, lastSwap } = state;
    if (!board[a] || !board[b] || board[a] === board[b]) return false;
    return areNeighbors(a, b) && !(FORBID_SWAP_BACK && isUndo(lastSwap, a, b));
};

/** Placements by cell number, then swaps ordered by the smaller and the larger cell number. */
export const legalMoves = (state: State): Move[] => {
    const moves: Move[] = [];
    state.board.forEach((cell, at) => {
        if (!cell) moves.push({ kind: 'place', at });
    });
    for (let a = 0; a < state.board.length; a++) {
        for (let b = a + 1; b < state.board.length; b++) {
            if (isSwappable(state, a, b)) moves.push({ kind: 'swap', a, b });
        }
    }
    return moves;
};

const leader = (scores: Scores): Result => {
    if (scores[PLAYER] === scores[CPU]) return 'draw';
    return scores[PLAYER] > scores[CPU] ? PLAYER : CPU;
};

const judge = (scores: Scores, turns: number): Result => {
    const p = scores[PLAYER] >= WIN_SCORE;
    const c = scores[CPU] >= WIN_SCORE;
    if (p && c) return 'draw';
    if (p) return PLAYER;
    if (c) return CPU;
    return turns >= TURN_LIMIT ? leader(scores) : null;
};

/** Applies a legal move of the side to move. */
export const applyMove = (state: State, move: Move): Outcome => {
    const placed = state.board.slice();
    if (move.kind === 'place') {
        placed[move.at] = state.turn;
    } else {
        [placed[move.a], placed[move.b]] = [placed[move.b], placed[move.a]];
    }

    const lines: Line[] = LINES
        .filter((cells) => placed[cells[0]] && cells.every((i) => placed[i] === placed[cells[0]]))
        .map((cells) => ({ owner: placed[cells[0]] as Owner, cells: [...cells] }));
    const scores = { ...state.scores };
    const board = placed.slice();
    for (const line of lines) {
        scores[line.owner] += LINE_SCORE;
        for (const i of line.cells) board[i] = 0;
    }

    const turns = state.turns + 1;
    const second = other(state.first);
    // The side moving second gets as many moves as the first one before the game is decided.
    const replyDue = !state.lastChance && state.turn === state.first &&
        scores[state.first] >= WIN_SCORE && scores[second] < WIN_SCORE;
    let result: Result;
    if (replyDue) result = null;
    else if (state.lastChance) result = scores[second] >= WIN_SCORE ? 'draw' : state.first;
    else result = judge(scores, turns);

    return {
        placed,
        lines,
        state: {
            board,
            scores,
            turns,
            turn: other(state.turn),
            first: state.first,
            lastSwap: move.kind === 'swap' ? [move.a, move.b] : null,
            lastChance: replyDue,
            result,
        },
    };
};
