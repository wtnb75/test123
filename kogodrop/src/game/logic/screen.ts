// Logical screen size (docs/spec.md "画面の大きさ（論理サイズ）").

export const SCREEN_WIDTH_PX = 540;
export const SCREEN_HEIGHT_MIN_PX = 960;
export const SCREEN_HEIGHT_MAX_PX = 1300;

/** Slot row geometry of the Game Scene (logical px). */
export const SLOT_HEIGHT_PX = 160;
export const SLOT_BOTTOM_MARGIN_PX = 72;

/** The tile stops at y = 320 when the slot row starts at y = 728 (the 540 x 960 layout). */
const READY_Y_BASE_PX = 320;
const READY_SLOT_TOP_BASE_PX = 728;

export interface ScreenSize {
    width: number;
    height: number;
}

/**
 * The width stays SCREEN_WIDTH_PX; the height follows the viewport's aspect ratio, kept in
 * [SCREEN_HEIGHT_MIN_PX, SCREEN_HEIGHT_MAX_PX]. An unknown (<= 0) size gives the minimum layout.
 */
export function computeScreenSize(viewWidth: number, viewHeight: number): ScreenSize {
    if (viewWidth <= 0 || viewHeight <= 0) return { width: SCREEN_WIDTH_PX, height: SCREEN_HEIGHT_MIN_PX };
    const height = Math.round((SCREEN_WIDTH_PX * viewHeight) / viewWidth);
    return { width: SCREEN_WIDTH_PX, height: Math.min(Math.max(height, SCREEN_HEIGHT_MIN_PX), SCREEN_HEIGHT_MAX_PX) };
}

/** The scale Phaser's Scale.FIT applies: the smaller of the two axis ratios. */
export function fitScale(size: ScreenSize, viewWidth: number, viewHeight: number): number {
    return Math.min(viewWidth / size.width, viewHeight / size.height);
}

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
