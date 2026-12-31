// Gameplay parameters (docs/spec.md "parameters"). Keep every number with gameplay weight here.
export const P = {
    COLS: 10,
    ROWS: 20,
    CELL: 36,
    GOAL_ROW: 5,
    GOAL_TOL: 0.01,
    TOP_OUT_ROW: 2,
    PLAYER_W: 0.7,
    PLAYER_H: 0.9,
    WALK_SPEED: 5,
    JUMP_V: 13.6,
    GRAVITY: 40,
    WALL_KICK_VY: 10.88,
    WALL_KICK_VX: 4,
    WALL_KICK_LOCK: 0.15,
    WALL_TOUCH_TOL: 0.02,
    SUBSTEP_MAX: 0.5,
    STUCK_TIME: 1,
    CRUMBLE_TIME: 2,
    CRUMBLE_BLINK_HZ_START: 2,
    CRUMBLE_BLINK_HZ_END: 8,
    DROP_SPEED: 40,
    // Hesitating drop (docs/spec.md "one mino's flow" 2): a placement pauses once, at HESITATE_AT of its fall
    HESITATE_TIME: 0.25,
    // the paused mino sways this many columns left and right (and back) during HESITATE_TIME
    HESITATE_SWAY: 1,
    HESITATE_AT: 0.5,
    HESITATE_MIN_ROWS: 4,
    // the rule is (7 × kind + 5 × rot + 3 × col) mod HESITATE_MOD < HESITATE_BELOW; 10 and 3 give about 3 in 10 placements
    HESITATE_MOD: 10,
    HESITATE_BELOW: 3,
    TELEGRAPH_TIME: 0.9,
    // Difficulty "slow" (docs/spec.md "difficulty"): a much longer telegraph and a more mistake-prone landing AI.
    TELEGRAPH_TIME_SLOW: 2.0,
    // Times (s from the telegraph start) at which the hovering mino turns, by number of turns n.
    // Later gaps are longer, so the spin slows down before it stops (all done by 0.6 s).
    ROTATE_TIMES: [[], [0.3], [0.2, 0.45], [0.14, 0.34, 0.6]],
    SPAWN_DELAY: 0.3,
    AI_TOP_K: 2,
    AI_HOLES_W: 8,
    AI_BUMP_W: 1,
    AI_LINES_W: 3,
    AI_WELL_W: 1,
    AI_MISTAKE_RATE: 0.2,
    // Difficulty "slow" (docs/spec.md "difficulty"): more landing mistakes, so the field gets steps and gaps to climb.
    AI_MISTAKE_RATE_SLOW: 0.5,
    AI_MISTAKE_K: 6,
    // The stacking side's tetris score by the number of rows cleared at once (1..4; 5 or more uses the last).
    CLEAR_SCORE: [0, 100, 300, 500, 800],
    // Best record score: stage * BEST_STAGE_SPAN + maxHeight, so a higher stage always wins (maxHeight <= ROWS).
    BEST_STAGE_SPAN: 1000,
    STICK_DEADZONE: 10,
    STICK_RING_RADIUS: 28,
    STICK_JUMP_FLICK: 28,
    STICK_JUMP_RELEASE: 14,
    STICK_KNOB_RADIUS: 18,
    TAP_MAX_TIME: 0.25,
    TAP_SLOP: 10,
    TAP_JUMP_HOLD: 0.1,
    // The Result Scene's "back to Title" button (center and size, logical px).
    RESULT_TITLE_X: 180,
    RESULT_TITLE_Y: 600,
    RESULT_TITLE_W: 200,
    RESULT_TITLE_H: 64,
    MAX_DT: 0.05,
    HINT_TIME: 4,
    HINT_FADE: 0.5,
    LOCK_FLASH_TIME: 0.12,
    CLEAR_FLASH_TIME: 0.2,
    RESULT_SHAKE_TIME: 0.2,
    RESULT_SHAKE_INTENSITY: 0.006,
    // Clear celebration on the Result (docs/spec/effects.md): confetti from the heading, which bounces in
    CLEAR_CONFETTI_TIME: 1.2,
    CLEAR_CONFETTI_COUNT: 36,
    CLEAR_CONFETTI_SIZE: 8,
    CLEAR_CONFETTI_SPEED: 160,
    CLEAR_CONFETTI_SPEED_STEP: 60,
    CLEAR_CONFETTI_GRAVITY: 420,
    CLEAR_POP_TIME: 0.45,
    CLEAR_POP_FROM: 0.3,
    // Rising rows (docs/spec/rising.md): from this stage on, a row pushes up from below every RISE_INTERVAL seconds
    RISE_FROM_STAGE: 2,
    RISE_INTERVAL: 12,
    // the value of a cell of a risen row (the mino kinds are 1..7)
    RISE_CELL: 8,
    // the marker blinks for the last RISE_WARN_TIME seconds, and while the rise waits for a mino to lock
    RISE_WARN_TIME: 2,
    RISE_BLINK_HZ: 4,
    // marker triangle size, in cells
    RISE_MARK_W: 0.8,
    RISE_MARK_H: 0.5,
    RISE_FLASH_TIME: 0.2,
    DEMO_RUN_MS: 30000,
    DEMO_FADE_MS: 400,
    DEMO_END_HOLD_MS: 1200,
    START_W: 200,
    START_H: 64,
    // The demo window sits below the best record line and above the difficulty icons (docs/spec/title-demo.md "layout").
    DEMO_VIEW_X: 85,
    DEMO_VIEW_Y: 116,
    DEMO_VIEW_W: 190,
    DEMO_VIEW_H: 380,
    DEMO_ROAM_CENTER: 5,
    DEMO_ROAM_AMPLITUDE: 3.5,
    DEMO_ROAM_PERIOD_S: 12.6,
    DEMO_ARRIVE_TOL: 0.15,
    DEMO_BODY_MARGIN: 0.08,
    // Auto-pause (docs/spec/pause.md): the veil covers the whole board while paused.
    PAUSE_DIM_ALPHA: 0.6,
    PAUSE_LAYER_DEPTH: 80,
    PAUSE_TITLE_SIZE: 44,
    PAUSE_HINT_SIZE: 36,
    PAUSE_TITLE_OFFSET_Y: -30,
    PAUSE_HINT_OFFSET_Y: 24,
    // First-operation guide (docs/spec/effects.md "guide"): a finger drags left and right, then taps to jump.
    GUIDE_MOVE_TIME: 1.2,
    GUIDE_JUMP_TIME: 1.2,
    GUIDE_TRACK_HALF: 96,
    GUIDE_SLIDE_HALF: 56,
    GUIDE_FINGER_RADIUS: 10,
    GUIDE_FINGER_RING: 16,
    GUIDE_RING_MIN: 14,
    GUIDE_RING_MAX: 32,
    GUIDE_ARROW_OFFSET: 44,
    GUIDE_ARROW_LIFT: 8,
    GUIDE_ARROW_HEAD: 12,
    // Danger zone boundary line at the bottom of the top-out band (docs/spec/effects.md).
    DANGER_LINE_THICKNESS: 4,
    // Result screen pictograms and prompts (docs/spec/result-screen.md): vertical anchors in logical px.
    RESULT_REASON_Y: 322,
    RESULT_HEIGHT_Y: 372,
    RESULT_PROMPT_Y: 480,
} as const;

/** Logical canvas size in px. */
export const WIDTH = P.COLS * P.CELL;
export const HEIGHT = P.ROWS * P.CELL;
