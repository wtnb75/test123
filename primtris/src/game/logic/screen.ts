/**
 * Logical screen size (docs/spec.md "logical size"): the width is fixed and the height follows the
 * viewport's aspect ratio (clamped), so that `Scale.FIT` leaves few black bars. Pure, no Phaser.
 */

import { fitScale, portraitSize, type ScreenSize } from 'screen';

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

export { fitScale };
export type { ScreenSize };

/** Logical size for a viewport: fixed width, height following the viewport's aspect ratio (clamped). */
export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, { width: SCREEN_WIDTH, minHeight: SCREEN_HEIGHT_MIN, maxHeight: SCREEN_HEIGHT_MAX });

/** The share (0..1) of the viewport's area that the black bars take after FIT. */
export const blackBarRatio = (viewWidth: number, viewHeight: number, size: ScreenSize): number => {
    if (viewWidth <= 0 || viewHeight <= 0) {
        return 0;
    }

    const scale = fitScale(viewWidth, viewHeight, size);

    return 1 - (size.width * scale * size.height * scale) / (viewWidth * viewHeight);
};
