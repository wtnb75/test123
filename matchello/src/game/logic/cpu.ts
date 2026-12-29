// The CPU: greedy on the stones gained minus the stones lost, with a corner bonus.
import { BOARD_SIZE, CORNER_BONUS } from '../params';
import { flipsOf, legalMoves, Move, State } from './rules';

const CORNERS = [0, BOARD_SIZE - 1, BOARD_SIZE * (BOARD_SIZE - 1), BOARD_SIZE * BOARD_SIZE - 1];

export const scoreMove = (state: State, move: Move): number => {
    const { gained, lost } = flipsOf(state.board, move, state.turn);
    const target = move.type === 'place' ? move.at : move.to;
    return gained.length - lost.length + (CORNERS.includes(target) ? CORNER_BONUS : 0);
};

/** `random` returns a number in [0, 1). The state must have a legal move. */
export const chooseCpuMove = (state: State, random: () => number = Math.random): Move => {
    let best: Move[] = [];
    // A swap can lose more stones than it gains, so a score may be negative.
    let bestScore = -Infinity;
    for (const move of legalMoves(state.board, state.turn, state.used)) {
        const score = scoreMove(state, move);
        if (score > bestScore) {
            best = [];
            bestScore = score;
        }
        if (score === bestScore) best.push(move);
    }
    return best[Math.floor(random() * best.length)];
};
