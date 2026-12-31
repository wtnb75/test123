// The takeback (docs/spec.md "待った"): each side may take back one move per game.
import { STONE_STOCK } from '../params';
import type { GameMode } from './mode';
import type { Move } from './moves';
import { applyMove, type GameState, newGame } from './rules';

/** Whether each side (owner 0, owner 1) has already spent its one takeback. */
export type UndoUsed = readonly [boolean, boolean];

export const NO_UNDO_USED: UndoUsed = [false, false];

/**
 * How many of the latest moves the turn can take back, or 0 when the takeback is not available.
 * Against the CPU the player's turn takes back the CPU reply and their own move (two plies);
 * in hotseat the side to move takes back the last single move, charged to the side that played it.
 */
export function undoPlies(
    state: GameState,
    record: readonly Move[],
    mode: GameMode = 'cpu',
    used: UndoUsed = NO_UNDO_USED,
): number {
    if (state.outcome) return 0;
    if (mode === 'hotseat') {
        if (record.length === 0) return 0;
        const lastMover = (record.length - 1) % 2;
        if (used[lastMover] || state.turn === lastMover) return 0;
        return 1;
    }
    if (state.turn !== 0 || used[0] || record.length < 2 || record.length % 2 !== 0) return 0;
    return 2;
}

export interface UndoResult {
    state: GameState;
    /** The moves left after the takeback (a new array). */
    record: Move[];
    used: [boolean, boolean];
}

/** Takes back the moves `undoPlies` allows, replaying the rest from the opening. Nothing changes when 0. */
export function applyUndo(
    state: GameState,
    record: readonly Move[],
    mode: GameMode = 'cpu',
    used: UndoUsed = NO_UNDO_USED,
): UndoResult {
    const nextUsed: [boolean, boolean] = [used[0], used[1]];
    const plies = undoPlies(state, record, mode, used);
    if (plies === 0) return { state, record: [...record], used: nextUsed };
    const kept = record.slice(0, -plies);
    let replayed = newGame(STONE_STOCK, state.moveLimit);
    for (const move of kept) replayed = applyMove(replayed, move).state;
    if (mode === 'hotseat') nextUsed[(record.length - 1) % 2] = true;
    else nextUsed[0] = true;
    return { state: replayed, record: kept, used: nextUsed };
}
