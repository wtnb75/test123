// The Title's small moving figure (docs/spec.md "Title"): a looping diagram showing the three actions
// - stomp a ball, step over a ball, drop through the floor - using shapes and score popups only. Pure:
// the Scene draws each frame; coordinates are relative to the figure's centre in logical px.
import {
    BALL_RADIUS,
    FIGURE_ACT_MS,
    GRAVITY,
    JUMP_VELOCITY,
    PLAYER_H,
    STEP_OVER_POINTS,
    STOMP_POINTS,
} from '../params';

export type FigureAct = 'stomp' | 'stepOver' | 'escape';
export const FIGURE_ACTS: readonly FigureAct[] = ['stomp', 'stepOver', 'escape'];

/** Time of one act and of the whole loop, in ms. */
export const FIGURE_CYCLE_MS = FIGURE_ACTS.length * FIGURE_ACT_MS;

/** Mini board: 5 columns of 2 rows of the game's blocks; the hole is in the middle column (2). */
export const FIGURE_COLS = 5;
export const FIGURE_ROWS = 2;
export const FIGURE_BLOCK_W = 54;
export const FIGURE_BLOCK_H = 28;
export const FIGURE_BLOCK_TOP = 40;
export const FIGURE_BLOCK_BOTTOM = FIGURE_BLOCK_TOP + FIGURE_ROWS * FIGURE_BLOCK_H;
export const FIGURE_PADDLE_Y = -120;
export const FIGURE_PADDLE_W = 96;
export const FIGURE_PADDLE_H = 14;
export const FIGURE_STAND_Y = FIGURE_BLOCK_TOP - PLAYER_H / 2;
export const FIGURE_EXIT_BOTTOM = 150;
/** Box every drawn part stays inside, relative to the figure's centre. */
export const FIGURE_BOUNDS = { minX: -140, maxX: 140, minY: -160, maxY: 150 } as const;

const ACT_SECONDS = FIGURE_ACT_MS / 1000;
/** The stomp act: the player jumps at 0.35 and lands with the feet on the ball at 0.55. */
const STOMP_JUMP_U = 0.35;
const STOMP_CONTACT_U = 0.55;
const STOMP_BALL_FALL_SPEED = 120;
const STOMP_BALL_START_X = 128;
const STOMP_JUMP_SECONDS = (STOMP_CONTACT_U - STOMP_JUMP_U) * ACT_SECONDS;
/** Player centre at the stomp: the real jump arc from the standing height. */
const STOMP_CONTACT_Y =
    FIGURE_STAND_Y - JUMP_VELOCITY * STOMP_JUMP_SECONDS + 0.5 * GRAVITY * STOMP_JUMP_SECONDS * STOMP_JUMP_SECONDS;
/** At contact the ball top touches the feet: its centre is one radius below them. */
const STOMP_BALL_CONTACT_Y = STOMP_CONTACT_Y + PLAYER_H / 2 + BALL_RADIUS;
const STOMP_BALL_START_Y = STOMP_BALL_CONTACT_Y - STOMP_BALL_FALL_SPEED * STOMP_CONTACT_U * ACT_SECONDS;
/** After the stomp the player bounces up to this apex, then falls back down to the end of the act. */
const STOMP_BOUNCE_APEX_U = 0.65;
const STOMP_BOUNCE_APEX_Y = -40;
const STOMP_END_Y = 4;
const SECOND_ROW_TOP = FIGURE_BLOCK_TOP + FIGURE_BLOCK_H;
const STOMP_BALL_REST_Y = SECOND_ROW_TOP - BALL_RADIUS;
/** When the kicked ball reaches the top of the top-middle block, and when it rests on the second row. */
const STOMP_BREAK_U =
    STOMP_CONTACT_U +
    (FIGURE_BLOCK_TOP - BALL_RADIUS - STOMP_BALL_CONTACT_Y) / STOMP_BALL_FALL_SPEED / ACT_SECONDS;
const STOMP_POPUP_START_U = 0.55;
const STOMP_POPUP_END_U = 0.95;
const STOMP_POPUP_START_Y = -80;
const STOMP_POPUP_RISE = 10;

export interface FigurePoint {
    x: number;
    y: number;
}

export interface FigurePopup {
    x: number;
    y: number;
    text: string;
}

export interface FigureFrame {
    act: FigureAct;
    /** Player centre. */
    player: FigurePoint;
    /** Ball centre, or null when no ball is shown. */
    ball: FigurePoint | null;
    /** Standing blocks, row-major (true = stands, false = broken or gap). */
    blocks: boolean[][];
    /** Score popup above the player, when one shows. */
    popup: FigurePopup | null;
    /** Downward arrow in the exit zone of the escape act. */
    arrow: boolean;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const segment = (u: number, from: number, to: number): number => clamp01((u - from) / (to - from));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const fullBlocks = (): boolean[][] =>
    Array.from({ length: FIGURE_ROWS }, () => Array.from({ length: FIGURE_COLS }, () => true));

const withHole = (col: number, rows: readonly number[]): boolean[][] => {
    const blocks = fullBlocks();
    for (const row of rows) blocks[row][col] = false;
    return blocks;
};

/** Player centre during the stomp act: a real jump, a bounce up, then a slower descent. */
function stompPlayerY(u: number): number {
    if (u <= STOMP_JUMP_U) return FIGURE_STAND_Y;
    if (u <= STOMP_CONTACT_U) {
        const t = (u - STOMP_JUMP_U) * ACT_SECONDS;
        return FIGURE_STAND_Y - JUMP_VELOCITY * t + 0.5 * GRAVITY * t * t;
    }
    if (u <= STOMP_BOUNCE_APEX_U) {
        const rise = segment(u, STOMP_CONTACT_U, STOMP_BOUNCE_APEX_U);
        return lerp(STOMP_CONTACT_Y, STOMP_BOUNCE_APEX_Y, 1 - (1 - rise) * (1 - rise));
    }
    const fall = segment(u, STOMP_BOUNCE_APEX_U, 1);
    return lerp(STOMP_BOUNCE_APEX_Y, STOMP_END_Y, fall * fall);
}

/** Ball position during the stomp act: it falls from the upper right under the rising player, then is kicked down. */
function stompBall(u: number): FigurePoint {
    if (u <= STOMP_CONTACT_U) {
        return {
            x: lerp(STOMP_BALL_START_X, 0, u / STOMP_CONTACT_U),
            y: STOMP_BALL_START_Y + STOMP_BALL_FALL_SPEED * u * ACT_SECONDS,
        };
    }
    const dt = (u - STOMP_CONTACT_U) * ACT_SECONDS;
    return { x: 0, y: Math.min(STOMP_BALL_REST_Y, STOMP_BALL_CONTACT_Y + STOMP_BALL_FALL_SPEED * dt) };
}

/** The stomp act: an airborne descending player lands with the feet on the ball, kicks it down and bounces up. */
function stompFrame(u: number): FigureFrame {
    const popup =
        u >= STOMP_POPUP_START_U && u <= STOMP_POPUP_END_U
            ? { x: 0, y: STOMP_POPUP_START_Y - STOMP_POPUP_RISE * segment(u, STOMP_POPUP_START_U, STOMP_POPUP_END_U), text: `+${STOMP_POINTS}` }
            : null;
    return {
        act: 'stomp',
        player: { x: 0, y: stompPlayerY(u) },
        ball: stompBall(u),
        blocks: u >= STOMP_BREAK_U ? withHole(2, [0]) : fullBlocks(),
        popup,
        arrow: false,
    };
}

/** The step-over act: the player jumps over a ball passing under the feet. */
function stepOverFrame(u: number): FigureFrame {
    const jump = segment(u, 0.18, 0.82);
    const playerY = FIGURE_STAND_Y - 77 * Math.sin(Math.PI * jump);
    const progress = segment(u, 0.02, 0.9);
    const popup =
        u >= 0.46 && u <= 0.9
            ? { x: 0, y: -97.5 - 35 * segment(u, 0.46, 0.9), text: `+${STEP_OVER_POINTS}` }
            : null;
    return {
        act: 'stepOver',
        player: { x: 0, y: playerY },
        ball: { x: lerp(-130, 130, progress), y: lerp(-30, 30, progress) },
        blocks: fullBlocks(),
        popup,
        arrow: false,
    };
}

/** The escape act: the player drops through the gap in the blocks into the red exit below. */
function escapeFrame(u: number): FigureFrame {
    const fall = segment(u, 0.05, 0.8);
    return {
        act: 'escape',
        player: { x: 0, y: lerp(FIGURE_STAND_Y, 130, fall) },
        ball: null,
        blocks: withHole(2, [0, 1]),
        popup: null,
        arrow: true,
    };
}

export interface FigureAt {
    act: FigureAct;
    /** Progress through the act, 0 to 1. */
    u: number;
    index: number;
}

/** Which act shows at `elapsedMs` since the Title opened, and how far through it is. */
export function figureActAt(elapsedMs: number): FigureAt {
    const raw = elapsedMs % FIGURE_CYCLE_MS;
    const t = raw < 0 ? raw + FIGURE_CYCLE_MS : raw;
    const index = Math.min(FIGURE_ACTS.length - 1, Math.floor(t / FIGURE_ACT_MS));
    return { act: FIGURE_ACTS[index], u: (t - index * FIGURE_ACT_MS) / FIGURE_ACT_MS, index };
}

/** The figure's frame at `elapsedMs` since the Title opened. */
export function figureAt(elapsedMs: number): FigureFrame {
    const { act, u } = figureActAt(elapsedMs);
    if (act === 'stomp') return stompFrame(u);
    if (act === 'stepOver') return stepOverFrame(u);
    return escapeFrame(u);
}

export { FIGURE_ACT_MS };
