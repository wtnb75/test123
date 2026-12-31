// Resigning (docs/spec.md "投了"): the side to move loses, confirmed by pressing the button twice.
import { opponent } from './board';
import type { GameState } from './rules';

/** Ends the game as a resignation by the side to move: the other side wins, with no extra move counted. */
export function resign(state: GameState): GameState {
    if (state.outcome) return state;
    return { ...state, outcome: { winner: opponent(state.turn), reason: 'resign', kingCell: null } };
}

export interface ResignStep {
    armed: boolean;
    confirmed: boolean;
}

/** One input to the resign button: the first press arms it, the second confirms; any other input disarms it. */
export function resignInput(armed: boolean, kind: 'press' | 'other'): ResignStep {
    if (kind === 'other') return { armed: false, confirmed: false };
    return armed ? { armed: false, confirmed: true } : { armed: true, confirmed: false };
}
