import {
    CPU_CAPTURE_GENERAL,
    CPU_CAPTURE_MAJOR,
    CPU_CAPTURE_MINOR,
    CPU_CAPTURE_PAWN,
    CPU_CAPTURE_PROMOTED_BONUS,
    CPU_CAPTURE_STONE,
    CPU_FLIP_SCORE,
    CPU_JITTER,
    CPU_KING_FLIP_SCORE,
    CPU_PROMOTE_SCORE,
} from '../params';
import type { Kind, Piece } from './board';
import { allMoves, type Move } from './moves';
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

/**
 * Greedy one-ply choice for the side to move: every legal move is scored, multiplied by
 * `1 + (random in [-1, 1]) * CPU_JITTER`, and nudged by a random [0, 1) to break ties.
 * `rand` returns [0, 1) and is injected so tests can fix it. Null when there is no legal move.
 */
export function chooseMove(state: GameState, rand: () => number): Move | null {
    const moves = allMoves(state.board, state.turn, state.stock[state.turn]);
    let best: Move | null = null;
    let bestScore = -Infinity;
    for (const move of moves) {
        const score = scoreMove(state, move) * (1 + (rand() * 2 - 1) * CPU_JITTER) + rand();
        if (score > bestScore) {
            bestScore = score;
            best = move;
        }
    }
    return best;
}
