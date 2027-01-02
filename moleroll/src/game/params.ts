// Every number with gameplay weight, one place (docs/spec.md "パラメータ表").

// Run
export const CAT_PENALTY = 2;
export const ENDING_SEC = 1.2;

// Spawning
export const FIRST_SPAWN_SEC = 0.3;
export const SPAWN_INTERVAL_SEC = 0.9;
export const LIFE_SEC = 2.2;
export const BACK_SPAWN_RATIO = 0.6;
/** Share of spawns that are the clock Pop (at most one clock out at a time). */
export const CLOCK_RATE = 0.1;
/** Seconds added to the time left when a clock is hit. */
export const CLOCK_BONUS_SEC = 3;
/** Moles that come out together in a combo (pickCombo builds triples). */
export const COMBO_SIZE = 3;

// Stages (docs/spec/stages.md, docs/spec/tetrahedron.md, docs/spec/octahedron.md, docs/spec/dodecahedron.md).
// Index 0 is stage 1. Stages 1 and 2 use the cube, 3 and 4 the regular tetrahedron, 5 and 6 the regular
// octahedron, 7 and 8 the regular dodecahedron (stageShape).
export interface StageParams {
    /** Progress needed to clear. */
    norma: number;
    /** Time limit (seconds). */
    timeLimitSec: number;
    /** Share of spawns that are cats. */
    catRatio: number;
    /** Share of cats that are decoys: they get the same direction arrow as a mole. */
    decoyRatio: number;
    /** Most Pops out at the same time. */
    maxActive: number;
    /** Chance that a mole spawn brings out COMBO_SIZE moles in adjacent holes (only when they all fit). */
    comboRatio: number;
}
export const STAGES: readonly StageParams[] = [
    { norma: 15, timeLimitSec: 45, catRatio: 0.2, decoyRatio: 0.5, maxActive: 4, comboRatio: 0.2 },
    { norma: 22, timeLimitSec: 40, catRatio: 0.35, decoyRatio: 0.7, maxActive: 5, comboRatio: 0.1 },
    { norma: 22, timeLimitSec: 38, catRatio: 0.4, decoyRatio: 0.8, maxActive: 5, comboRatio: 0.2 },
    { norma: 23, timeLimitSec: 38, catRatio: 0.41, decoyRatio: 0.8, maxActive: 5, comboRatio: 0.2 },
    { norma: 23, timeLimitSec: 38, catRatio: 0.42, decoyRatio: 0.8, maxActive: 5, comboRatio: 0.2 },
    { norma: 23, timeLimitSec: 37, catRatio: 0.43, decoyRatio: 0.8, maxActive: 5, comboRatio: 0.2 },
    { norma: 24, timeLimitSec: 38, catRatio: 0.43, decoyRatio: 0.8, maxActive: 5, comboRatio: 0.2 },
    { norma: 24, timeLimitSec: 36, catRatio: 0.44, decoyRatio: 0.8, maxActive: 5, comboRatio: 0.2 },
];

// Solid and holes (lengths in solid units: the cube's half edge is 1; the other solids have circumradius √3)
export const HOLES_PER_SIDE = 3;
export const HOLE_SPACING = 0.62;
export const HOLE_RADIUS = 0.2;
export const MOLE_RADIUS = 0.17;
export const POP_HEIGHT = 0.3;
export const POP_IN_SEC = 0.18;
export const POP_OUT_SEC = 0.18;
export const HIT_MIN_POP_RATIO = 0.3;
export const HIT_RADIUS_PX = 32;

// Look of a Pop and its hole (docs/spec.md "Pop の立体表現")
export const POP_GROW_RATIO = 0.5;
export const POP_OUTLINE_PX = 2;
export const EAR_LENGTH_RATIO = 1.7;
export const FEATURE_MIN_NORMAL_Z = 0.15;
export const MOUND_RADIUS = 0.26;
export const SHADOW_RADIUS_RATIO = 1.2;
export const SHADOW_OFFSET = 0.08;

// View
export const CUBE_SCALE_PX = 120;
export const CAMERA_DISTANCE = 6;
export const INITIAL_TILT_X = 0.55;
export const INITIAL_TURN_Y = 0.7;
/** Initial pose of the regular tetrahedron (docs/spec/tetrahedron.md: two faces visible). */
export const TETRA_INITIAL_TILT_X = 0.25;
export const TETRA_INITIAL_TURN_Y = 0.6;
/** Initial pose of the regular octahedron (docs/spec/octahedron.md: three faces visible). */
export const OCTA_INITIAL_TILT_X = 0.25;
export const OCTA_INITIAL_TURN_Y = 0.6;
/** Initial pose of the regular dodecahedron (docs/spec/dodecahedron.md: four faces visible). */
export const DODECA_INITIAL_TILT_X = 0.45;
export const DODECA_INITIAL_TURN_Y = 0.4;
export const HIDDEN_NORMAL_Z = 0.25;

// Input
export const DRAG_RAD_PER_PX = 0.01;
export const DRAG_THRESHOLD_PX = 10;
export const KEY_ROTATE_RAD_PER_SEC = 2;
export const MAX_TOUCH_POINTERS = 4;

// Direction arrows
export const ARROW_RING_PX = 242;
export const ARROW_TIP_PX = 22;
export const ARROW_BACK_PX = 12;
export const ARROW_HALF_WIDTH_PX = 16;
export const ARROW_BLINK_SEC = 0.6;
export const ARROW_BLINK_RATE = 8;
/** Below this length of the (x, y) part of a hidden hole, its direction is taken as "straight behind". */
export const ARROW_POLE_EPSILON = 0.05;

// Logical screen size (the short side is fixed; the long side follows the viewport)
export const SCREEN_SHORT_SIDE_PX = 540;
export const SCREEN_LONG_SIDE_MIN_PX = 540;
export const SCREEN_LONG_SIDE_MAX_PX = 1170;

// UI
export const HUD_MARGIN_PX = 16;
export const HUD_FONT_PX = 32;
export const STAGE_HUD_FONT_PX = 28;
export const FLOAT_TEXT_SEC = 0.5;
export const FLOAT_TEXT_RISE_PX = 60;
export const FLOAT_TEXT_FONT_PX = 40;
export const HIT_RING_SEC = 0.25;
export const HIT_RING_START_RADIUS_PX = 20;
export const HIT_RING_END_RADIUS_PX = 60;
export const HIT_RING_STROKE_PX = 4;
export const LOW_TIME_SECONDS = 10;
export const LOW_TIME_SCALE = 1.25;
export const LOW_TIME_PULSE_SEC = 0.3;
export const ARROW_PULSE_SCALE = 1.15;
export const ARROW_PULSE_SEC = 1.0;
export const CAT_SHAKE_SEC = 0.15;
export const CAT_SHAKE_INTENSITY = 0.01;
export const BANNER_FONT_PX = 44;
export const BUTTON_WIDTH_PX = 260;
export const BUTTON_HEIGHT_PX = 80;
/** Scene fade-in (docs/spec.md "Scene の始まり": 0.3 s or less). */
export const SCENE_FADE_SEC = 0.25;

// Title demo (docs/spec/title-demo.md)
export const DEMO_CYCLE_SEC = 12;
export const DEMO_FADE_MS = 300;
export const DEMO_WAIT_MS = (DEMO_CYCLE_SEC * 1000) / 2;
export const DEMO_TILT_X = 0.55;
export const DEMO_TURN_Y = 0.7;
export const DEMO_SPIN_RAD_PER_SEC = (Math.PI * 2) / DEMO_CYCLE_SEC;
export const DEMO_ALPHA = 0.4;
