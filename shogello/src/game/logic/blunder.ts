// Blunder analysis for the post-game review (docs/spec/review.md "悪手の指摘（blunder）").
import { BLUNDER_THRESHOLD } from '../params';
import { pickStrong } from './moveHint';
import type { Move } from './moves';
import type { Review } from './review';
import { applyMove, type GameState, newGame } from './rules';

/** What the analysis found for one of the player's main-line moves. */
export interface BlunderJudgment {
    /** 0-based index of the move in the main-line record. */
    index: number;
    move: Move;
    blunder: boolean;
    /** The best move at the position before it (the same evaluation as the hint), or null if no legal move. */
    recommended: Move | null;
    /** The best move's value minus this move's value. */
    difference: number;
}

interface PendingBlunder {
    index: number;
    /** The position just before the move. */
    state: GameState;
    move: Move;
}

export interface BlunderAnalysis {
    /** The player's main-line moves, in record order (one is judged per call). */
    readonly pending: readonly PendingBlunder[];
    /** Judgments made so far, in the same order as `pending`. */
    readonly judgments: readonly BlunderJudgment[];
}

/** The blunder mark shown at a position: the move actually played and the recommended move. */
export interface BlunderMark {
    actual: Move;
    recommended: Move;
}

/**
 * Collects the player's main-line moves with the position before each, so advancing never replays the record.
 * The record is replayed once from `initial` (the review's opening); the game's decided positions stop it.
 */
export function createBlunderAnalysis(record: readonly Move[], initial: GameState = newGame()): BlunderAnalysis {
    const pending: PendingBlunder[] = [];
    let state = initial;
    for (let index = 0; index < record.length; index++) {
        if (state.outcome) break;
        const move = record[index];
        if (state.turn === 0) pending.push({ index, state, move });
        state = applyMove(state, move).state;
    }
    return { pending, judgments: [] };
}

/** Whether every player move in the record has been judged. */
export const analysisDone = (a: BlunderAnalysis): boolean => a.judgments.length >= a.pending.length;

/**
 * Advances the analysis by one position: judges the next unjudged player move (docs/spec/review.md). Returns the
 * same analysis once everything is judged. CPU moves are never judged.
 */
export function advanceBlunderAnalysis(a: BlunderAnalysis): BlunderAnalysis {
    if (analysisDone(a)) return a;
    const { index, state, move } = a.pending[a.judgments.length];
    const pick = pickStrong(state, move);
    let judgment: BlunderJudgment;
    if (!pick) {
        judgment = { index, move, blunder: false, recommended: null, difference: 0 };
    } else if (pick.targetValue === null) {
        // The record move is not legal in the position (should not happen for a replayed game): leave it unmarked.
        judgment = { index, move, blunder: false, recommended: pick.best, difference: 0 };
    } else {
        const difference = pick.bestValue - pick.targetValue;
        judgment = { index, move, blunder: difference >= BLUNDER_THRESHOLD, recommended: pick.best, difference };
    }
    return { pending: a.pending, judgments: [...a.judgments, judgment] };
}

/**
 * The blunder mark for the position `r` displays, or null: only the main line (no branch) at the position
 * before a judged blunder shows it.
 */
export function visibleBlunder(a: BlunderAnalysis, r: Review): BlunderMark | null {
    if (r.branch.length > 0) return null;
    const judgment = a.judgments.find((j) => j.index === r.cursor);
    if (!judgment || !judgment.blunder || !judgment.recommended) return null;
    return { actual: judgment.move, recommended: judgment.recommended };
}
