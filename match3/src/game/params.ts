// Every number with gameplay weight lives here (docs/spec.md "パラメータ表"). game-balance tunes this file.

// ---- board and rules -------------------------------------------------------------------------------
export const COLS = 8;
export const ROWS = 8;
export const COLORS = 6;
export const MOVES = 30;
export const SCORE_PER_GEM = 10;
export const BONUS_PER_EXTRA_GEM = 20;
/** A match needs this many in a row; the bonus counts cleared cells beyond it. */
export const MATCH_MIN = 3;
/** A straight run of this many stones leaves a line stone (docs/spec/special-gems.md). */
export const LINE_MIN = 4;
/** A straight run of this many or more leaves a colour stone. */
export const RAINBOW_MIN = 5;
/** A bomb clears this many cells around itself in each direction (1 = the 3 x 3 around it). */
export const BOMB_RADIUS = 1;
/** Two bombs swapped clear a square of this radius around the swap cell (2 = 5 x 5; docs/spec/special-gems.md). */
export const COMBO_BOMB_RADIUS = 2;
export const SHUFFLE_MAX_TRIES = 100;
/** Safety net for board generation (a constant rng can make every attempt fail to have a move). */
export const BOARD_MAX_TRIES = 1000;

// ---- stone looks (docs/spec.md "石の形", docs/spec/special-gems.md) --------------------------------------
/** The round stone's gap to the cell edge: its radius is CELL / 2 - GEM_INSET. */
export const GEM_INSET = 4;
export const GEM_SHINE_ALPHA = 0.35;
export const GEM_SHINE_RADIUS = 6;
export const GEM_SHINE_OFFSET = 6;
/** Every silhouette fits a square of this side, centred in the cell. */
export const SHAPE_BOX = 40;
/** A silhouette's area is at least this share of the round stone's. */
export const SHAPE_AREA_MIN_RATIO = 0.6;
/** Marks of a line / bomb stone on a round stone, before the dark outline around them. */
export const MARK_LENGTH = 26;
export const MARK_THICKNESS = 5;
export const MARK_RING_RADIUS = 9;
export const MARK_OUTLINE = 2;
/** A mark that does not fit a silhouette may shrink down to these (the thickness stays). */
export const MARK_BAR_MIN = 16;
export const MARK_RING_MIN = 5;

// ---- input -----------------------------------------------------------------------------------------
export const CELL = 44;
export const SWIPE_RATIO = 0.4;
export const CURSOR_START = { r: 3, c: 3 } as const;

// ---- screen ----------------------------------------------------------------------------------------
export const SCREEN_WIDTH = 360;
export const SCREEN_HEIGHT_MIN = 520;
export const SCREEN_HEIGHT_MAX = 800;
export const ROTATE_PROMPT_SCALE = 0.875;
export const PROMPT_REAL_FONT_SIZE = 18;
export const PROMPT_MAX_FONT_SIZE = 53;

// ---- timing (ms) -----------------------------------------------------------------------------------
export const SWAP_MS = 150;
export const CLEAR_MS = 200;
export const FALL_MS_PER_CELL = 90;
export const HINT_DELAY_MS = 5000;
export const HINT_SCALE = 1.25;
export const HINT_HALF_MS = 350;
export const POP_MS = 900;
export const POP_RISE = 70;
export const POP_CLAMP_X = 60;
export const POP_CLAMP_Y = 40;
export const POP_CHAIN_SCALE_STEP = 0.15;
export const POP_CHAIN_SCALE_MAX = 1.5;
export const SCORE_BUMP_MS = 200;
export const SCORE_BUMP_SCALE = 1.25;
/** The remaining moves at or below which MOVES turns red (a cue only; no rule or score depends on it). */
export const MOVES_WARN = 5;
export const SHUFFLE_NOTICE_MS = 700;
export const RESULT_DELAY_MS = 800;
/** The notice `STAGE n CLEAR!` and then the next stage's `STAGE n+1` / `GOAL x` (docs/spec/stages.md). */
export const STAGE_CLEAR_MS = 1000;
export const STAGE_START_MS = 900;
export const COUNT_UP_MS = 600;
export const BEST_BLINK_MS = 300;
export const BEST_BLINK_ALPHA = 0.2;
export const BEST_BLINK_COUNT = 3;
export const BUTTON_PRESS_SCALE = 0.97;

// ---- fonts (logical px) ----------------------------------------------------------------------------
export const FONT_HUD_VALUE = 28;
export const FONT_HUD_LABEL = 14;
export const FONT_HUD_GOAL = 20;
export const FONT_POP = 22;
export const FONT_NOTICE = 24;
export const FONT_TITLE = 36;
export const FONT_TITLE_SUB = 16;
export const FONT_HELP = 14;
export const FONT_RESULT = 18;
export const FONT_RESULT_TITLE = 28;
export const FONT_RESULT_SCORE = 40;
export const FONT_BUTTON = 18;

// ---- layout ----------------------------------------------------------------------------------------
export const HUD_H = 88;
export const HUD_GAP = 8;
export const GROUP_H = HUD_H + HUD_GAP + ROWS * CELL;
export const HUD_SIDE_MARGIN = 16;
/** The board's plate reaches this far outside the board; it never reaches past the screen edge. */
export const PANEL_PAD = 3;
export const PANEL_RADIUS = 10;
export const BUTTON_W = 180;
export const BUTTON_H = 52;

// ---- Title and its demo (docs/spec/title-demo.md) -------------------------------------------------------
export const TITLE_NAME_Y = 66;
export const TITLE_SUB_Y = 100;
/** The centre of the three help lines, the best line and START, counted up from the screen's bottom. */
export const TITLE_HELP_FROM_BOTTOM = [167, 143, 119] as const;
export const TITLE_BEST_FROM_BOTTOM = 93;
export const TITLE_BUTTON_FROM_BOTTOM = 48;
/** The mode row (STAGE / DAILY) between the demo window and the help lines (docs/spec/daily-board.md). */
export const TITLE_MODE_FROM_BOTTOM = 204;
export const TITLE_MODE_W = 108;
export const TITLE_MODE_H = 44;
export const TITLE_MODE_GAP = 12;
/** The demo window sits between these (top y, and the bottom counted up from the screen's bottom). */
export const DEMO_TOP = 116;
export const DEMO_BOTTOM_FROM_BOTTOM = 236;
export const DEMO_SIDE_MARGIN = 24;
/** The gap between the window's edge and the 8 x 8 board (each side). */
export const DEMO_PAD = 4;
export const DEMO_CELL_MIN = 20;
export const DEMO_CELL_MAX = 40;
/** Moves one demo run plays before the board is rebuilt. */
export const DEMO_MOVES_PER_RUN = 8;
export const DEMO_WAIT_MS = 1000;
/** Before a move the demo's frame rests this long on each stone it passes (the decoys, then the chosen stone). */
export const DEMO_THINK_MS = 450;
export const DEMO_DECOYS = 2;
/** A pause after the replay of a move, before the next one (also after the last move of a run). */
export const DEMO_HOLD_MS = 600;
export const DEMO_FADE_MS = 300;

export const RESULT_BUTTON_W = 156;
export const RESULT_BUTTON_GAP = 16;
export const RESULT_BUTTON_FROM_BOTTOM = 70;
export const RESULT_BLOCK_H = 200;
export const RESULT_BLOCK_GAP = 24;

/** The game directory name: the best is saved under the key `match3.best`. */
export const GAME_ID = 'match3';
