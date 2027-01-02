// Every number with gameplay weight lives here (docs/spec.md "パラメータ表").

export const BOARD_SIZE = 9;
/** One cell, in logical px. */
export const CELL = 56;
/** A piece (and a stone) is drawn this much smaller than its cell on each side. */
export const PIECE_INSET = 6;
/** Outer size of a piece's picture and of a stone (border included). */
export const PIECE_SIZE = CELL - 2 * PIECE_INSET; // 44
export const STONE_BORDER = 3;
export const BOARD_MARGIN = 18;
export const SCREEN_WIDTH = CELL * BOARD_SIZE + BOARD_MARGIN * 2; // 540
export const SCREEN_HEIGHT_MIN = 740;
export const SCREEN_HEIGHT_MAX = 1100;
/** Below this FIT scale on a landscape viewport, the "rotate to portrait" notice shows. */
export const ROTATE_PROMPT_SCALE = 0.6;

export const BUTTON_H = 64;
export const BUTTON_W = CELL * BOARD_SIZE; // as wide as the board

export const STONE_STOCK = 10;
export const MOVE_LIMIT = 100;
/** Rows from the enemy edge in which a piece may promote. */
export const PROMOTE_ZONE = 3;

export const CPU_FLIP_SCORE = 10;
export const CPU_PROMOTE_SCORE = 3;
/** For a move that flips the opponent's king, or takes it. */
export const CPU_KING_FLIP_SCORE = 1000;
// The CPU's value of a taken piece. A promoted piece adds the bonus to its original kind's value.
export const CPU_CAPTURE_PAWN = 5;
export const CPU_CAPTURE_MINOR = 10; // lance, knight
export const CPU_CAPTURE_GENERAL = 15; // silver, gold
export const CPU_CAPTURE_MAJOR = 25; // bishop, rook
export const CPU_CAPTURE_PROMOTED_BONUS = 5;
export const CPU_CAPTURE_STONE = 5;
/** CPU "normal": subtracted from a move after which the opponent can take or flip its king. Below `CPU_KING_FLIP_SCORE`. */
export const CPU_KING_DANGER_SCORE = 800;
export const CPU_JITTER = 0.1;
export const CPU_THINK_MS = 400;
/** In the review, a player move this much worse than the best (strongValue) is a blunder. */
export const BLUNDER_THRESHOLD = 20;

export const FLIP_FLASH_MS = 300;
/** The pop of the moved piece and of every flipped piece: out and back over POP_MS. */
export const POP_MS = 150;
export const POP_MOVED_SCALE = 1.15;
export const POP_FLIP_SCALE = 1.25;
/** How long after the pop of a flipped piece the next one starts, per cell of distance from the placed cell. */
export const POP_STAGGER_MS = 60;
/** The ring and light on a flipped king (docs/spec.md "盤の表示"). */
export const KING_EFFECT_MS = 420;
/** Radius of the king's ring, to the middle of the stroke; the outer edge is the radius plus half the width. */
export const KING_RING_RADIUS = 24;
export const KING_RING_WIDTH = 4;
export const RESULT_DELAY_MS = 900;

// Layout (logical px).
export const HUD_HEIGHT = 110;
/** The area below the board: the stone / promotion buttons or the end message. */
export const ACTION_AREA_HEIGHT = 126;
export const ACTION_BOTTOM_MARGIN = 20;

// Font sizes (logical px). At the 375px-wide FIT scale (~0.69), 22 is ~15px real and 17 is ~11.7px real.
export const FONT_MAIN = 22;
export const FONT_BUTTON = 24;
export const FONT_SUB = 17;
export const FONT_PIECE = 30;
export const FONT_TITLE = 52;
export const FONT_RESULT_WINNER = 44;
/** The result's reason, piece counts and move count (main information: at least 24). */
export const FONT_RESULT_INFO = 24;
export const PROMPT_REAL_FONT_SIZE = 18;
export const PROMPT_MAX_FONT_SIZE = 53;
