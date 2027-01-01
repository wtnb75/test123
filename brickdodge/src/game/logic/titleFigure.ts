// The Title's small moving figure (docs/spec.md "Title"): a looping diagram showing the three actions
// - stomp a ball, step over a ball, drop through the floor - using shapes and score popups only. Pure:
// the Scene draws each frame; coordinates are relative to the figure's centre in logical px.
import { FIGURE_ACT_MS, PLAYER_H, STEP_OVER_POINTS, STOMP_POINTS } from '../params';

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

/** The stomp act: a ball falls from above, the player leaps onto it, it is kicked down and breaks a block. */
function stompFrame(u: number): FigureFrame {
    const playerY =
        u <= 0.4
            ? FIGURE_STAND_Y
            : u <= 0.55
              ? lerp(FIGURE_STAND_Y, -15, segment(u, 0.4, 0.55))
              : u <= 0.72
                ? lerp(-15, -40, segment(u, 0.55, 0.72))
                : lerp(-40, 4, segment(u, 0.72, 1));
    const ballY =
        u <= 0.55
            ? lerp(-110, 12, segment(u, 0, 0.55))
            : u <= 0.7
              ? lerp(12, 31, segment(u, 0.55, 0.7))
              : lerp(31, -30, segment(u, 0.7, 1));
    const popup =
        u >= 0.55 && u <= 0.95
            ? { x: 0, y: -59 - 55 * segment(u, 0.55, 0.95), text: `+${STOMP_POINTS}` }
            : null;
    return {
        act: 'stomp',
        player: { x: 0, y: playerY },
        ball: { x: 0, y: ballY },
        blocks: u >= 0.7 ? withHole(2, [0]) : fullBlocks(),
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
