// Game parameters. The names match the parameter table in docs/spec.md.
export const SCREEN_WIDTH = 540;
export const SCREEN_HEIGHT_MIN = 720;
export const SCREEN_HEIGHT_MAX = 1170;
export const ROTATE_PROMPT_SCALE = 0.6;
export const BOARD_SIZES = [4, 6, 8] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];
export const DEFAULT_BOARD_SIZE: BoardSize = 8;
/** The CPU strengths in the order they are shown on the Title. */
export const CPU_LEVELS = ['weak', 'normal', 'strong'] as const;
export type CpuLevel = (typeof CPU_LEVELS)[number];
export const DEFAULT_CPU_LEVEL: CpuLevel = 'normal';
/** The two-player choice at the end of the Title's opponent row. */
export const TWO_PLAYERS = 'two';
/** The Title opponent row, in order: the three CPU strengths and two people. */
export const OPPONENT_CHOICES = [...CPU_LEVELS, TWO_PLAYERS] as const;
export type OpponentChoice = (typeof OPPONENT_CHOICES)[number];
/** With this chance the weak CPU picks any legal move instead of the scored one. */
export const CPU_WEAK_RANDOM_RATE = 0.5;
/** The 8x8 side and cell size: the board's pixel square stays 512 for every size. */
export const BOARD_SIZE = 8;
export const CELL_SIZE = 64;
export const BOARD_OFFSET = 26;
export const CPU_DELAY_MS = 600;
export const MOVE_MS = 250;
export const FLIP_MS = 250;
export const CORNER_BONUS = 8;
export const PULSE_MS = 500;
export const FINGER_MS = 700;
export const FINGER_REPEAT_DELAY_MS = 300;
export const PASS_HOLD_MS = 600;
export const PASS_FADE_MS = 300;
export const STONE_POP_MS = 150;
export const COUNT_BUMP_MS = 200;
export const RESULT_FADE_MS = 300;
export const TITLE_SWAP_PERIOD_MS = 1500;
export const RETRY_KEY_GUARD_MS = 400;
