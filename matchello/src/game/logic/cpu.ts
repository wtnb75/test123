// The CPU: greedy on the stones gained minus the stones lost, with a corner bonus.
import { CORNER_BONUS } from '../params';
import { boardSide, flipsOf, legalMoves, Move, State } from './rules';

const isCorner = (board: State['board'], cell: number): boolean => {
    const side = boardSide(board);
    return [0, side - 1, side * (side - 1), side * side - 1].includes(cell);
};

export const scoreMove = (state: State, move: Move): number => {
    const { gained, lost } = flipsOf(state.board, move, state.turn);
    const target = move.type === 'place' ? move.at : move.to;
    return gained.length - lost.length + (isCorner(state.board, target) ? CORNER_BONUS : 0);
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
