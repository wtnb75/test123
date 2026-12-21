/**
 * Logical screen size (docs/spec.md "論理サイズ"): the width is fixed and the height follows the
 * viewport's aspect ratio (clamped), so that `Scale.FIT` leaves few black bars. Pure, no Phaser.
 */

export const SCREEN_WIDTH = 540;
/** The lowest height at which a 4-digit number, the log and the boxes still do not overlap. */
export const SCREEN_HEIGHT_MIN = 880;
/** Keeps 390 x 844 (height 1169) within 15% black bars. */
export const SCREEN_HEIGHT_MAX = 1170;

/**
 * The falling number's entry, measured from the top edge: it does not depend on the logical height,
 * so the speed and the distance feel the same on every screen.
 */
export const ENTRY_FALL_SPEED = 720;
export const READY_Y = 220;

/** Time (s) of the entry fall from the top edge to READY; independent of the logical height. */
export const entryFallSeconds = (): number => READY_Y / ENTRY_FALL_SPEED;

export interface ScreenSize {
    width: number;
    height: number;
}

/** Logical size for a viewport: fixed width, height following the viewport's aspect ratio (clamped). */
export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize => {
    const valid = viewWidth > 0 && viewHeight > 0;
    const raw = valid ? Math.round((SCREEN_WIDTH * viewHeight) / viewWidth) : SCREEN_HEIGHT_MIN;

    return { width: SCREEN_WIDTH, height: Math.min(Math.max(raw, SCREEN_HEIGHT_MIN), SCREEN_HEIGHT_MAX) };
};

/** FIT scale of a logical size inside a viewport. */
export const fitScale = (viewWidth: number, viewHeight: number, size: ScreenSize): number =>
    Math.min(viewWidth / size.width, viewHeight / size.height);

/** The share (0..1) of the viewport's area that the black bars take after FIT. */
export const blackBarRatio = (viewWidth: number, viewHeight: number, size: ScreenSize): number => {
    if (viewWidth <= 0 || viewHeight <= 0) {
        return 0;
    }

    const scale = fitScale(viewWidth, viewHeight, size);

    return 1 - (size.width * scale * size.height * scale) / (viewWidth * viewHeight);
};
