// Every number with gameplay or layout weight (docs/spec.md, parameter table).
export const BOARD_SIZE = 3;
export const WIN_SCORE = 3;
export const LINE_SCORE = 1;
/** Neighbor offsets [dx, dy] that can be swapped (either direction). */
export const SWAP_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1]];
export const FORBID_SWAP_BACK = true;
export const TURN_LIMIT = 40;

export const CPU_DELAY_MS = 600;
/** Chance to pick a random legal move instead of rating, per CPU strength. */
export const CPU_MISS_RATE_WEAK = 0.5;
export const CPU_MISS_RATE_NORMAL = 0.2;
export const CPU_MISS_RATE_STRONG = 0;
export const CPU_GAIN_WEIGHT = 10;
export const CPU_THREAT_WEIGHT = 8;
export const CPU_WIN_THREAT = 100;
/** Value of a move that decides the game. */
export const CPU_DECIDED_VALUE = 1000;

export const PLACE_START_SCALE = 1.6;
export const PIP_SIZE = 48;
export const ORB_SIZE = 40;
export const MOVE_ANIM_MS = 200;
export const CLEAR_ANIM_MS = 450;
export const CLEAR_HOLD_RATIO = 1.6;
export const RESULT_DELAY_MS = 300;

export const SCREEN_WIDTH = 540;
export const SCREEN_HEIGHT_MIN = 800;
export const SCREEN_HEIGHT_MAX = 1170;
export const CELL_SIZE = 160;
export const CPU_ROW_Y = 80;
export const PLAYER_ROW_BOTTOM = 140;
export const TURN_COUNT_BOTTOM = 40;
export const TURN_COUNT_FONT = 40;
export const LAST_FONT = 38;
export const BUTTON_WIDTH = 280;
export const BUTTON_HEIGHT = 120;

/** Horizontal positions of a score row: turn mark, score slots and LAST. */
export const MARK_X = 110;
export const PIP_FIRST_X = 230;
export const PIP_STEP = 80;
export const LAST_X = 476;
export const LAST_PULSE_SCALE = 1.15;
/** Half period of LAST and of the board frame that blinks with it. */
export const LAST_PULSE_MS = 350;
/** Outline width of an empty score slot. */
export const PIP_STROKE = 5;
/** Turn mark radius; pulsing, it must not reach the board at the smallest screen height. */
export const ACTIVE_MARK_RADIUS = 34;
export const IDLE_MARK_RADIUS = 22;
export const MARK_PULSE_SCALE = 1.2;
/** A mark is drawn with a line this wide, relative to its radius. */
export const MARK_LINE_RATIO = 0.32;

/** Title: heights of the name, the figure, the strength choice and the button, relative to the screen height. */
export const TITLE_NAME_Y = 0.21;
export const TITLE_FIGURE_Y = 0.41;
export const TITLE_LEVEL_Y = 0.56;
export const TITLE_START_Y = 0.75;
export const TITLE_FONT = 72;
/** Radius and spacing of the circles in the figure that shows the goal. */
export const FIGURE_RADIUS = 38;
export const FIGURE_GAP = 110;
/** Title: the four choices (three CPU strengths and two players), side by side (each a tap target of at least 44px at the smallest view). */
export const TITLE_OPTION_WIDTH = 120;
export const TITLE_OPTION_HEIGHT = 120;
export const TITLE_OPTION_GAP = 16;
export const TITLE_OPTION_MARK_RADIUS = 26;
export const TITLE_OPTION_PIP_SIZE = 16;
export const TITLE_OPTION_PIP_GAP = 22;
export const RESULT_MARK_RADIUS = 70;
/** Distance between the two marks of a draw. */
export const RESULT_MARK_GAP = 180;
/** Result: heights of the marks, the label and the button, relative to the screen height. */
export const RESULT_MARKS_Y = 0.3;
export const RESULT_LABEL_Y = 0.5;
export const RESULT_RETRY_Y = 0.68;
export const RESULT_TITLE_Y = 0.86;
export const RESULT_LABEL_FONT = 80;

/** Stones of a completed line flash and shrink for this long, ending when they are removed. */
export const VANISH_MS = 270;
/** A score slot that gets filled starts this big and settles in PIP_POP_MS. */
export const PIP_POP_SCALE = 1.4;
export const PIP_POP_MS = 200;
/** Height of the hand-shaped hint finger. */
export const FINGER_SIZE = 110;
/** Mark between the two stones that may not be swapped back, and their shake on a try. */
export const BAN_RADIUS = 24;
export const SHAKE_PX = 10;
export const SHAKE_MS = 200;
/** Board frame during the last reply; it must fit in the margin around a tile. */
export const LAST_FRAME_WIDTH = 5;
/** Space around each tile inside its cell. */
export const TILE_MARGIN = 5;
/** Colored band behind the score row of the side to move. */
export const TURN_BAND_HEIGHT = 100;
export const TURN_BAND_ALPHA = 0.18;
/** Bar of the remaining turns under the move count. */
export const TURN_BAR_WIDTH = 240;
export const TURN_BAR_HEIGHT = 8;
export const TURN_BAR_BOTTOM = 10;
/** Start reveal: the first side's mark shown large before every game starts. */
export const START_REVEAL_MS = 1000;
export const START_REVEAL_RADIUS = 110;
export const START_REVEAL_PULSE_SCALE = 1.1;
export const START_REVEAL_PULSE_MS = 250;
/** The next game's first side shown beside RETRY. */
export const RESULT_NEXT_MARK_RADIUS = 44;
export const RESULT_NEXT_GAP = 20;
