// Screen size and small layout arithmetic (pure; no Phaser).
import { portraitSize, type ScreenSize } from 'screen';
import { SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';

export function computeScreenSize(viewWidth: number, viewHeight: number): ScreenSize {
    return portraitSize(viewWidth, viewHeight, {
        width: SCREEN_WIDTH,
        minHeight: SCREEN_HEIGHT_MIN,
        maxHeight: SCREEN_HEIGHT_MAX,
    });
}

export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** `box.x` / `box.y` are its top-left corner. */
export function inBox(x: number, y: number, box: Box): boolean {
    return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
}

/** How far the Title's column moves down on screens taller than the 960 it is laid out for. */
export function titleOffset(height: number): number {
    return Math.max(0, height - 960) / 2;
}

/** Font sizes in logical px: main information and supporting text. */
export const MAIN_FONT = 44;
export const SUB_FONT = 36;

/**
 * HUD rows: SCORE (left) and STAGE (right) on the first row, BEST (left) below, so that a five-digit
 * score and best both fit at MAIN_FONT.
 */
export const HUD = { margin: 10, scoreY: 22, stageY: 24, bestY: 68 };

export const STAGE_BANNER_Y = 420;

/** The result panel (centred on the screen) and the "to title" button on it (y is its top edge). */
export const RESULT_PANEL = { y: 480, w: 500, h: 640 };
export const RESULT_TITLE_BUTTON: Box = { x: 120, y: 630, w: 300, h: 140 };

/** Result layout in logical px: centre y of each block, the row marker and value columns, and the icon size. */
export const RESULT_LAYOUT = {
    headingY: 205,
    rowStartY: 265,
    rowGap: 46,
    iconX: 190,
    rowTextX: 230,
    totalY: 462,
    newBestY: 508,
    retryY: 565,
};
export const RESULT_ICON_SIZE = 36;

/** Pause veil (docs/spec/pause.md): PAUSED above the play badge, centred on the screen height. */
export const PAUSE_LAYOUT = { titleSize: 64, titleOffset: -40, iconSize: 48, iconOffset: 40 } as const;

/** Title layout on a 960-high logical screen; the whole column moves by `titleOffset(height)`. */
export const TITLE_LAYOUT = {
    nameY: 160,
    nameSize: 68,
    figureY: 430,
    bestY: 700,
    startY: 840,
    startW: 400,
    startH: 150,
};

/** Center x for a text of the given width so that it stays on screen. */
export function clampCenter(x: number, width: number): number {
    return Math.max(width / 2, Math.min(SCREEN_WIDTH - width / 2, x));
}
