// Portrait / landscape layouts (docs/spec.md "画面の向き"). All coordinates are canvas (logical) pixels.
import { PARAMS } from '../params';
import type { Dir, Pt } from './types';

export type Orientation = 'portrait' | 'landscape';

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Layout {
    orientation: Orientation;
    viewW: number;
    viewH: number;
    /** Top-left of the board. */
    boardX: number;
    boardY: number;
    /** HUD anchors: text origin (0 = left aligned at x, 1 = right aligned at x, 0.5 = centred). */
    hudMoves: { x: number; y: number; originX: number };
    hudLines: { x: number; y: number; originX: number };
    /** Centre of the HUD's second row, the best record (centred text). */
    hudBest: Pt;
    /** Centre of the first game's one-line hint, in the free band above the board. */
    howToPlay: Pt;
    undoButton: Rect;
    hintButton: Rect;
    quitButton: Rect;
    titleName: Pt;
    /** Font size of the game name: the landscape side margin is narrower than the portrait width. */
    titleFontPx: number;
    titleButton: Rect;
    resultLines: Pt;
    resultRetry: Rect;
    resultToTitle: Rect;
}

/** Every button is at least this big (docs/spec.md: height 80 px or more, width 200 px or more). */
export const BUTTON_W = 200;
export const BUTTON_H = 80;

const button = (cx: number, cy: number, w: number = BUTTON_W): Rect => ({
    x: cx - w / 2,
    y: cy - BUTTON_H / 2,
    w,
    h: BUTTON_H,
});

/** Portrait's three in-game buttons (Undo / Hint / Quit) share the row, so each is narrower (docs/spec/hint.md). */
const PORTRAIT_ROW_BUTTON_W = 120;

export const PORTRAIT: Layout = {
    orientation: 'portrait',
    viewW: 480,
    viewH: 800,
    boardX: 40,
    boardY: 110,
    hudMoves: { x: 40, y: 40, originX: 0 },
    hudLines: { x: 440, y: 40, originX: 1 },
    // Between the board (bottom 590) and the buttons (top 660); the "+N" pop-ups rise from the moves counter instead.
    hudBest: { x: 240, y: 625 },
    // Band y 55-110 between the HUD row (y 40) and the board top (110).
    howToPlay: { x: 240, y: 82 },
    undoButton: button(100, 700, PORTRAIT_ROW_BUTTON_W),
    hintButton: button(240, 700, PORTRAIT_ROW_BUTTON_W),
    quitButton: button(380, 700, PORTRAIT_ROW_BUTTON_W),
    // Above and below the demo board, which sits where the Game board does.
    titleName: { x: 240, y: 60 },
    titleFontPx: 72,
    titleButton: button(240, 690),
    resultLines: { x: 240, y: 260 },
    resultRetry: button(240, 480),
    resultToTitle: button(240, 600),
};

export const LANDSCAPE: Layout = {
    orientation: 'landscape',
    viewW: 960,
    viewH: 600,
    boardX: 280,
    boardY: 60,
    hudMoves: { x: 140, y: 200, originX: 0.5 },
    hudLines: { x: 140, y: 280, originX: 0.5 },
    // In the left margin, under the lines counter.
    hudBest: { x: 140, y: 340 },
    // Band y 0-60 above the board (top 60), between the left HUD column and the right buttons.
    howToPlay: { x: 480, y: 30 },
    undoButton: button(820, 220),
    hintButton: button(820, 100),
    quitButton: button(820, 340),
    // In the left and right margins of the demo board.
    titleName: { x: 140, y: 300 },
    titleFontPx: 48,
    titleButton: button(820, 300),
    resultLines: { x: 480, y: 150 },
    resultRetry: button(480, 330),
    resultToTitle: button(480, 440),
};

/** Portrait when the window is taller than wide; landscape otherwise (including a square window). */
export const orientationOf = (width: number, height: number): Orientation =>
    height > width ? 'portrait' : 'landscape';

export const layoutFor = (orientation: Orientation): Layout => (orientation === 'portrait' ? PORTRAIT : LANDSCAPE);

export const pickLayout = (width: number, height: number): Layout => layoutFor(orientationOf(width, height));

export const inRect = (r: Rect, x: number, y: number): boolean =>
    x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/** Centre y of Result's best row: `resultBestGap` under the "最短 M 回" row, which is under the lines row. */
export const resultBestY = (layout: Layout): number =>
    layout.resultLines.y + PARAMS.resultShortestGap + PARAMS.resultBestGap;

/** Cell size for a board of `cols` columns: 80 px at the start, then the cell size of the widest stage reached (66 px, 56 px). */
export const cellSizeOf = (cols: number): number =>
    [...PARAMS.growStages].reverse().find((st) => st.cols <= cols)?.cellSize ?? PARAMS.cellSize;

/** The board cell under a canvas point (`cols` x `rows` is the current board), or null outside the board. */
export function cellAt(layout: Layout, x: number, y: number, cols: number, rows: number = PARAMS.rows): Pt | null {
    const size = cellSizeOf(cols);
    const cx = Math.floor((x - layout.boardX) / size);
    const cy = Math.floor((y - layout.boardY) / size);
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
    return { x: cx, y: cy };
}

/** Which in-game button (if any) a canvas point is on. */
export function buttonAt(layout: Layout, x: number, y: number): 'undo' | 'hint' | 'quit' | null {
    if (inRect(layout.undoButton, x, y)) return 'undo';
    if (inRect(layout.hintButton, x, y)) return 'hint';
    if (inRect(layout.quitButton, x, y)) return 'quit';
    return null;
}

export type Gesture = { kind: 'tap' } | { kind: 'swipe'; dir: Dir };

/**
 * A press-and-release as tap or swipe. A move of at least `minPx` on either axis is a swipe along
 * the axis with the larger movement (a tie goes to the vertical axis).
 */
export function classifyGesture(dx: number, dy: number, minPx: number = PARAMS.swipeMinPx): Gesture {
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax < minPx && ay < minPx) return { kind: 'tap' };
    if (ay >= ax) return { kind: 'swipe', dir: dy > 0 ? 'down' : 'up' };
    return { kind: 'swipe', dir: dx > 0 ? 'right' : 'left' };
}
