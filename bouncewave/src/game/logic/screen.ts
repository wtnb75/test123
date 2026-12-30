import { createRotatePrompt, fitScale, portraitSize, type ScreenSize } from 'screen';
import { ROTATE_ICON, ROTATE_PROMPT_SCALE, SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';

export { fitScale };
export type { ScreenSize };

/** Logical size for a viewport: fixed width, height following the viewport's aspect ratio (clamped). */
export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, { width: SCREEN_WIDTH, minHeight: SCREEN_HEIGHT_MIN, maxHeight: SCREEN_HEIGHT_MAX });

/** The notice is an icon (no text), so the shared font-size settings are unused (the game passes 1). */
export const { rotatePromptScale } = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: 1,
    maxFontPx: 1,
});

/** Bounding box (logical px) of the rotate icon around its centre; it must fit the smallest logical screen. */
export function rotateIconSize(): { width: number; height: number } {
    const reach = ROTATE_ICON.arrowRadius + ROTATE_ICON.stroke + ROTATE_ICON.arrowHead;
    return { width: 2 * reach, height: Math.max(ROTATE_ICON.phoneHeight, 2 * reach) };
}
