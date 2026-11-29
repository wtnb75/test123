import { CPU_FLIP_SCORE, CPU_JITTER, CPU_KING_FLIP_SCORE, CPU_PROMOTE_SCORE } from '../params';
import { allMoves, type Move } from './moves';
import { applyMove, type GameState } from './rules';

/** The evaluation of one move, before the random jitter (docs/spec.md "CPU"). */
export function scoreMove(state: GameState, move: Move): number {
    const { state: after, flips } = applyMove(state, move);
    let score = flips.length * CPU_FLIP_SCORE;
    if (move.promote) score += CPU_PROMOTE_SCORE;
    if (after.outcome?.reason === 'king' && after.outcome.winner === state.turn) score += CPU_KING_FLIP_SCORE;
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
