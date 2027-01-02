// Every number with gameplay weight (docs/spec.md "パラメータ表"). Tune here, not in the logic.

// Screen
export const SCREEN_WIDTH = 360;
export const SCREEN_HEIGHT_MIN = 520;
export const SCREEN_HEIGHT_MAX = 780;
export const ROTATE_PROMPT_SCALE = 0.875;
export const PROMPT_REAL_FONT_SIZE = 18;
export const PROMPT_MAX_FONT_SIZE = 53;
export const START_Y_RATIO = 0.5;
export const DT_MAX = 1 / 30;
// Fixed physics step: a frame's dt is split into these and the rest carries over to the next frame.
export const FIXED_DT = 1 / 120;

// Player
export const PLAYER_W = 20;
export const PLAYER_H = 28;
export const MOVE_SPEED = 190;
export const GRAVITY = 1500;
export const JUMP_SPEED = 560;
export const MAX_FALL = 900;

// Platforms
export const PLATFORM_W = 80;
export const PLATFORM_H = 10;
export const PLATFORM_LIFE = 3.0;
export const PLATFORM_MIN_ALPHA = 0.3;
export const MAX_PLATFORMS = 2;
export const JUMP_LOCK = 0.3;

// Goal and scroll
export const GOAL_METERS = 200;
export const GOAL_VIEW_MARGIN = 170;
export const GOAL_H = 14;
export const PX_PER_METER = 10;
export const SCROLL_BASE = 32;
export const SCROLL_PER_METER = 0.05;
export const SCROLL_MAX = 45;

// Bullets
export const BULLET_R = 7;
export const BULLET_SPEED_BASE = 200;
export const BULLET_SPEED_PER_METER = 0.8;
export const BULLET_SPEED_MAX = 380;
export const WARN_TIME = 0.8;
export const FIRST_SPAWN_DELAY = 1.0;
export const SPAWN_INTERVAL_BASE = 1.2;
export const SPAWN_INTERVAL_PER_METER = 0.004;
export const SPAWN_INTERVAL_MIN = 0.45;
export const DOUBLE_SPAWN_METERS = 90;
export const DIAGONAL_START_METERS = 8;
export const DIAGONAL_CHANCE_BASE = 0.25;
export const DIAGONAL_CHANCE_PER_METER = 0.003;
export const DIAGONAL_CHANCE_MAX = 0.65;
export const BULLET_VX = 110;
export const BULLET_X_MARGIN = 14;
export const BULLET_OFFSCREEN = 20;
export const WARN_Y = 44;
export const WARN_HALF_W = 9;
export const WARN_BACK = 9;
export const WARN_TIP = 11;
// Homing bullets (docs/spec/homing.md)
export const HOMING_START_METERS = 141;
export const HOMING_CHANCE = 0.1;
export const HOMING_TURN_SEC = 0.4;
export const HOMING_TURN_RATE = 2.5;
export const WARN_HOMING_R = 9;
export const HOMING_CORE_R = 3;
// Wobbling and speed-changing bullets (docs/spec/bullet-motion.md)
export const WOBBLE_CHANCE = 0.2;
export const WOBBLE_AMPLITUDE = 30;
export const WOBBLE_PERIOD = 1.2;
export const STOP_CHANCE = 0.15;
export const STOP_FROM_TOP = 0.35;
export const STOP_TIME = 0.3;
export const STOP_SPEED_MULT = 1.5;
export const WARN_WOBBLE_R = 9;
export const WARN_STOP_R = 9;

// Modes (docs/spec/endless.md): normal stages, or the goal-less endless mode that reuses stage 3.
export type GameMode = 'stage' | 'endless';
export const ENDLESS_MODE: GameMode = 'endless';

// Stages (docs/spec/stages.md): only what differs between them; everything else is shared.
export interface StageDef {
    number: number;
    goalMeters: number;
    spawnIntervalBase: number;
    spawnIntervalMin: number;
    doubleSpawnMeters: number;
    diagonalChanceBase: number;
    diagonalChanceMax: number;
    wobbleChance: number;
    stopChance: number;
}

export const STAGES: readonly StageDef[] = [
    {
        number: 1,
        goalMeters: GOAL_METERS,
        spawnIntervalBase: SPAWN_INTERVAL_BASE,
        spawnIntervalMin: SPAWN_INTERVAL_MIN,
        doubleSpawnMeters: DOUBLE_SPAWN_METERS,
        diagonalChanceBase: DIAGONAL_CHANCE_BASE,
        diagonalChanceMax: DIAGONAL_CHANCE_MAX,
        wobbleChance: 0,
        stopChance: 0,
    },
    {
        number: 2,
        goalMeters: 220,
        spawnIntervalBase: 1.1,
        spawnIntervalMin: 0.45,
        doubleSpawnMeters: 80,
        diagonalChanceBase: 0.35,
        diagonalChanceMax: 0.7,
        wobbleChance: WOBBLE_CHANCE,
        stopChance: 0,
    },
    {
        number: 3,
        goalMeters: 240,
        spawnIntervalBase: 1.0,
        spawnIntervalMin: 0.42,
        doubleSpawnMeters: 70,
        diagonalChanceBase: 0.45,
        diagonalChanceMax: 0.75,
        wobbleChance: WOBBLE_CHANCE,
        stopChance: STOP_CHANCE,
    },
];

// Solid walls (docs/spec/stages.md "壁"): fixed rectangles for stages 2 and 3, no walls on stage 1.
export const WALL_H = 20;

export interface WallDef {
    /** Height (m) of the wall's top surface above the start. */
    topMeters: number;
    /** Left edge x (logical px). */
    x: number;
    /** Width (logical px). */
    w: number;
}

export const STAGE_WALLS: Readonly<Record<number, readonly WallDef[]>> = {
    2: [
        { topMeters: 55, x: 0, w: 210 },
        { topMeters: 135, x: 150, w: 210 },
    ],
    3: [
        { topMeters: 45, x: 0, w: 250 },
        { topMeters: 105, x: 110, w: 250 },
        { topMeters: 165, x: 110, w: 140 },
    ],
};

// Hazards (docs/spec/stages.md "トゲと横切る敵"): fixed spikes on stages 2 and 3, patrolling enemies on stage 3.
export const SPIKE_W = 32;
export const SPIKE_H = 20;
export const ENEMY_W = 26;
export const ENEMY_H = 22;

export interface SpikeDef {
    /** Height (m) of the spike's top edge above the start. */
    topMeters: number;
    /** Left edge x (logical px). */
    x: number;
}

export interface EnemyDef {
    /** Height (m) of the enemy's top edge above the start. */
    topMeters: number;
    /** Initial centre x (logical px). */
    x: number;
    /** Initial direction: -1 left, +1 right. */
    dir: -1 | 1;
    /** Horizontal speed (logical px/s). */
    speed: number;
}

export const STAGE_SPIKES: Readonly<Record<number, readonly SpikeDef[]>> = {
    2: [
        { topMeters: 57, x: 130 },
        { topMeters: 100, x: 170 },
        { topMeters: 137, x: 240 },
    ],
    3: [
        { topMeters: 47, x: 90 },
        { topMeters: 120, x: 140 },
        { topMeters: 167, x: 150 },
    ],
};

export const STAGE_ENEMIES: Readonly<Record<number, readonly EnemyDef[]>> = {
    3: [
        { topMeters: 70, x: 80, dir: 1, speed: 60 },
        { topMeters: 130, x: 280, dir: -1, speed: 75 },
        { topMeters: 200, x: 180, dir: 1, speed: 90 },
    ],
};

// Items (docs/spec/items.md): life recovery and barrier, fixed slots on stages 2 and 3 only, no rng.
export type ItemKind = 'heal' | 'barrier';

export interface ItemDef {
    /** Height (m) of the item's centre above the start. */
    topMeters: number;
    /** Centre x (logical px). */
    x: number;
    kind: ItemKind;
}

export const ITEM_R = 10;
export const ITEM_X_MARGIN = 20;
export const ITEM_OFFSCREEN = 20;
export const BARRIER_RING_R = 22;

// Heal slots appear only while lives < LIVES; barrier slots always appear.
export const STAGE_ITEMS: Readonly<Record<number, readonly ItemDef[]>> = {
    2: [
        { topMeters: 45, x: 270, kind: 'heal' },
        { topMeters: 75, x: 80, kind: 'barrier' },
        { topMeters: 110, x: 280, kind: 'heal' },
        { topMeters: 145, x: 60, kind: 'barrier' },
        { topMeters: 175, x: 260, kind: 'heal' },
        { topMeters: 205, x: 90, kind: 'barrier' },
    ],
    3: [
        { topMeters: 40, x: 80, kind: 'heal' },
        { topMeters: 65, x: 280, kind: 'barrier' },
        { topMeters: 95, x: 60, kind: 'heal' },
        { topMeters: 125, x: 280, kind: 'barrier' },
        { topMeters: 150, x: 60, kind: 'heal' },
        { topMeters: 180, x: 280, kind: 'barrier' },
        { topMeters: 215, x: 70, kind: 'heal' },
    ],
};

// Touch
export const TAP_MAX_MOVE = 12;
export const TAP_MAX_MS = 300;
export const SWIPE_DEAD = 8;
export const SWIPE_RADIUS = 28;

// Scenes
export const RESULT_DELAY = 0.8;
export const BUTTON_W = 200;
export const BUTTON_H = 56;
/** Title mode buttons (START and ∞): width and gap between them (docs/spec/endless.md). */
export const MODE_BUTTON_W = 150;
export const MODE_BUTTON_GAP = 12;
export const TITLE_BUTTON_FROM_BOTTOM = 130;
export const RESULT_BUTTON1_FROM_BOTTOM = 140;
export const RESULT_BUTTON2_FROM_BOTTOM = 70;

// Fonts (logical px)
export const FONT_HUD = 18;
export const FONT_HINT = 14;
export const FONT_SUB = 16;
export const FONT_HELP = 14;
export const FONT_RESULT = 18;
export const FONT_BUTTON = 18;
export const FONT_TITLE = 36;
export const FONT_RESULT_TITLE = 32;
export const FONT_PAUSE_TITLE = 40;
export const FONT_PAUSE_HINT = 18;

// Auto-pause (docs/spec/pause.md): presentation only, no rule reads this.
export const PAUSE_DIM_ALPHA = 0.6;

// Effects and UI cues (docs/spec.md "演出・UI"): presentation only, no rule reads these.
export const DANGER_RANGE = 100;
export const DANGER_H = 24;
export const DANGER_MAX_ALPHA = 0.5;
export const BAR_W = 4;
export const BAR_RIGHT = 4;
export const BAR_TOP = 56;
export const BAR_BOTTOM_MARGIN = 16;
export const BAR_MARKER_W = 12;
export const BAR_MARKER_H = 4;
export const ENDING_BLINK_S = 0.1;
export const GOAL_BLINK_ALPHA = 0.4;
export const SHAKE_MS = 250;
export const SHAKE_INTENSITY = 0.01;
export const CONFETTI_COUNT = 24;
export const CONFETTI_SIZE = 6;
export const CONFETTI_S = 0.8;
export const CONFETTI_SPEED = 160;
export const CONFETTI_SPEED_STEP = 40;
export const CONFETTI_GRAVITY = 400;
export const PUFF_COUNT = 4;
export const PUFF_SPACING = 8;
export const PUFF_MAX = 4;
export const PUFF_S = 0.25;
export const PUFF_R0 = 3;
export const PUFF_R1 = 8;
export const PUFF_ALPHA = 0.6;
export const LAND_PUFF_MIN_VY = 150;
export const PLATFORM_GROW_S = 0.1;
export const PLATFORM_BLINK_WARN_S = 0.5;
export const PLATFORM_BLINK_S = 0.1;
export const PLATFORM_BLINK_ALPHA = 0.15;
// Lives (docs/spec/lives.md)
export const LIVES = 3;
export const INVULN_SEC = 1.5;
export const INVULN_BLINK_S = 0.1;
export const INVULN_BLINK_ALPHA = 0.3;
export const HIT_SHAKE_MS = 120;
export const HIT_SHAKE_INTENSITY = 0.004;
export const LIVES_X_MARGIN = 8;
export const LIVES_Y = 6;
export const FONT_LIVES = 18;
export const WARN_PULSE_S = 0.3;
export const WARN_PULSE_PERIOD = 0.15;
export const WARN_PULSE_SCALE = 0.25;

// Result buttons: "もう一度" is the primary look, "タイトルへ" the quiet one (implementation discretion, but the
// quiet fill must keep white text at a contrast of 4.5:1 or more).
export const PRIMARY_BUTTON = { normal: 0x2f6fd6, pressed: 0x2557ab, hover: 0x3770d8 } as const;
export const SECONDARY_BUTTON = { normal: 0x3a4460, pressed: 0x2c3550, hover: 0x4a5678 } as const;

// Title demo (docs/spec/title-demo.md): presentation only, no rule reads these.
export const DEMO_RUN_SECONDS = 40;
export const DEMO_FADE_SECONDS = 0.5;
export const TITLE_VEIL_ALPHA = 0.35;
/** The demo bot builds mid-air platforms only once its feet are this far down the screen (0 = top). */
export const DEMO_BUILD_Y_RATIO = 0.65;
export const DEMO_MOVE_LOOKAHEAD = 0.25;
/** Distance (px) from a candidate x to a predicted bullet x that the bot treats as dangerous. */
export const DEMO_DODGE_REACH = 40;
export const DEMO_DODGE_WEIGHT = 4;
export const DEMO_ROAM_X_RATIO = 0.25;
export const DEMO_ROAM_X_PERIOD = 8;
export const DEMO_ROAM_DEADZONE = 20;
export const DEMO_ROAM_WEIGHT = 40;
export const DEMO_EDGE_MARGIN = 24;
export const DEMO_EDGE_WEIGHT = 1;

// Layout details the spec fixes (docs/spec.md "Title" / "Result" / "Game")
export const HUD_X = 8;
export const HUD_Y = 6;
export const HINT_OFFSET_1 = 50;
export const HINT_OFFSET_2 = 74;
export const TITLE_NAME_Y = 100;
export const TITLE_SUB_Y = 140;
export const TITLE_STAGE_Y = 170;
export const TITLE_HELP_Y = 218;
export const TITLE_HELP_STEP = 24;
export const RESULT_STAGE_Y = 100;
export const RESULT_TITLE_Y = 146;
export const RESULT_REASON_Y = 196;
export const RESULT_HEIGHT_Y = 232;
/** Heights below this (0 m) are not recorded. */
export const BEST_MIN_METERS = 1;
/** Best score: one stage is worth this much, so any stage beats every height of the stage before it. */
export const STAGE_SCORE_STEP = 1000;
/** Title: distance from the START top edge up to the best row center. */
export const BEST_TITLE_GAP = 26;
/** Result: center y (from the top) of the best row (`NEW BEST!` / `BEST …`). */
export const RESULT_BEST_Y = 272;
