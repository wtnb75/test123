// Every gameplay-relevant number from the spec's parameter table lives here.

export const CANVAS_W = 540;
export const CANVAS_H = 960;
// Rotate notice (shared/screen): shown on a landscape viewport whose FIT scale is below ROTATE_PROMPT_SCALE.
export const ROTATE_PROMPT_SCALE = 0.5;
export const PROMPT_REAL_FONT_SIZE = 18;
export const PROMPT_MAX_FONT_SIZE = 72;
export const HUD_H = 88;
// Centers (y) and font sizes of the three HUD rows: status, message, next-wave preview (build phase only).
export const HUD_STATUS_Y = 22;
export const HUD_MESSAGE_Y = 52;
export const HUD_PREVIEW_Y = 74;
export const HUD_STATUS_FONT = 24;
export const HUD_MESSAGE_FONT = 20;
export const HUD_PREVIEW_FONT = 20;
// The preview may shrink to fit the width, but stays at 14 px on screen at 390 wide (scale 0.72): 14 / 0.72 = 19.44.
export const HUD_PREVIEW_FONT_MIN = 19.5;
export const BG_COLOR = 0x14202b;

export const GRID_COLS = 9;
export const GRID_ROWS = 12;
export const CELL = 56;
export const BOARD_TOP = 96;
export const BOARD_LEFT = (CANVAS_W - GRID_COLS * CELL) / 2;
export const START_COL = 4;
export const GOAL_COL = 4;

export const WAVE_MAX = 10;
export const LIVES_START = 10;
export const COINS_START = 60;

export const WALL_COST = 5;
export const TURRET_COST = 25;
export const SLOW_TOWER_COST = 20;
export const SPLASH_TOWER_COST = 40;
export const SELL_RATE = 0.5;
export const KILL_REWARD = 2;
export const WAVE_BONUS = 10;

// Path cost of one cell (proportional to the time spent in it); the weight of a step is the sum of both cells.
export const COST_PLAIN = 1;
export const COST_SWAMP = 2;

// The game's fixed terrain as [row, col] pairs (row 0 is the start row); every other cell is plain.
export const INITIAL_ROCKS: ReadonlyArray<readonly [number, number]> = [[2, 2], [3, 6], [5, 4], [6, 1], [8, 6]];
export const INITIAL_SWAMPS: ReadonlyArray<readonly [number, number]> = [
    [3, 3], [3, 4], [4, 3], [7, 3], [7, 4], [9, 2], [9, 3], [10, 5], [10, 6]
];

// Selectable maps (spec/maps.md). The first one is the default and is the game's original terrain.
export const MAP_DEFS = [
    {
        id: 'meadow',
        name: '草原',
        start: { col: START_COL, row: 0 },
        goal: { col: GOAL_COL, row: GRID_ROWS - 1 },
        rocks: INITIAL_ROCKS,
        swamps: INITIAL_SWAMPS
    },
    {
        id: 'crag',
        name: '岩場',
        start: { col: 1, row: 0 },
        goal: { col: 7, row: GRID_ROWS - 1 },
        rocks: [[3, 0], [3, 1], [3, 2], [3, 3], [5, 6], [7, 5], [7, 6], [7, 7], [7, 8], [9, 2]],
        swamps: [[5, 3], [5, 4], [9, 4]]
    },
    {
        id: 'marsh',
        name: '湿地',
        start: { col: 6, row: 0 },
        goal: { col: 2, row: GRID_ROWS - 1 },
        rocks: [[2, 2], [6, 6], [9, 5]],
        swamps: [[3, 5], [3, 6], [3, 7], [4, 4], [4, 5], [4, 6], [4, 7], [4, 8], [7, 0], [7, 1], [7, 2], [7, 3], [8, 2], [8, 3]]
    }
] as const;

export const ENEMY_COUNT_BASE = 8;
export const ENEMY_COUNT_STEP = 2;
export const ENEMY_HP_BASE = 3;
export const ENEMY_HP_STEP = 2;
export const ENEMY_SPEED = 64;
/** Enemies walk at this fraction of ENEMY_SPEED while their position belongs to a swamp cell. */
export const SWAMP_SPEED_RATE = 0.5;
export const ENEMY_RADIUS = 14;
export const SPAWN_INTERVAL = 0.8;

// Enemy kinds (spec/enemy-kinds.md): the kind follows from the wave and the spawn index i alone.
export const FAST_FROM_WAVE = 3;
export const TANK_FROM_WAVE = 5;
export const KIND_CYCLE = 4;
/** A fast enemy spawns when i mod KIND_CYCLE is FAST_SLOT; a tank when it is TANK_SLOT. */
export const FAST_SLOT = 2;
export const TANK_SLOT = 3;
export const FAST_SPEED_RATE = 1.6;
export const FAST_HP_RATE = 0.5;
export const TANK_SPEED_RATE = 0.6;
export const TANK_HP_RATE = 2;
/** Drawing radii only; range and splash checks use the enemy's centre. A normal enemy is ENEMY_RADIUS. */
export const FAST_RADIUS = 10;
export const TANK_RADIUS = 18;

// Flyers (spec/flyers.md): they replace some normal enemies from FLYER_FROM_WAVE on and fly straight from S to G.
export const FLYER_FROM_WAVE = 4;
export const FLYER_CYCLE = 8;
/**
 * A flyer spawns when i mod FLYER_CYCLE is FLYER_SLOT. FLYER_CYCLE must be a multiple of KIND_CYCLE and the slot must
 * not be a fast or tank one modulo KIND_CYCLE, or flyers would replace fast/tank enemies (flyers.test.ts pins this).
 */
export const FLYER_SLOT = 5;
/** Flyers ignore the swamp, so this is their whole speed factor (a slow tower still halves it). */
export const FLYER_SPEED_RATE = 1;
export const FLYER_HP_RATE = 1;
/** Distance from the centre to each corner of the flyer's diamond; drawing only. */
export const FLYER_RADIUS = 14;

// Boss (spec/boss.md): one walker after the wave's normal enemies, in the waves listed here.
export const BOSS_WAVES: readonly number[] = [5, 10];
/** Boss max HP is the wave's base HP times this (an integer). */
export const BOSS_HP_RATE = 6;
export const BOSS_SPEED_RATE = 0.5;
/** Lives lost when the boss reaches G. */
export const BOSS_LIFE_COST = 3;
/** Coins and score for killing the boss (instead of KILL_REWARD and SCORE_PER_KILL). */
export const BOSS_REWARD = 20;
export const BOSS_SCORE = 50;
/** Drawing radius only; range and splash checks use the boss's centre. */
export const BOSS_RADIUS = 24;

export const TURRET_RANGE = 112;
export const TURRET_DAMAGE = 1;
export const TURRET_INTERVAL = 0.5;

/** Enemies within SLOW_RANGE of a slow tower walk at SLOW_RATE times their speed; several towers don't stack. */
export const SLOW_RANGE = 100;
export const SLOW_RATE = 0.5;

/** Splash tower: attacks like a turret, and damages every enemy within SPLASH_RADIUS of the target. */
export const SPLASH_RANGE = 90;
export const SPLASH_RADIUS = 40;
export const SPLASH_INTERVAL = 1.0;
export const SPLASH_DAMAGE = 1;

// Turret and splash tower upgrades (spec: 砲台のアップグレード). Level 1 is the base value above; two upgrades reach
// UPGRADE_MAX_LEVEL (3). Costs are indexed by the current level - 1 (the cost to reach the next level).
export const UPGRADE_MAX_LEVEL = 3;
export const TURRET_UPGRADE_COSTS: readonly number[] = [20, 35];
export const SPLASH_UPGRADE_COSTS: readonly number[] = [30, 50];
export const TURRET_RANGE_BY_LEVEL: readonly number[] = [TURRET_RANGE, 126, 140];
export const TURRET_INTERVAL_BY_LEVEL: readonly number[] = [TURRET_INTERVAL, 0.42, 0.35];
export const TURRET_DAMAGE_BY_LEVEL: readonly number[] = [TURRET_DAMAGE, 2, 3];
export const SPLASH_RANGE_BY_LEVEL: readonly number[] = [SPLASH_RANGE, 100, 110];
export const SPLASH_RADIUS_BY_LEVEL: readonly number[] = [SPLASH_RADIUS, 46, 52];
export const SPLASH_INTERVAL_BY_LEVEL: readonly number[] = [SPLASH_INTERVAL, 0.85, 0.7];
export const SPLASH_DAMAGE_BY_LEVEL: readonly number[] = [SPLASH_DAMAGE, 2, 3];

// Tool bar: five tools in one row, then the Start button.
export const TOOL_W = 104;
export const TOOL_GAP = 4;
export const TOOL_H = 72;
export const START_H = 80;
export const START_W = 336;
/** Width of the speed button next to Start (336 + 8 + 160 = the board's 504). */
export const SPEED_W = 160;
/** Speed button factor: updates run per rendered frame while it is on. */
export const SPEED_RATE = 2;

export const SHOT_FLASH = 0.08;
/** A splash tower fires only once a second, so its line and ring stay (and fade) longer than a turret's line. */
export const SPLASH_FLASH = 0.3;
export const INVALID_FLASH = 0.3;
export const DT_MAX = 0.1;
export const RESULT_INPUT_DELAY = 0.5;
/** Taps are ignored for this long after the Game starts, so a second tap on Title's START can't reach the board. */
export const START_INPUT_DELAY = 0.4;

// Title and Result buttons (px).
export const MAP_CARD_W = 160;
export const MAP_CARD_H = 240;
export const MAP_CARD_GAP = 12;
export const MAP_CARD_Y = 350;
export const TITLE_START_W = 336;
export const TITLE_START_H = 96;
export const TITLE_START_Y = 700;
export const RESULT_BUTTON_W = 336;
export const RESULT_BUTTON_H = 96;
export const RESULT_RETRY_Y = 660;
export const RESULT_TITLE_Y = 800;

export const SCORE_PER_KILL = 10;
export const SCORE_PER_LIFE = 50;

// Tolerance for comparing accumulated float seconds against interval boundaries.
export const TIME_EPS = 1e-9;

// Presentation timings and sizes (spec: 演出・UI).
export const FADE_TIME = 0.3;
export const RANGE_PULSE = 0.8;
export const KILL_FX = 0.25;
export const POPUP_TIME = 0.6;
export const POPUP_RISE = 30;
export const POPUP_MAX = 12;
export const LEAK_FLASH = 0.3;
export const LIFE_FLASH = 0.4;
export const BANNER_TIME = 1.0;
export const BANNER_FADE = 0.3;
export const BUTTON_FLASH = 0.1;
