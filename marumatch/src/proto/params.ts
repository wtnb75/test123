export const BOARD_SIZE = 3;
export const WIN_SCORE = 3;
export const LINE_SCORE = 1;
/** Neighbor offsets [dx, dy] that can be swapped (add [1, 1] and [1, -1] for diagonals). */
export const SWAP_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1]];
export const FORBID_SWAP_BACK = true;
export const TURN_LIMIT = 40;
export const CPU_DELAY_MS = 600;
export const CPU_MISS_RATE = 0.2;
export const CLEAR_ANIM_MS = 450;
export const GAME_WIDTH = 540;
export const GAME_HEIGHT = 960;
