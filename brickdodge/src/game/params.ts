// Every number with gameplay weight (docs/spec.md parameter table).
export const SCREEN_WIDTH = 540;
export const SCREEN_HEIGHT_MIN = 960;
export const SCREEN_HEIGHT_MAX = 1170;

export const COLS = 10;
export const ROWS = 8;
export const BLOCK_W = 54;
export const BLOCK_H = 28;
export const BLOCK_TOP = 660;
export const BLOCK_BOTTOM = BLOCK_TOP + ROWS * BLOCK_H;

export const PLAYER_W = 24;
export const PLAYER_H = 36;
export const MOVE_SPEED = 220;
export const JUMP_VELOCITY = 490;
export const GRAVITY = 1800;

export const BALL_RADIUS = 9;
export const BALL_SPEED_GAIN = 3;
export const BALL_SPEED_MAX = 480;
export const BALL_ADD_EVERY = 20;
export const BALL_MAX = 5;
export const MIN_VERTICAL_RATIO = 0.35;
export const MIN_HORIZONTAL_RATIO = 0.15;
export const RESPAWN_DELAY = 1;

export const PADDLE_Y = 100;
export const PADDLE_WIDTH = 96;
export const PADDLE_HEIGHT = 14;
export const PADDLE_SPEED = 360;
export const MAX_BOUNCE_ANGLE = Math.PI / 3;
export const LAUNCH_OFFSET = 14;

export const STOMP_TOLERANCE = 6;
export const STOMP_BOUNCE = 400;
export const STEP_OVER_RANGE = 90;

/** Points for every whole second survived, each step-over, each stomped ball and each stage escaped. */
export const SURVIVAL_POINTS = 10;
export const STEP_OVER_POINTS = 100;
export const STOMP_POINTS = 50;
export const ESCAPE_POINTS = 1000;

export const DRAG_DEAD_ZONE = 16;
export const ANCHOR_REACH = 24;
export const SWIPE_UP = 50;
export const TAP_MS = 220;
export const JUMP_BUFFER = 0.12;
export const POPUP_MS = 700;
export const POPUP_RISE = 60;
export const POPUP_STACK = 44;

export const FIXED_STEP = 1 / 120;
export const MAX_FRAME = 0.1;


/** Effects (presentation only). Times are in ms unless noted. */
export const POPUP_OFFSET = 90;
/** Seconds between a miss and its result panel. */
export const MISS_RESULT_DELAY = 0.4;
export const MISS_SHAKE_MS = 200;
export const MISS_SHAKE_INTENSITY = 0.008;
export const STOMP_SHAKE_MS = 80;
export const STOMP_SHAKE_INTENSITY = 0.004;
/** Overdraw past the screen edges, more than the largest shake offset. */
export const SHAKE_MARGIN = 8;
export const STOMP_RING_MS = 200;
export const STOMP_RING_START_RADIUS = 9;
export const STOMP_RING_RADIUS = 24;
export const SHARD_MS = 400;
export const SHARD_COUNT = 6;
export const SHARD_MAX = 60;
export const SHARD_SIZE = 6;
export const STAGE_BANNER_MS = 1200;

/** The Title's small moving figure (docs/spec.md "Title"): one act each, in ms. */
export const FIGURE_ACT_MS = 2200;

/** First-operation guide of a new stage 1 play (docs/spec.md "Game"): drag left/right, then tap to jump. */
export const GUIDE_Y = 552;
export const GUIDE_DRAG_MS = 1200;
export const GUIDE_TAP_MS = 1200;
export const GUIDE_SHOW_MS = 6000;
export const GUIDE_FADE_MS = 600;
export const GUIDE_SLIDE_HALF = 44;
export const GUIDE_TRACK_HALF = 86;
export const GUIDE_RING_MIN = 22;
export const GUIDE_RING_MAX = 46;
export const GUIDE_FINGER_SIZE = 14;
export const GUIDE_FINGER_RING = 24;
export const GUIDE_ARROW_OFFSET = 54;
export const GUIDE_ARROW_LIFT = 8;
export const GUIDE_ARROW_HEAD = 14;
