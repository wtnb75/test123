// Logical screen size (docs/spec.md "画面の大きさ（論理サイズ）").

import { createRotatePrompt, fitScale as fitSize, portraitSize, type ScreenSize } from 'screen';

export const SCREEN_WIDTH_PX = 540;
export const SCREEN_HEIGHT_MIN_PX = 960;
export const SCREEN_HEIGHT_MAX_PX = 1300;

/** The rotate notice (docs/spec.md "画面の大きさ（論理サイズ）"). */
export const ROTATE_PROMPT_SCALE = 0.7;
export const PROMPT_REAL_FONT_SIZE = 18;
/** Full-width glyphs are 1 em wide, so 6 characters ("してください") fit 540 px at 83 px (6 x 83 = 498). */
export const PROMPT_MAX_FONT_SIZE = 83;

export const { rotatePromptScale, promptFontSize } = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: PROMPT_REAL_FONT_SIZE,
    maxFontPx: PROMPT_MAX_FONT_SIZE,
});

/** The notice, in two lines (Japanese has no spaces to break at). */
export const ROTATE_PROMPT_TEXT = '画面を縦に\nしてください';

/** Slot row geometry of the Game Scene (logical px). */
export const SLOT_HEIGHT_PX = 160;
export const SLOT_BOTTOM_MARGIN_PX = 72;

/** The tile stops at y = 320 when the slot row starts at y = 728 (the 540 x 960 layout). */
const READY_Y_BASE_PX = 320;
const READY_SLOT_TOP_BASE_PX = 728;

export type { ScreenSize };

/**
 * The width stays SCREEN_WIDTH_PX; the height follows the viewport's aspect ratio, kept in
 * [SCREEN_HEIGHT_MIN_PX, SCREEN_HEIGHT_MAX_PX]. An unknown (<= 0) size gives the minimum layout.
 */
export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, {
        width: SCREEN_WIDTH_PX,
        minHeight: SCREEN_HEIGHT_MIN_PX,
        maxHeight: SCREEN_HEIGHT_MAX_PX
    });

/** The scale Phaser's Scale.FIT applies (the size comes first here). */
export const fitScale = (size: ScreenSize, viewWidth: number, viewHeight: number): number =>
    fitSize(viewWidth, viewHeight, size);

/** The share of the viewport the canvas leaves empty (the black bars). 0 when the viewport is unknown. */
export function letterboxRatio(size: ScreenSize, viewWidth: number, viewHeight: number): number {
    if (viewWidth <= 0 || viewHeight <= 0) return 0;
    const scale = fitScale(size, viewWidth, viewHeight);
    return 1 - (size.width * scale * size.height * scale) / (viewWidth * viewHeight);
}

/** How far to move a 540 x 960 layout down to centre it on a taller screen. */
export function centeredOffsetY(screenHeight: number, designHeight: number): number {
    return Math.max(0, (screenHeight - designHeight) / 2);
}

/** The y where the falling tile stops, from the y of the top of the slot row (400 px/s fall speed is unchanged). */
export function tileReadyY(slotTop: number): number {
    return Math.round((slotTop * READY_Y_BASE_PX) / READY_SLOT_TOP_BASE_PX);
}
