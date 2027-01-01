// Every gameplay number of docs/spec.md "パラメータ表" lives here, under the name the spec uses.

// Logical screen (portrait table) and table geometry
export const W = 360;
export const H = 640;
export const FIELD_W = 330;
export const LANE_X = 330;
export const LANE_BALL_X = 345;
export const LANE_FLOOR_Y = 630;
export const LANE_WALL_TOP = 120;
export const DEFLECTOR_X = 300;
export const DEFLECTOR_Y = 80;
export const READY_Y_MARGIN = 40;
export const READY_MAX_VY = 40; // px/s

// Physics
export const PHYSICS_DT = 1 / 240; // s
export const FRAME_DT_MAX = 0.05; // s
export const GRAVITY = 700; // px/s^2
export const BALL_R = 7;
export const MAX_SPEED = 1100; // px/s
export const WALL_E = 0.6;
export const FLIPPER_E = 0.35;
export const BLOCK_E = 1;
export const BUMPER_E = 1;
export const BUMPER_MIN_OUT = 480; // px/s
export const BUMPER_R = 16;
// A ball that keeps bouncing on bumpers without touching a flipper or a block turns its bounce once
// its consecutive hits exceed this count.
export const BUMPER_LOOP_HITS = 9;
export const BUMPER_LOOP_TURN_DEG = 10; // clockwise turn of the bounce direction (the other way when clockwise heads back into the bumper)
export const BUMPER_LOOP_LEAVE_TIME = 2; // s: after the turned bounce, the ball leaves that bumper within this time

// Flippers
export const FLIPPER_LEN = 58;
export const FLIPPER_R = 7;
export const FLIPPER_REST_DEG = 28;
export const FLIPPER_UP_DEG = -28;
export const FLIPPER_SPEED = 18; // rad/s
export const FLIPPER_LEFT_PIVOT = { x: 95, y: 560 } as const;
export const FLIPPER_RIGHT_PIVOT = { x: 235, y: 560 } as const;

// Slingshots: each stage places and turns its two slings (docs/spec.md "面" and "台の幾何"). The kicking
// face's outward normal (away from the third vertex) is the direction a ball is kicked in.
export const SLING_MIN_OUT = 520; // px/s
export const SLING_E = 1;

// Plunger
export const LAUNCH_MIN = 450; // px/s
export const LAUNCH_MAX = 1100; // px/s
export const CHARGE_TIME = 1.0; // s
export const CHARGE_BAR_MAX = 120;
export const CHARGE_BAR_W = 18; // drawn behind the ball, centred in the lane
export const CHARGE_MID = 0.5; // charge where the bar turns from green to yellow
export const CHARGE_MARK = 0.8; // charge where it turns orange: about the weakest launch that reaches the table

// Blocks
export const BLOCK_COLS = 8;
export const BLOCK_X0 = 21;
export const BLOCK_Y0 = 60;
export const BLOCK_W = 36;
export const BLOCK_H = 18;
// Hard blocks (docs/spec.md "ルール" 硬いブロック): they take HARD_BLOCK_HITS hits to break.
export const HARD_BLOCK_HITS = 2;
export const HARD_COLOR = 0x6f7a8a;
export const HARD_DAMAGED_COLOR = 0xe8ecf4;

// Rules
export const STAGE_COUNT = 10;
export const LIVES = 3;
export const SCORE_BLOCK = 100;
export const BUMPER_SCORE = 10;
export const SLING_SCORE = 10;
/** The chain multiplier tops out here: the k-th block a ball breaks in a row scores SCORE_BLOCK * min(k, CHAIN_MAX). */
export const CHAIN_MAX = 5;
export const CLEAR_PAUSE = 1.0; // s
export const RESULT_DELAY = 0.8; // s
// Special blocks and the multiball (docs/spec/multiball.md)
export const MULTI_BALL_MAX = 3; // balls on the table at once
export const MULTI_SIDE_VX = 120; // px/s: sideways speed of an added ball when the breaking ball has no vx
export const SPECIAL_COLOR = 0x4df0ff;
export const SPECIAL_STAR_R = 6; // outer radius of the star mark (px)
// Stopper block and pin (docs/spec/stopper.md)
export const STOPPER_TIME = 8; // s
export const STOPPER_X = 165; // middle of the two flippers
export const STOPPER_Y = 600;
export const STOPPER_R = 6;
export const STOPPER_KICK = 500; // px/s: minimum speed along the normal after a hit (a passive pin traps the ball)
export const STOPPER_COLOR = 0xff7ae0;
export const STOPPER_MARK_COLOR = 0x4a0f3a;
export const STOPPER_MARK_R = 5; // radius of the dot mark on the block (px)
export const STALL_SPEED = 15; // px/s
export const STALL_TIME = 5; // s

// Screen / rotate notice (the notice is an icon: a phone with a turning arrow, no text)
export const ROTATE_PROMPT_SCALE = 0.7;
/** Logical px of the rotate icon; reach = arrowRadius + stroke + arrowHead = 152 (fits 360 x 640). */
export const ROTATE_ICON = {
    phoneWidth: 96,
    phoneHeight: 190,
    phoneRadius: 18,
    stroke: 8,
    arrowRadius: 120,
    arrowHead: 24,
} as const;

// Text and buttons (logical px)
export const HUD_FONT_SIZE = 20;
export const HUD_X = 6;
export const HUD_Y = 4;
export const HUD_ROW_H = 24;
export const CLEAR_FONT_SIZE = 36;
// First-operation guide in Game: a pulsing ring around the lane ball and a pointing finger on it.
export const GUIDE_PULSE_PERIOD = 1.0; // s
export const GUIDE_RING_MIN_R = 10;
export const GUIDE_RING_MAX_R = 13; // + half the 2 px line: x = 345 + 14 = 359, inside W = 360
export const GUIDE_FINGER_R = 7; // size of the pointing hand (4x this long from the fingertip)
export const GUIDE_FINGER_PRESS = 3; // px the fingertip dips while pressed
export const GUIDE_ALPHA_MIN = 0.45;

// Effects (docs/spec.md "演出・UI"); presentation only, none of these touch the rules
export const SHAKE_DURATION = 0.2; // s
export const SHAKE_INTENSITY = 0.006; // Phaser camera.shake strength (about 2 px at this width)
export const DAMAGE_FLASH_ALPHA = 0.35;
export const DAMAGE_FLASH_DURATION = 0.25; // s
export const BALL_BLINK_INTERVAL = 0.1; // s
export const BALL_BLINK_DURATION = 0.6; // s
export const BREAK_FLASH_DURATION = 0.12; // s
export const BREAK_FLASH_SCALE = 1.4;
export const SCORE_POP_RISE = 30; // px
export const SCORE_POP_DURATION = 0.5; // s
export const SCORE_POP_FONT_SIZE = 20;
export const SCORE_BUMP_DURATION = 0.15; // s
export const SCORE_BUMP_SCALE = 1.25;
export const BUMPER_PULSE_DURATION = 0.15; // s
export const BUMPER_PULSE_SCALE = 1.25;
export const CLEAR_POP_DURATION = 0.25; // s
export const CLEAR_POP_FROM = 1.2;
export const TRAIL_COUNT = 6;
export const TRAIL_ALPHA_MAX = 0.35;
export const TRAIL_MIN_SPEED = 300; // px/s
export const TRAIL_JUMP = 80; // px
export const START_PULSE_SCALE = 1.05;
export const START_PULSE_PERIOD = 1.2; // s
export const SCENE_FADE_DURATION = 0.25; // s
export const PAUSE_DIM_ALPHA = 0.6;
export const PAUSE_TITLE_FONT_SIZE = 40;
export const PAUSE_TITLE_Y = 470;
export const PAUSE_HINT_Y = 514;
export const PAUSE_ICON_RADIUS = 26; // the play icon under PAUSED (resume hint, no text)
// Title demo (docs/spec/title-demo.md)
export const DEMO_RUN_SECONDS = 40; // s: one demo run before the Title rebuilds it
export const DEMO_FADE_SECONDS = 0.5; // s: the curtain closing / opening at a rebuild (each)
export const TITLE_VEIL_ALPHA = 0.35; // dark veil between the demo and the Title texts
/** The Title demo's virtual fingers: fingertip positions (logical px) of the left and right flipper fingers. */
export const DEMO_FINGER_LEFT = { x: 100, y: 588 } as const;
export const DEMO_FINGER_RIGHT = { x: 220, y: 588 } as const;
export const DEMO_FINGER_R = 8; // size of the demo hands (4x this long from the fingertip)
/** After the bot lets the plunger go: an expanding ring at the ball for this long (s). */
export const DEMO_RELEASE_PULSE = 0.35;
export const DEMO_RELEASE_RING_MIN_R = 8;
export const DEMO_RELEASE_RING_MAX_R = 13; // + half the 2 px line: x = 345 + 14 = 359, inside W = 360
/** The bot's aim for each run (run number mod 4): the plunger charge 0..1 and the ball height (y) it flips at. */
export const DEMO_VARIANTS = [
    { charge: 0.9, strikeHeight: 540 },
    { charge: 0.93, strikeHeight: 515 },
    { charge: 0.88, strikeHeight: 545 },
    { charge: 0.95, strikeHeight: 520 },
] as const;
/**
 * How the demo bot plays each strike, used in turn: `dy` shifts the strike height (negative is early), `delay` is
 * the reaction time before pressing and `hold` how long the flipper stays up (both in seconds).
 */
export const DEMO_STRIKES = [
    { dy: 3, delay: 0.08, hold: 0.43 },
    { dy: -14, delay: 0.05, hold: 0.49 },
    { dy: -13, delay: 0.04, hold: 0.39 },
    { dy: 6, delay: 0, hold: 0.42 },
    { dy: -14, delay: 0.03, hold: 0.46 },
] as const;
/** Seconds after letting go before the demo bot can press the same flipper again. */
export const DEMO_REFLIP_SECONDS = 0.15;
export const TITLE_FONT_SIZE = 40;
export const BEST_FONT_SIZE = 22;
export const RESULT_TITLE_FONT_SIZE = 36;
export const RESULT_FONT_SIZE = 24;
export const BUTTON_W = 200;
export const BUTTON_H = 56;
// The spec's "例: 各 160": each Result button, side by side with a gap.
export const RESULT_BUTTON_W = 160;
export const RESULT_BUTTON_GAP = 16;
// The Title's two resume buttons (docs/spec.md "Title"): shown when the saved reached stage is 2 or more.
export const RESUME_BUTTON_W = 164;
export const RESUME_BUTTON_H = 96; // at 667 x 310 (scale 0.484) 46.5 CSS px: 44 px or more
export const RESUME_BUTTON_GAP = 12;
export const SECONDARY_BUTTON_COLOR = 0x4a5368;
