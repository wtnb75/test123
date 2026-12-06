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
import { type Board, type Kind, opponent, type Owner, type Piece } from './board';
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

/** The evaluation of one move, before the random jitter (docs/spec.md "CPU"). */
export function scoreMove(state: GameState, move: Move): number {
    const { state: after, flips } = applyMove(state, move);
    let score = flips.length * CPU_FLIP_SCORE;
    const taken = state.board[move.to.y][move.to.x];
    if (taken) score += captureScore(taken);
    if (move.promote) score += CPU_PROMOTE_SCORE;
    // `kingCell` is set when the king fell (flipped or taken), which only the mover's opponent's king can.
    if (after.outcome?.kingCell) score += CPU_KING_FLIP_SCORE;
    return score;
}

/** The CPU's strength: `weak` looks one move ahead greedily; `normal` also keeps its own king safe. */
export type CpuLevel = 'weak' | 'normal';

/**
 * Whether `reply` (a move of the side to move in `board`) takes or flips the king of `victim`. The board is only
 * read: the flip scan starts next to the landing cell, so the replying piece's origin cell cannot change a result
 * (it is empty or the replier's own, and either ends a run of length 0).
 */
function fellsKing(board: Board, reply: Move, victim: Owner): boolean {
    if (board[reply.to.y][reply.to.x]?.kind === 'K') return true; // a taken piece is never the mover's own
    const flips = flippedBy(board, reply.to.x, reply.to.y, opponent(victim));
    return flips.some((c) => board[c.y][c.x]?.kind === 'K');
}

/**
 * Whether, after `move`, the opponent has a reply that takes or flips the mover's king (docs/spec.md "CPU").
 * A move that ended the game has no reply, so it is never in danger.
 */
function kingInDanger(state: GameState, move: Move): boolean {
    const { state: after } = applyMove(state, move);
    if (after.outcome) return false;
    const replies = allMoves(after.board, after.turn, after.stock[after.turn]);
    return replies.some((reply) => fellsKing(after.board, reply, state.turn));
}

/**
 * Greedy one-ply choice for the side to move: every legal move is scored, multiplied by
 * `1 + (random in [-1, 1]) * CPU_JITTER`, and nudged by a random [0, 1) to break ties.
 * At `normal`, a move after which the opponent can take or flip the king is lowered by `CPU_KING_DANGER_SCORE`
 * (the random draws are the same as at `weak`).
 * `rand` returns [0, 1) and is injected so tests can fix it. Null when there is no legal move.
 */
export function chooseMove(state: GameState, rand: () => number, level: CpuLevel = 'weak'): Move | null {
    const moves = allMoves(state.board, state.turn, state.stock[state.turn]);
    let best: Move | null = null;
    let bestScore = -Infinity;
    for (const move of moves) {
        let score = scoreMove(state, move) * (1 + (rand() * 2 - 1) * CPU_JITTER) + rand();
        if (level === 'normal' && kingInDanger(state, move)) score -= CPU_KING_DANGER_SCORE;
        if (score > bestScore) {
            bestScore = score;
            best = move;
        }
    }
    return best;
}
