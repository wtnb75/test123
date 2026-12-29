import {
    BOARD_SIZE, CPU_MISS_RATE, FORBID_SWAP_BACK, LINE_SCORE, SWAP_DIRECTIONS, TURN_LIMIT, WIN_SCORE,
} from './params';

export const PLAYER = 1;
export const CPU = 2;
export type Owner = typeof PLAYER | typeof CPU;
export type Cell = 0 | Owner;

export type Move =
    | { kind: 'place'; at: number }
    | { kind: 'swap'; a: number; b: number };

export type Result = Owner | 'draw' | null;

export interface State {
    board: Cell[];
    turn: Owner;
    scores: Record<Owner, number>;
    turns: number;
    first: Owner;
    /** The first mover reached the goal and the other side has one reply left. */
    lastChance: boolean;
    lastSwap: [number, number] | null;
    result: Result;
}

export interface Outcome {
    state: State;
    /** Board right after the move, before completed lines are removed. */
    placed: Cell[];
    lines: { owner: Owner; cells: number[] }[];
}

export const other = (owner: Owner): Owner => (owner === PLAYER ? CPU : PLAYER);

export const newState = (first: Owner = PLAYER): State => ({
    board: new Array<Cell>(BOARD_SIZE * BOARD_SIZE).fill(0),
    turn: first,
    first,
    lastChance: false,
    scores: { [PLAYER]: 0, [CPU]: 0 },
    turns: 0,
    lastSwap: null,
    result: null,
});

const allLines = (): number[][] => {
    const range = [...new Array<number>(BOARD_SIZE).keys()];
    const at = (x: number, y: number) => y * BOARD_SIZE + x;
    return [
        ...range.map((y) => range.map((x) => at(x, y))),
        ...range.map((x) => range.map((y) => at(x, y))),
        range.map((i) => at(i, i)),
        range.map((i) => at(BOARD_SIZE - 1 - i, i)),
    ];
};

export const LINES = allLines();

export const isSwappable = (state: State, a: number, b: number): boolean => {
    const { board, lastSwap } = state;
    if (!board[a] || !board[b] || board[a] === board[b]) return false;
    const dx = (b % BOARD_SIZE) - (a % BOARD_SIZE);
    const dy = Math.floor(b / BOARD_SIZE) - Math.floor(a / BOARD_SIZE);
    if (!SWAP_DIRECTIONS.some(([x, y]) => (x === dx && y === dy) || (x === -dx && y === -dy))) return false;
    if (FORBID_SWAP_BACK && lastSwap) {
        if ((lastSwap[0] === a && lastSwap[1] === b) || (lastSwap[0] === b && lastSwap[1] === a)) return false;
    }
    return true;
};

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

const judge = (scores: Record<Owner, number>, ended: boolean): Result => {
    const p = scores[PLAYER];
    const c = scores[CPU];
    if (p < WIN_SCORE && c < WIN_SCORE && !ended) return null;
    // Both reaching the goal at once is a draw.
    if ((p >= WIN_SCORE && c >= WIN_SCORE) || p === c) return 'draw';
    return p > c ? PLAYER : CPU;
};

export const applyMove = (state: State, move: Move): Outcome => {
    const placed = state.board.slice();
    if (move.kind === 'place') {
        placed[move.at] = state.turn;
    } else {
        [placed[move.a], placed[move.b]] = [placed[move.b], placed[move.a]];
    }

    const lines = LINES
        .filter((cells) => placed[cells[0]] && cells.every((i) => placed[i] === placed[cells[0]]))
        .map((cells) => ({ owner: placed[cells[0]] as Owner, cells }));
    const scores = { ...state.scores };
    const board = placed.slice();
    for (const line of lines) {
        scores[line.owner] += LINE_SCORE;
        for (const i of line.cells) board[i] = 0;
    }

    const turns = state.turns + 1;
    // The side moving second gets as many moves as the first one before the game is decided.
    const replyDue = !state.lastChance && state.turn === state.first &&
        scores[state.first] >= WIN_SCORE && scores[other(state.first)] < WIN_SCORE;
    const next: State = {
        first: state.first,
        lastChance: replyDue,
        board,
        scores,
        turns,
        turn: other(state.turn),
        lastSwap: move.kind === 'swap' ? [move.a, move.b] : null,
        result: replyDue ? null : judge(scores, state.lastChance || turns >= TURN_LIMIT),
    };
    // Skip a side that has no legal move; end the game if neither side can move.
    if (!next.result && legalMoves(next).length === 0) {
        if (next.lastChance) return { state: { ...next, result: judge(scores, true) }, placed, lines };
        next.turn = state.turn;
        next.lastSwap = null;
        if (legalMoves(next).length === 0) next.result = judge(scores, true);
    }
    return { state: next, placed, lines };
};

const gainFor = (before: State, after: State, owner: Owner): number =>
    (after.scores[owner] - before.scores[owner]) -
    (after.scores[other(owner)] - before.scores[other(owner)]);

const rate = (state: State, move: Move): number => {
    const me = state.turn;
    const { state: next } = applyMove(state, move);
    if (next.result === me) return 1000;
    if (next.result === other(me)) return -1000;
    let threat = 0;
    if (!next.result && next.turn !== me) {
        for (const reply of legalMoves(next)) {
            const after = applyMove(next, reply).state;
            // In the last reply, a draw takes the win away from the mover.
            const spoils = after.result === next.turn || (next.lastChance && after.result === 'draw');
            const value = spoils ? 100 : gainFor(next, after, next.turn);
            threat = Math.max(threat, value);
        }
    }
    return gainFor(state, next, me) * 10 - threat * 8;
};

export const chooseCpuMove = (state: State, random: () => number = Math.random): Move => {
    const moves = legalMoves(state);
    const pick = (list: Move[]) => list[Math.floor(random() * list.length)];
    if (random() < CPU_MISS_RATE) return pick(moves);
    const rated = moves.map((move) => ({ move, value: rate(state, move) }));
    const best = Math.max(...rated.map((r) => r.value));
    return pick(rated.filter((r) => r.value === best).map((r) => r.move));
};
