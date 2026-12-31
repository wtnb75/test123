// Post-game review (docs/spec/review.md): replay a finished game's record, and try other moves from any position.
import { allMoves, type Move, sameMove } from './moves';
import { applyMove, type GameState, newGame, type Outcome } from './rules';

/** A review of a game: the main-line record and the position shown (the main line at `cursor`, then `branch`). */
export interface Review {
    /** The game's record, copied when the review was opened (the review never changes it). */
    readonly record: readonly Move[];
    /** The main-line position (0 to record.length) shown, or where the branch started. */
    cursor: number;
    /** Moves tried after `cursor`, in order; empty on the main line. */
    branch: readonly Move[];
    /** The position at `cursor` plus `branch`. */
    state: GameState;
    /** The opening the record is replayed from (kept to replay the main line when stepping back). */
    readonly initial: GameState;
    /** An outcome the moves alone do not produce (a resignation), shown only at the final position. */
    readonly finalOutcome: Outcome | null;
}

function replay(initial: GameState, moves: readonly Move[]): GameState {
    let state = initial;
    for (const move of moves) state = applyMove(state, move).state;
    return state;
}

/** Applies the recorded ending (a resignation) to a main-line position only at the end of the record. */
const withFinalOutcome = (r: Review, cursor: number, state: GameState): GameState =>
    cursor === r.record.length && r.finalOutcome && !state.outcome ? { ...state, outcome: r.finalOutcome } : state;

const mainState = (r: Review): GameState => withFinalOutcome(r, r.cursor, replay(r.initial, r.record.slice(0, r.cursor)));

/** Opens the review of `record` at its final position, replaying from `initial` (the opening by default). */
export function createReview(
    record: readonly Move[],
    initial: GameState = newGame(),
    finalOutcome: Outcome | null = null,
): Review {
    const state = replay(initial, record);
    const shown = finalOutcome && !state.outcome ? { ...state, outcome: finalOutcome } : state;
    return { record: [...record], cursor: record.length, branch: [], state: shown, initial, finalOutcome };
}

export const isBranching = (r: Review): boolean => r.branch.length > 0;

export const canStepBack = (r: Review): boolean => r.branch.length > 0 || r.cursor > 0;

export const canStepForward = (r: Review): boolean => r.branch.length === 0 && r.cursor < r.record.length;

/** One move back: inside a branch it takes back the last branch move; on the main line earlier in the record. */
export function stepBack(r: Review): Review {
    if (r.branch.length > 0) {
        const branch = r.branch.slice(0, -1);
        return { ...r, branch, state: replay(mainState(r), branch) };
    }
    if (r.cursor === 0) return r;
    const cursor = r.cursor - 1;
    return { ...r, cursor, state: replay(r.initial, r.record.slice(0, cursor)) };
}

/** One move forward on the main line (not while branching, not past the end). */
export function stepForward(r: Review): Review {
    if (!canStepForward(r)) return r;
    const move = r.record[r.cursor];
    const cursor = r.cursor + 1;
    return { ...r, cursor, state: withFinalOutcome(r, cursor, applyMove(r.state, move).state) };
}

/** Drops the branch and returns to the main-line position where it started. */
export function returnToMain(r: Review): Review {
    if (r.branch.length === 0) return r;
    return { ...r, branch: [], state: mainState(r) };
}

/**
 * Plays `move` as a branch move by the side to move (a legal move of the position shown). Does nothing when the
 * game has already ended or the move is not legal.
 */
export function playInReview(r: Review, move: Move): Review {
    if (r.state.outcome) return r;
    const legal = allMoves(r.state.board, r.state.turn, r.state.stock[r.state.turn]);
    if (!legal.some((m) => sameMove(m, move))) return r;
    return { ...r, branch: [...r.branch, move], state: applyMove(r.state, move).state };
}

/** The move that led to the position shown: the last branch move, the last main-line move, or none at the opening. */
export function lastMoveOf(r: Review): Move | null {
    if (r.branch.length > 0) return r.branch[r.branch.length - 1];
    return r.cursor > 0 ? r.record[r.cursor - 1] : null;
}
