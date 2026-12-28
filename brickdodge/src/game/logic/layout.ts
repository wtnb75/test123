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
export const HUD = { margin: 10, y: 26, stageY: 68 };
export const HINT_Y = 922;
export const STAGE_BANNER_Y = 420;
export const RESULT_PANEL = { y: 480, w: 500, h: 640, textY: 355, retryY: 570 };
/** The "to title" button on the result panel. */
export const RESULT_TITLE_BUTTON: Box = { x: 120, y: 630, w: 300, h: 140 };

/** Center x for a text of the given width so that it stays on screen. */
export function clampCenter(x: number, width: number): number {
    return Math.max(width / 2, Math.min(SCREEN_WIDTH - width / 2, x));
}
