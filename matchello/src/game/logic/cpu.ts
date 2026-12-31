// The CPU: greedy on the stones gained minus the stones lost, with a corner bonus.
// The strong level also reads the opponent's best reply before choosing.
import { CORNER_BONUS, CPU_WEAK_RANDOM_RATE, CpuLevel, DEFAULT_CPU_LEVEL } from '../params';
import { applyMove, boardSide, Color, flipsOf, legalMoves, Move, opponent, State } from './rules';

const isCorner = (board: State['board'], cell: number): boolean => {
    const side = boardSide(board);
    return [0, side - 1, side * (side - 1), side * side - 1].includes(cell);
};

/** The greedy score of `move` for `mover` on `board`: stones gained minus stones lost, plus a corner bonus. */
const scoreOf = (board: State['board'], move: Move, mover: Color): number => {
    const { gained, lost } = flipsOf(board, move, mover);
    const target = move.type === 'place' ? move.at : move.to;
    return gained.length - lost.length + (isCorner(board, target) ? CORNER_BONUS : 0);
};

export const scoreMove = (state: State, move: Move): number => scoreOf(state.board, move, state.turn);

/**
 * The value of `move` when the opponent answers with their best scored reply: the own score minus the best
 * reply score. A move that ends the game wins at once (Infinity), loses at once (-Infinity) or draws (0);
 * when the opponent has no move after it, there is no reply to subtract.
 */
export const lookaheadScore = (state: State, move: Move): number => {
    const own = scoreMove(state, move);
    const after = applyMove(state, move).state;
    if (after.result === state.turn) return Infinity;
    if (after.result === opponent(state.turn)) return -Infinity;
    if (after.result === 'draw') return 0;
    // The opponent had to pass, so the next side to move is still the mover: no reply to subtract.
    if (after.turn === state.turn) return own;
    let bestReply = -Infinity;
    for (const reply of legalMoves(after.board, after.turn, after.used)) {
        bestReply = Math.max(bestReply, scoreOf(after.board, reply, after.turn));
    }
    return own - bestReply;
};

const bestMoves = (moves: Move[], value: (move: Move) => number): Move[] => {
    let best: Move[] = [];
    let bestValue = -Infinity;
    for (const move of moves) {
        const score = value(move);
        if (score > bestValue) {
            best = [];
            bestValue = score;
        }
        if (score === bestValue) best.push(move);
    }
    return best;
};

/**
 * `random` returns a number in [0, 1). The state must have a legal move.
 * Weak picks any legal move with chance `CPU_WEAK_RANDOM_RATE`, otherwise scores the moves;
 * normal scores the moves greedily; strong scores them with `lookaheadScore`.
 */
export const chooseCpuMove = (
    state: State,
    random: () => number = Math.random,
    level: CpuLevel = DEFAULT_CPU_LEVEL,
): Move => {
    const moves = legalMoves(state.board, state.turn, state.used);
    if (level === 'weak' && random() < CPU_WEAK_RANDOM_RATE) {
        return moves[Math.floor(random() * moves.length)];
    }
    const value = level === 'strong' ? (move: Move) => lookaheadScore(state, move) : (move: Move) => scoreMove(state, move);
    const best = bestMoves(moves, value);
    return best[Math.floor(random() * best.length)];
};
