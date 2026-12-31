// Every number with gameplay weight lives here (docs/spec.md "パラメータ表").

// Screen
export const SCREEN_WIDTH = 360;
export const SCREEN_HEIGHT_MIN = 240;
export const SCREEN_HEIGHT_MAX = 800;
export const ROTATE_PROMPT_SCALE = 0.875;
/** The rotate notice's icon (logical px): a portrait phone with a turning arrow around it. */
export const ROTATE_ICON = {
    phoneWidth: 54,
    phoneHeight: 92,
    phoneRadius: 10,
    stroke: 4,
    arrowRadius: 62,
    arrowHead: 16,
} as const;
/** Render scale k: the canvas has (SCREEN_WIDTH x k) by (H x k) real pixels. */
export const RENDER_SCALE_MAX = 4;
export const RENDER_PIXELS_MAX = 3_000_000;
/** Logical px added under every text so descenders (g j p y) are never clipped. */
export const TEXT_PAD_BOTTOM = 6;

// Run
export const LIVES = 3;
/** A clear that brings the combo to a multiple of this books a gold word (the next one to spawn). */
export const GOLD_COMBO_INTERVAL = 10;
/** Lives a typed-out gold word gives back (never above LIVES). */
export const GOLD_HEAL = 1;
export const WORD_MIN_LEN = 3;
export const WORD_MAX_LEN = 8;
export const WORD_MAX_LEN_START = 4;
export const WORD_LEN_UP_SEC = 20;
export const MAX_ON_SCREEN = 6;
export const FIRST_SPAWN_SEC = 0.4;
export const SPAWN_START_SEC = 2.4;
export const SPAWN_MIN_SEC = 0.8;
/** Floor of the spawn interval from LATE_RAMP_END on (late-game pressure). */
export const SPAWN_MIN_SEC_LATE = 0.6;
export const SPAWN_DECAY_PER_SEC = 0.02;
export const SPAWN_GAP = 4;
/** Pause after a board wipe (a word landed with lives left) before the next word spawns. */
export const WIPE_PAUSE_SEC = 1.2;
/** Fall speeds are fractions of the fall distance per second, so every screen height gives the same pace. */
export const FALL_SPEED_START = 0.084;
export const FALL_SPEED_RAMP = 0.0014;
export const FALL_SPEED_MAX = 0.28;
/** Fall speed cap from LATE_RAMP_END on (late-game pressure). */
export const FALL_SPEED_MAX_LATE = 0.4;
/** The cap and the floor move linearly between these times (seconds) toward their late values. */
export const LATE_RAMP_START = 140;
export const LATE_RAMP_END = 300;
export const DT_MAX_SEC = 0.1;

// Score
export const SCORE_PER_CHAR = 10;
export const COMBO_STEP = 0.1;
export const COMBO_MULT_CAP = 3;

// Timing and effects
export const RESULT_DELAY = 0.8; // seconds
export const MISS_SHAKE_MS = 80;
export const MISS_SHAKE_INTENSITY = 0.004;
export const FLOOR_SHAKE_MS = 150;
export const FLOOR_SHAKE_INTENSITY = 0.01;
export const CLEAR_POP_MS = 150;
export const CLEAR_POP_SCALE = 1.3;
export const SCORE_POP_MS = 500;
export const SCORE_POP_RISE = 40;
export const LAND_FLASH_MS = 250;
export const FLOOR_GLOW_MS = 250;
export const HEART_LOSE_MS = 300;
export const WIPE_FADE_MS = 250;
export const WIPE_SHRINK_SCALE = 0.6;
/** The stage banner (LEVEL n) lasts this long, fading to 0. */
export const STAGE_BANNER_MS = 1200;
export const LOCK_BAND_ALPHA = 0.15;
export const LOCK_PAD_X = 4;
export const GOLD_FRAME_WIDTH = 2;
export const GOLD_FRAME_ALPHA = 0.18;
/** Typed characters are read from the hidden input's value; past this length it is emptied. */
export const INPUT_MAX_LENGTH = 24;

// Input trace (docs/spec.md "操作仕様"): recorded only with ?trace=1.
/** Newest entries kept in page memory; older ones go first. */
export const TRACE_MAX = 200;
/** Width of the three Result buttons when COPY LOG is shown (3 x 104 + 2 x 8 = 328 <= 360). */
export const TRACE_BUTTON_W = 104;
export const TRACE_BUTTON_GAP = 8;

// Words
export const MARGIN = 8;
export const CHAR_W = 13;
export const WORD_H = 26;

// Fonts (logical px)
export const FONT_WORD = 22;
export const FONT_HUD = 18;
export const FONT_COMBO = 16;
export const FONT_STAGE = 18;
export const FONT_TITLE = 36;
export const FONT_RESULT_TITLE = 28;
export const FONT_RESULT_SCORE = 24;
export const FONT_RESULT = 16;
export const FONT_BUTTON = 18;
export const FONT_POP = 18;

// Layout
export const HUD_Y = 4;
export const COMBO_Y = 34;
export const FIELD_TOP = 48;
export const FLOOR_FROM_BOTTOM = 30;
export const BUTTON_W = 180;
export const BUTTON_H = 52;
export const BUTTON_FROM_BOTTOM = 44;
export const RESULT_BUTTON_W = 156;
export const RESULT_BUTTON_GAP = 16;
export const TITLE_NAME_MIN_Y = 43;

// First-operation guide of a new Game: a pulsing ring on the lowest word and a keycap with its first letter.
export const GUIDE_SHOW_MS = 6000;
export const GUIDE_PULSE_MS = 1200;
export const GUIDE_ALPHA_MIN = 0.4;
export const GUIDE_RING_PAD = 2;
export const GUIDE_KEY_W = 34;
export const GUIDE_KEY_H = 30;
export const GUIDE_KEY_GAP = 6;
export const GUIDE_KEY_FONT = 18;
export const GUIDE_KEY_PRESS = 2;

// Title demo (docs/spec/title-demo.md): a compact field on the left, hearts and keycap on the right.
export const DEMO_SIDE_W = 88;
export const DEMO_HEART_FONT = 16;
export const DEMO_HEART_STEP = 16;
export const DEMO_HEART_Y_OFFSET = 12;
export const DEMO_KEY_W = 52;
export const DEMO_KEY_H = 36;
export const DEMO_KEY_BOTTOM_PAD = 8;
export const DEMO_KEY_FONT = 22;
export const DEMO_FIELD_TOP_PAD = 2;
export const DEMO_POP_RISE = 24;
export const DEMO_HEART_GAIN_MS = 200;
