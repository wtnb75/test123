// ゲームの定数
export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 720;

// Screen-size arithmetic and the rotate notice (docs/spec.md 画面の大きさと回転の案内)
export const ROTATE_PROMPT_SCALE = 0.7;
export const PROMPT_REAL_FONT_SIZE = 18;
// Full-width glyphs are 1 em wide, so 6 characters fit 480 px at 72 px (6 x 72 = 432).
export const PROMPT_MAX_FONT_SIZE = 72;
// HUD and controller label sizes, in logical px (AGENTS.md 4.6 real-size floors)
export const HUD_FONT_PX = 20;
export const BOMB_LABEL_FONT_PX = 16;

export const PLAYER_RADIUS = 12;
export const PLAYER_SPEED = 280;
export const BULLET_BASE_SPEED = 180;
export const BULLET_RADIUS = 5;
export const ENEMY_RADIUS = 14;
export const MINE_RADIUS = 12;
export const MINE_EXPLODE_RADIUS = 120;
export const MINE_TIMEOUT_SEC = 10;
export const MINE_BLINK_SEC = 3;
export const MINE_PLACE_GRACE_SEC = 0.5;
// A thrown mine lands this far above the player (after MINE_THROW_SEC in the air) and becomes a mine there
export const MINE_THROW_DISTANCE = 140;
export const MINE_THROW_SEC = 0.3;
export const MINE_INITIAL_COUNT = 3;
export const MINE_CHAIN_RADIUS_MULTIPLIER = 1.5;
export const SCORE_MULTIPLIER = 10;
// Points for what a mine explosion removes, multiplied by (1 + chain count)
export const KILL_SCORE_ENEMY = 50;
export const KILL_SCORE_BULLET = 5;

// Auto-pause (docs/spec/pause.md): longest frame the game advances by, and the veil's opacity.
export const MAX_DT = 0.05;
export const PAUSE_DIM_ALPHA = 0.6;

// Spiral bullets (docs/spec.md 渦巻き弾): one burst of shots, each turned a little from the last
export const SPIRAL_SHOT_COUNT = 8;
export const SPIRAL_SHOT_INTERVAL_SEC = 0.12;
export const SPIRAL_ANGLE_STEP = Math.PI / 10;

// Presentation only (no effect on hit tests)
// A thrown mine bows sideways (toward the middle of the screen) by this share of its throw distance, up to the cap
export const MINE_THROW_ARC_RATIO = 0.2;
export const MINE_THROW_ARC_MAX = 30;
export const MINE_RIPPLE_START_RADIUS = 12;
export const MINE_RIPPLE_END_RADIUS = 30;
export const MINE_RIPPLE_SEC = 0.3;
export const MINE_RIPPLE_ALPHA = 0.8;
export const BULLET_VISUAL_RADIUS_MAX = 6;
export const BULLET_TAIL_LENGTH = 14;
// The "+N" popup of an explosion's points
export const KILL_POPUP_FONT_PX = 34;
export const KILL_POPUP_MS = 700;
export const KILL_POPUP_RISE = 30;
export const KILL_POPUP_OFFSET_Y = 30;
export const KILL_POPUP_HALF_WIDTH = 60;
export const KILL_POPUP_LINE = 38;
// Clear of the 4-row HUD (bottom ~114) even after the popup rises KILL_POPUP_RISE
export const KILL_POPUP_MIN_Y = 170;
export const KILL_POPUP_MARGIN_BOTTOM = 20;

// Backdrop (retro look). Colours are per difficulty stage 1–6.
export const BG_COLORS = [0x0a0a1a, 0x100a1e, 0x160a22, 0x1c0a26, 0x220a2a, 0x280a2e];
export const BG_STAR_COUNT = 40;
export const BG_STAR_SPEED_MIN = 30;
export const BG_STAR_SPEED_MAX = 60;
export const BG_SCANLINE_GAP = 4;
export const BG_SCANLINE_ALPHA = 0.06;

export const FORMATION_INTERVAL_EARLY_SEC = 4;
export const FORMATION_INTERVAL_SEC = 6;
export const ENEMY_SPEED = 80;

// Formation shapes added after the row and the V (docs/spec/formations.md)
export const FORMATION_SPACING = 52;
export const FORMATION_START_Y = -20;
export const DIAGONAL_SPEED_X = 40;
export const DIAGONAL_STEP_X = (FORMATION_SPACING * DIAGONAL_SPEED_X) / ENEMY_SPEED;
export const WAVE_AMPLITUDE = 40;
export const WAVE_FREQ_HZ = 0.5;
export const WAVE_PHASE_STEP = Math.PI / 3;
export const SIEGE_SPEED_X = 60;
export const SIEGE_MARGIN_X = 20;
export const SIEGE_STEP_Y = FORMATION_SPACING;

// Solo enemies (rush / stop-and-fire), added on top of the formations
export const SOLO_ENEMY_START_SEC = 30;
export const SOLO_ENEMY_INTERVAL_SEC = 12;
export const RUSH_SPEED = 160;
export const SOLO_STOP_Y = GAME_HEIGHT / 4;
export const SOLO_STOP_SEC = 3;

// Tough enemy (docs/spec/enemy-kinds.md): durability 2, appears from 60 s at most once at a time
export const TOUGH_ENEMY_START_SEC = 60;
export const TOUGH_ENEMY_INTERVAL_SEC = 20;
export const TOUGH_ENEMY_HP = 2;
export const KILL_SCORE_TOUGH = 150;

// Items (docs/spec/power-ups.md): dropped by enemies a mine explosion removes; a mine +1, a barrier and a blast boost
export const ITEM_DROP_RATE = 0.3;
// Each of the 3 kinds takes one equal third of the kind roll (r < 1/3 barrier, r < 2/3 mine +1, else blast boost)
export const ITEM_KIND_RATE = 1 / 3;
export const ITEM_FALL_SPEED = 60;
export const ITEM_RADIUS = 10;
export const ITEM_OFFSCREEN_MARGIN = 20;
export const MINE_ITEM_MAX = 5;
export const BARRIER_BREAK_SEC = 1.0;
// Blast boost: 10 s after pickup the blast radius is 1.5x (docs/spec/power-ups.md 爆風の拡大)
export const BLAST_ITEM_SEC = 10;
export const BLAST_RADIUS_MULTIPLIER = 1.5;
// Presentation only
export const BARRIER_RING_MARGIN = 6;
export const BARRIER_BLINK_SEC = 0.1;
