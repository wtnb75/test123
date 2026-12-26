import { strongValue } from './cpu';
import type { Interaction } from './interaction';
import { allMoves, type Move, movesOf } from './moves';
import type { GameState } from './rules';

/** The recommended move the board marks, or null when no hint is shown. */
export type HintState = Move | null;

export const NO_HINT: HintState = null;

/** T (either case) toggles the recommended move. */
export const isMoveHintKey = (key: string): boolean => key === 't' || key === 'T';

/**
 * The recommended move for the side to move (docs/spec/move-hint.md): the same depth-2 value as the "strong"
 * CPU, without the random jitter. Ties keep the first move in `allMoves` order, so the same position always
 * gives the same move. Null after the game or when there is no legal move.
 */
export function recommendMove(state: GameState): Move | null {
    if (state.outcome) return null;
    let best: Move | null = null;
    let bestValue = -Infinity;
    for (const move of allMoves(state.board, state.turn, state.stock[state.turn])) {
        const value = strongValue(state, move);
        if (value > bestValue) {
            bestValue = value;
            best = move;
        }
    }
    return best;
}

/** Whether the hint button / key is accepted: the player's turn, not choosing a promotion, game not over. */
export const hintEnabled = (state: GameState, ix: Interaction): boolean =>
    state.outcome === null && state.turn === 0 && ix.phase !== 'promote';

/** The hint state after pressing the button / key; ignored while the hint cannot be used. */
export function toggleHint(cur: HintState, state: GameState, ix: Interaction): HintState {
    if (!hintEnabled(state, ix)) return cur;
    return cur === null ? recommendMove(state) : null;
}

/** Playing a move clears the hint mark. */
export const hintAfterMove = (_cur: HintState): HintState => NO_HINT;

/** The move the board marks now: nothing on the CPU's turn, while promoting, or after the game. */
export const visibleHint = (cur: HintState, state: GameState, ix: Interaction): Move | null =>
    hintEnabled(state, ix) ? cur : null;

/** Whether `move` has both a promoting and a non-promoting option (so the mark must show which one). */
export function hasPromoteChoice(state: GameState, move: Move): boolean {
    if (move.from === null) return false;
    return movesOf(state.board, move.from.x, move.from.y).some(
        (m) => m.to.x === move.to.x && m.to.y === move.to.y && m.promote !== move.promote,
    );
}
