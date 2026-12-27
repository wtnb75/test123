import { PARAMS } from '../params';

/** The view (what the player sees) and the board (the grid of holes) for one orientation. */
export interface Layout {
    readonly viewW: number;
    readonly viewH: number;
    readonly cols: number;
    readonly rows: number;
    readonly boardW: number;
    readonly boardH: number;
}

const make = (viewW: number, viewH: number, cols: number, rows: number): Layout => ({
    viewW,
    viewH,
    cols,
    rows,
    boardW: cols * PARAMS.holeSpacing,
    boardH: rows * PARAMS.holeSpacing,
});

/** The default layout: 1024 x 768 view over an 8 x 6 board. */
export const LANDSCAPE: Layout = make(PARAMS.viewW, PARAMS.viewH, PARAMS.boardCols, PARAMS.boardRows);

/**
 * The wide layout for windows at least `wideAspectMin` wide (docs/spec/wide.md): a 1664 x 768 view over the
 * same 8 x 6 board as landscape.
 */
export const WIDE: Layout = make(PARAMS.wideViewW, PARAMS.wideViewH, PARAMS.boardCols, PARAMS.boardRows);

/** The portrait layout for a view `viewH` high: 768 wide over a 6 x 8 board (1920 x 2560). */
export const portraitLayout = (viewH: number): Layout =>
    make(PARAMS.portraitViewW, viewH, PARAMS.portraitBoardCols, PARAMS.portraitBoardRows);

/**
 * The layout of `stage` for the orientation of `base`: keeps the view and swaps in the stage's board grid
 * (docs/spec/stages.md). Stage 1 is the same board as `base`, so existing layouts stay unchanged.
 */
export const stageLayout = (base: Layout, stage: number): Layout => {
    const board = PARAMS.stageBoards[stage - 1];
    return base.viewH > base.viewW
        ? make(base.viewW, base.viewH, board.portraitCols, board.portraitRows)
        : make(base.viewW, base.viewH, board.cols, board.rows);
};

/** The smallest portrait layout, 768 x 1024 (3:4). */
export const PORTRAIT: Layout = portraitLayout(PARAMS.portraitViewHMin);

/**
 * How far to move a menu screen's vertical positions so the group stays centered when the portrait canvas is
 * taller than its minimum (the positions are laid out for 1024 px). 0 in landscape and at the minimum height.
 */
export const verticalOffset = (layout: Layout): number =>
    layout.viewH > layout.viewW ? Math.round((layout.viewH - PARAMS.portraitViewHMin) / 2) : 0;

/**
 * The top inset of the arrow area for `layout`: wide leaves room for the HUD band at the top so arrows
 * never cross the stage name, score or clock (docs/spec/wide.md); the other layouts use `arrowMargin`.
 */
export const arrowTopMargin = (layout: Layout): number =>
    layout.viewW / layout.viewH >= PARAMS.wideAspectMin ? PARAMS.wideArrowTopMargin : PARAMS.arrowMargin;

/**
 * The layout for a window of `width` x `height`. Portrait when the window is strictly taller than wide, with a
 * view height that follows the window shape: round(768 x height / width) (half rounds up), kept within
 * [portraitViewHMin, portraitViewHMax]. Wide when the window is at least `wideAspectMin` times as wide as tall
 * (1664 x 768). Square windows and windows less wide than that are landscape. A window whose size is 0,
 * negative or not a number (e.g. 0 x 0 right after start-up) is landscape too.
 */
export const pickLayout = (width: number, height: number): Layout => {
    const valid = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
    if (!valid) return LANDSCAPE;
    if (height > width) {
        const viewH = Math.round((PARAMS.portraitViewW * height) / width);
        return portraitLayout(Math.min(PARAMS.portraitViewHMax, Math.max(PARAMS.portraitViewHMin, viewH)));
    }
    return width / height >= PARAMS.wideAspectMin ? WIDE : LANDSCAPE;
};
