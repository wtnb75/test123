import { BOARD_SIZE } from '../params';
import type { Cell } from './board';
import type { GameMode } from './mode';
import type { GameState } from './rules';

/** Where the Game goes after a move: the player's turn, the CPU's move, or the end of the game. */
export type Flow = 'idle' | 'cpu' | 'ended';

/**
 * Where the Game goes after a move. In a CPU game the player's side is the only human turn; in hotseat both
 * sides are played on the same device, so every turn is `idle` until the game ends.
 */
export function flowAfter(state: GameState, mode: GameMode = 'cpu'): Flow {
    if (state.outcome) return 'ended';
    if (mode === 'hotseat') return 'idle';
    return state.turn === 1 ? 'cpu' : 'idle';
}

/** Board input is taken only on the player's turn, and not while the rotate notice covers the screen. */
export const acceptsBoardInput = (flow: Flow, noticeShown: boolean): boolean => flow === 'idle' && !noticeShown;

/** Where the keyboard cursor first appears: the middle of the bottom row, wherever the king is. */
export const CURSOR_START: Cell = { x: (BOARD_SIZE - 1) / 2, y: BOARD_SIZE - 1 };

/** Shows the cursor for the first time: at CURSOR_START, as a new cell (the constant is never handed out). */
export const showCursor = (): Cell => ({ ...CURSOR_START });

/**
 * One arrow-key step of the cursor; it stops at the edge of the board instead of wrapping around.
 * With no cursor shown yet, the first arrow key only shows it (see `showCursor`) and does not move it.
 */
export function moveCursor(cursor: Cell | null, dx: number, dy: number): Cell {
    if (cursor === null) return showCursor();
    return {
        x: Math.min(BOARD_SIZE - 1, Math.max(0, cursor.x + dx)),
        y: Math.min(BOARD_SIZE - 1, Math.max(0, cursor.y + dy)),
    };
}
