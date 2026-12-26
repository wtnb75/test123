import {
    CPU_CAPTURE_GENERAL,
    CPU_CAPTURE_MAJOR,
    CPU_CAPTURE_MINOR,
    CPU_CAPTURE_PAWN,
    CPU_CAPTURE_PROMOTED_BONUS,
    CPU_CAPTURE_STONE,
    CPU_FLIP_SCORE,
    CPU_JITTER,
    CPU_KING_DANGER_SCORE,
    CPU_KING_FLIP_SCORE,
    CPU_PROMOTE_SCORE,
} from '../params';
import { type Board, type Kind, type Owner, type Piece } from './board';
import { allMoves, flippedBy, type Move } from './moves';
import { applyMove, type GameState } from './rules';

// A taken king is worth nothing here: it is scored by CPU_KING_FLIP_SCORE instead.
const CAPTURE_VALUE: Record<Kind, number> = {
    K: 0,
    R: CPU_CAPTURE_MAJOR,
    B: CPU_CAPTURE_MAJOR,
    G: CPU_CAPTURE_GENERAL,
    S: CPU_CAPTURE_GENERAL,
    N: CPU_CAPTURE_MINOR,
    L: CPU_CAPTURE_MINOR,
    P: CPU_CAPTURE_PAWN,
    O: CPU_CAPTURE_STONE,
};

const captureScore = (taken: Piece): number => CAPTURE_VALUE[taken.kind] + (taken.promoted ? CPU_CAPTURE_PROMOTED_BONUS : 0);

/**
 * The evaluation of one move of `mover` on `board`, before the random jitter (docs/spec.md "CPU"). The board is only
 * read: the flip scan starts next to the landing cell, so the moving piece's origin cell cannot change a result
 * (it is empty or the mover's own after the move, and either ends a run of length 0).
 */
function moveScore(board: Board, move: Move, mover: Owner): number {
    const flips = flippedBy(board, move.to.x, move.to.y, mover);
    let score = flips.length * CPU_FLIP_SCORE;
    const taken = board[move.to.y][move.to.x]; // a taken piece is never the mover's own
    if (taken) score += captureScore(taken);
    if (move.promote) score += CPU_PROMOTE_SCORE;
    // Only the mover's opponent's king can fall (taken or flipped).
    if (taken?.kind === 'K' || flips.some((c) => board[c.y][c.x]?.kind === 'K')) score += CPU_KING_FLIP_SCORE;
    return score;
}

/** The evaluation of one move of the side to move, before the random jitter. */
export const scoreMove = (state: GameState, move: Move): number => moveScore(state.board, move, state.turn);

/**
 * The CPU's strength: `weak` looks one move ahead greedily; `normal` also keeps its own king safe; `strong` also
 * subtracts the opponent's best reply.
 */
export type CpuLevel = 'weak' | 'normal' | 'strong';

/** How far a level looks past its own move: 1 is `normal`, 2 is `strong`. */
export type CpuDepth = 1 | 2;

/**
 * The score of every reply the opponent has after `move` (their side of the evaluation, no jitter). Empty when the
 * move ended the game.
 */
function replyScores(state: GameState, move: Move): number[] {
    const { state: after } = applyMove(state, move);
    if (after.outcome) return [];
    const replies = allMoves(after.board, after.turn, after.stock[after.turn]);
    return replies.map((reply) => moveScore(after.board, reply, after.turn));
}

/** What a depth takes off the value of `move` (docs/spec.md "CPU"). */
const PENALTY: Record<CpuDepth, (state: GameState, move: Move) => number> = {
    // A reply that fells the king scores at least CPU_KING_FLIP_SCORE, and no other reply reaches it.
    1: (state, move) => (replyScores(state, move).some((s) => s >= CPU_KING_FLIP_SCORE) ? CPU_KING_DANGER_SCORE : 0),
    // The best reply; a felled king is in it, so CPU_KING_DANGER_SCORE is not added on top.
    2: (state, move) => replyScores(state, move).reduce((best, s) => Math.max(best, s), 0),
};

/**
 * The depth-2 ("strong") value of `move` before any random jitter: the own score minus the opponent's best
 * reply (docs/spec.md "CPU" and [ヒント](spec/move-hint.md)).
 */
export const strongValue = (state: GameState, move: Move): number => scoreMove(state, move) - PENALTY[2](state, move);

/**
 * Every legal move is scored, multiplied by `1 + (random in [-1, 1]) * CPU_JITTER`, nudged by a random [0, 1) to
 * break ties, and then lowered by `penalty`. The random draws (two per legal move) do not depend on `penalty`.
 */
function pickMove(state: GameState, rand: () => number, penalty: (state: GameState, move: Move) => number): Move | null {
    const moves = allMoves(state.board, state.turn, state.stock[state.turn]);
    let best: Move | null = null;
    let bestScore = -Infinity;
    for (const move of moves) {
        const score = scoreMove(state, move) * (1 + (rand() * 2 - 1) * CPU_JITTER) + rand() - penalty(state, move);
        if (score > bestScore) {
            bestScore = score;
            best = move;
        }
    }
    return best;
}

/** `chooseMove` for a level given as its reading depth. */
export const chooseMoveAtDepth = (state: GameState, rand: () => number, depth: CpuDepth): Move | null =>
    pickMove(state, rand, PENALTY[depth]);

/**
 * The CPU's choice for the side to move at `level`.
 * `rand` returns [0, 1) and is injected so tests can fix it. Null when there is no legal move.
 */
export function chooseMove(state: GameState, rand: () => number, level: CpuLevel = 'weak'): Move | null {
    if (level === 'weak') return pickMove(state, rand, () => 0);
    return chooseMoveAtDepth(state, rand, level === 'normal' ? 1 : 2);
}
