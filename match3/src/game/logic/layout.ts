// Where things sit on the logical screen (docs/spec.md "画面・Scene構成"). Pure arithmetic on the screen height H.
import {
    BUTTON_H,
    CELL,
    COLS,
    DEMO_BOTTOM_FROM_BOTTOM,
    DEMO_CELL_MAX,
    DEMO_CELL_MIN,
    DEMO_PAD,
    DEMO_SIDE_MARGIN,
    DEMO_TOP,
    GROUP_H,
    HUD_GAP,
    HUD_H,
    HUD_SIDE_MARGIN,
    RESULT_BLOCK_GAP,
    RESULT_BLOCK_H,
    RESULT_BUTTON_FROM_BOTTOM,
    RESULT_BUTTON_GAP,
    RESULT_BUTTON_W,
    ROWS,
    SCREEN_WIDTH,
    TITLE_BEST_FROM_BOTTOM,
    TITLE_BUTTON_FROM_BOTTOM,
    TITLE_HELP_FROM_BOTTOM,
    TITLE_MODE_FROM_BOTTOM,
    TITLE_MODE_GAP,
    TITLE_MODE_W,
    TITLE_NAME_Y,
    TITLE_SUB_Y,
} from '../params';
import type { Pos } from './board';

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Top of the HUD + board group, which sits in the vertical middle of the screen. */
export const groupTop = (height: number): number => Math.max(0, Math.floor((height - GROUP_H) / 2));

export function boardRect(height: number): Rect {
    return {
        x: (SCREEN_WIDTH - COLS * CELL) / 2,
        y: groupTop(height) + HUD_H + HUD_GAP,
        w: COLS * CELL,
        h: ROWS * CELL,
    };
}

/** Centre of cell `p` on the screen. */
export const cellCenter = (rect: Rect, p: Pos): { x: number; y: number } => ({
    x: rect.x + p.c * CELL + CELL / 2,
    y: rect.y + p.r * CELL + CELL / 2,
});

export interface HudLayout {
    leftX: number;
    rightX: number;
    centerX: number;
    labelY: number;
    valueY: number;
    bestY: number;
}

export function hudLayout(height: number): HudLayout {
    const top = groupTop(height);
    return {
        leftX: HUD_SIDE_MARGIN,
        rightX: SCREEN_WIDTH - HUD_SIDE_MARGIN,
        centerX: SCREEN_WIDTH / 2,
        labelY: top + 12,
        valueY: top + 42,
        bestY: top + 76,
    };
}

/** The demo window on the Title: `cell` is the demo's cell, `side` the window's side, (`boardX`, `boardY`) the board's corner. */
export interface DemoWindow {
    cell: number;
    side: number;
    x: number;
    y: number;
    boardX: number;
    boardY: number;
}

/** The window between the subtitle and the help lines, or null when its cell would be under `DEMO_CELL_MIN`. */
export function demoWindow(height: number): DemoWindow | null {
    const free = height - DEMO_BOTTOM_FROM_BOTTOM - DEMO_TOP;
    const room = Math.min(free, SCREEN_WIDTH - 2 * DEMO_SIDE_MARGIN);
    const cell = Math.min(Math.floor((room - 2 * DEMO_PAD) / COLS), DEMO_CELL_MAX);
    if (cell < DEMO_CELL_MIN) return null;
    const side = COLS * cell + 2 * DEMO_PAD;
    const x = (SCREEN_WIDTH - side) / 2;
    const y = DEMO_TOP + Math.floor((free - side) / 2);
    return { cell, side, x, y, boardX: x + DEMO_PAD, boardY: y + DEMO_PAD };
}

export interface TitleLayout {
    nameY: number;
    subY: number;
    helpY: number[];
    bestY: number;
    buttonY: number;
    demo: DemoWindow | null;
    /** The STAGE / DAILY mode row between the demo window and the help lines (docs/spec/daily-board.md). */
    modeY: number;
    modeLeftX: number;
    modeRightX: number;
}

/** Name, subtitle, demo window, mode row, help lines, best and START from the top down (docs/spec/title-demo.md). */
export function titleLayout(height: number): TitleLayout {
    const modeSpan = TITLE_MODE_W + TITLE_MODE_GAP;
    return {
        nameY: TITLE_NAME_Y,
        subY: TITLE_SUB_Y,
        helpY: TITLE_HELP_FROM_BOTTOM.map((from) => height - from),
        bestY: height - TITLE_BEST_FROM_BOTTOM,
        buttonY: height - TITLE_BUTTON_FROM_BOTTOM,
        demo: demoWindow(height),
        modeY: height - TITLE_MODE_FROM_BOTTOM,
        modeLeftX: SCREEN_WIDTH / 2 - modeSpan / 2,
        modeRightX: SCREEN_WIDTH / 2 + modeSpan / 2,
    };
}

export interface ResultLayout {
    blockTop: number;
    titleY: number;
    scoreLabelY: number;
    scoreY: number;
    bestY: number;
    buttonY: number;
    leftButtonX: number;
    rightButtonX: number;
}

export function resultLayout(height: number): ResultLayout {
    const buttonY = height - RESULT_BUTTON_FROM_BOTTOM;
    const buttonTop = buttonY - BUTTON_H / 2;
    const blockTop = Math.max(16, Math.floor((buttonTop - RESULT_BLOCK_GAP - RESULT_BLOCK_H) / 2));
    const dx = (RESULT_BUTTON_W + RESULT_BUTTON_GAP) / 2;
    return {
        blockTop,
        titleY: blockTop + 24,
        scoreLabelY: blockTop + 72,
        scoreY: blockTop + 112,
        bestY: blockTop + 170,
        buttonY,
        leftButtonX: SCREEN_WIDTH / 2 - dx,
        rightButtonX: SCREEN_WIDTH / 2 + dx,
    };
}
