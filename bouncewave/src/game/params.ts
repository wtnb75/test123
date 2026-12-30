// Every number with gameplay weight (docs/spec.md "Parameters"), under the table's names.

export const SCREEN_WIDTH = 540;
export const SCREEN_HEIGHT_MIN = 756;
export const SCREEN_HEIGHT_MAX = 1170;
export const ROTATE_PROMPT_SCALE = 0.54;
/**
 * The rotate notice's icon, in logical px: a phone outline with a turning arrow around it. The notice shows
 * only when the FIT scale is below ROTATE_PROMPT_SCALE (iPhone SE landscape: 0.41), so the sizes are chosen
 * to stay readable on the smallest logical screen (SCREEN_WIDTH x SCREEN_HEIGHT_MIN) and on a SE in landscape.
 */
export const ROTATE_ICON = {
    phoneWidth: 140,
    phoneHeight: 250,
    phoneRadius: 24,
    stroke: 12,
    arrowRadius: 190,
    arrowHead: 36,
} as const;

export const PADDLE_WIDTH = 110;
export const PADDLE_HEIGHT = 16;
export const PADDLE_BOTTOM_MARGIN = 100;
export const PADDLE_KEY_SPEED = 720; // px/s
export const PADDLE_MAX_ANGLE = 60; // degrees from straight up

export const BALL_RADIUS = 9;
export const ENEMY_BALL_SPEED = 240; // px/s
export const ENEMY_BALL_SPREAD = 20; // degrees from straight down
export const ENEMY_BALL_MAX = 3; // enemy balls in play at once, all waves (own balls do not count)
export const MY_BALL_SPEED = 460; // px/s

export const ENEMY_COLS = 6;
export const ENEMY_ROWS_BASE = 3;
export const ENEMY_ROWS_EVERY_WAVES = 2;
export const ENEMY_ROWS_MAX = 6;
export const ENEMY_WIDTH = 56;
export const ENEMY_HEIGHT = 30;
export const ENEMY_GAP = 14;
export const FIELD_TOP = 64; // the top wall, just below the HUD row
export const FRAME_WIDTH = 8; // px, the visible walls
export const FIELD_LEFT = FRAME_WIDTH; // inner face of the left wall
export const FIELD_RIGHT = SCREEN_WIDTH - FRAME_WIDTH; // inner face of the right wall
export const FORMATION_TOP = 130;
export const FORMATION_SPEED = 50; // px/s with every enemy alive
export const FORMATION_SPEEDUP = 2; // up to (1 + this) x as the formation empties
export const FORMATION_TURNS_TO_INVADE = 25; // turns until an untouched formation reaches the danger line
export const DANGER_MARGIN = 80; // danger line height above the paddle centre (px)

// Obstacles (docs/spec/obstacles.md).
export const OBSTACLE_FIRST_WAVE = 3; // first wave that places blocks
export const OBSTACLE_WIDTH = 56; // px
export const OBSTACLE_HEIGHT = 14; // px
export const OBSTACLE_OFFSET_X = 90; // each block's centre is this far left/right of the screen centre (x 180 and 360)

// Items (docs/spec/items.md).
export const ITEM_DROP_CHANCE = 0.1; // share of defeated enemies that drop an item
export const ITEM_LIFE_SHARE = 0.5; // share of drops that are life +1 (the rest widen the paddle)
export const ITEM_FALL_SPEED = 160; // px/s
export const ITEM_SIZE = 24; // px, the square badge (the catch box is half of this each way)
export const ITEM_WIDE_DURATION = 8; // s the paddle stays wide
export const ITEM_WIDE_EXTRA = 60; // px added to the paddle width while wide

export const FIRE_INTERVAL_BASE = 1.2; // s
export const FIRE_INTERVAL_DECAY = 0.85;
export const FIRE_INTERVAL_MIN = 0.45; // s

// Enemy kinds (docs/spec/enemy-kinds.md).
/** Own-ball hits to bring a small fry down, and whether its shots aim at the paddle. */
export const ENEMY_KINDS = {
    normal: { hits: 1, aimed: false },
    tough: { hits: 2, aimed: false },
    sniper: { hits: 1, aimed: true },
} as const;
/** Share of tough and sniper enemies among the small fry from `wave` on (the last matching row applies). */
export const WAVE_MIX = [
    { wave: 1, tough: 0, sniper: 0 },
    { wave: 2, tough: 0.2, sniper: 0.1 },
    { wave: 3, tough: 0.25, sniper: 0.15 },
    { wave: 5, tough: 0.35, sniper: 0.2 },
] as const;
export const SNIPER_SHOT_SPEED = 300; // px/s
export const SNIPER_SPREAD = 4; // degrees either side of the paddle
export const SNIPER_MAX_ANGLE = 45; // degrees from straight down

// Boss and reviving small fry (docs/spec/boss-target.md).
export const BOSS_HP = 3; // own-ball hits to bring the boss down
export const SCORE_PER_BOSS = 100; // x wave x tier
export const RESPAWN_DELAY = 6; // s until a fallen small fry returns to its cell
export const RESPAWN_WARN = 1.0; // s before the return when its ghost appears
export const GHOST_ALPHA_FROM = 0.15;
export const GHOST_ALPHA_TO = 0.5;
export const RESPAWN_POP_DURATION = 0.2; // s
export const RESPAWN_POP_FROM = 0.4;

export const LIVES = 3;
export const SCORE_PER_ENEMY = 10;
export const WAVE_DELAY = 1.0; // s
export const RESULT_DELAY = 0.8; // s
export const MAX_FRAME_DT = 0.05; // s

export const SHAKE_DURATION = 150; // ms
export const SHAKE_INTENSITY = 0.01;

export const TITLE_FONT_SIZE = 48;
export const HUD_FONT_SIZE = 26;
// Effects and UI (docs/spec.md "Effects and UI").
export const HINT_TIMEOUT = 3.0; // s
export const HINT_FADE = 0.3; // s
export const HINT_PULSE_PERIOD = 0.9; // s, one pulse of the start guide
// Start guide (the finger and the two arrows under the paddle).
export const GUIDE_ARROW_REACH = 150; // px from the paddle centre to each arrow
export const GUIDE_ARROW_SLIDE = 14; // px each arrow moves outward on the pulse
export const GUIDE_FINGER_SIZE = 64; // px, the pointing hand
export const KILL_FLASH_DURATION = 0.2; // s
export const KILL_FLASH_SCALE = 1.5;
export const COMBO_MAX_TIER = 4; // own-ball tier cap; a kill scores SCORE_PER_ENEMY x wave x tier
// Aim line (docs/spec/aim-line.md)
export const AIM_MAX_BOUNCES = 4; // wall bounces the aim line follows
export const AIM_LINE_WIDTH = 2; // px
export const AIM_DASH = 8; // px
export const AIM_GAP = 8; // px
export const AIM_LINE_ALPHA = 0.55;
export const SCORE_POP_DURATION = 0.9; // s
export const SCORE_POP_RISE = 48; // px
export const SCORE_POP_FONT_SIZE = 28; // logical px at tier 1
export const SCORE_POP_TIER_STEP = 4; // px added per tier above 1
export const SCORE_POP_STROKE = 4; // px outline
export const SCORE_BUMP_SCALE = 1.3; // HUD SCORE scale right after a kill
export const SCORE_BUMP_DURATION = 0.25; // s back to 1.0
export const CATCH_FLASH_DURATION = 0.1; // s
export const CATCH_RING_DURATION = 0.2; // s
export const CATCH_RING_RADIUS = 24; // px
export const DAMAGE_FLASH_ALPHA = 0.25;
export const DAMAGE_FLASH_DURATION = 0.15; // s
export const LIFE_BLINK_INTERVAL = 0.1; // s
export const LIFE_BLINK_DURATION = 0.4; // s
export const WAVE_TEXT_POP_DURATION = 0.25; // s
export const WAVE_TEXT_POP_FROM = 0.6;
export const SCENE_FADE_DURATION = 0.2; // s

// Title demo (docs/spec/title-demo.md "Parameters").
export const DEMO_RUN_MS = 24000; // length of one demo run, until the window starts fading
export const DEMO_FADE_MS = 300; // the window fading out / in
export const DEMO_FIELD_HEIGHT = 630; // logical height of the demo's Run
export const DEMO_CROP_TOP = FIELD_TOP - FRAME_WIDTH; // the window shows the Run from here down (the top wall's upper edge)
export const DEMO_VIEW_HEIGHT = DEMO_FIELD_HEIGHT - DEMO_CROP_TOP; // Run height the window shows
export const DEMO_MAX_WIDTH = 500; // widest the demo window gets (logical px)
export const DEMO_TOP = 112; // top of the band the window sits in
export const TITLE_NAME_Y = 70; // game name centre y while the window shows
export const TITLE_BEST_HALF_HEIGHT = 15; // half the height of the best-score text
export const TITLE_BEST_GAP = 40; // START button top to the best-score centre
export const DEMO_BEST_GAP = 16; // window bottom to the best-score text top
export const DEMO_MIN_SCALE = 0.3; // below this window scale the window is not shown
export const DEMO_BORDER = 2; // window frame thickness (logical px), outside the content
export const DEMO_PADDLE_SPEED = 1400; // px/s while a ball is coming down
export const DEMO_IDLE_SPEED = 150; // px/s while none is

export const BUTTON_WIDTH = 220;
export const BUTTON_HEIGHT = 84;

// Auto-pause (docs/spec/pause.md): presentation only, no rule reads this.
export const PAUSE_DIM_ALPHA = 0.6;
export const PAUSE_TITLE_FONT_SIZE = 40;
/** Centres of the two texts, from the middle of the screen. */
export const PAUSE_TITLE_OFFSET_Y = -30;
export const PAUSE_HINT_OFFSET_Y = 20;
export const PAUSE_ICON_RADIUS = 30; // px, the play icon under PAUSE

/** Highest wave the dev stage selection accepts (the game itself has no last wave). */
export const DEV_MAX_WAVE = 99;
