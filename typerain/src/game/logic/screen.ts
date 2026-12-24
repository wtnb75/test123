// Logical screen size and the "rotate" notice (docs/spec.md "画面の大きさ（論理サイズ）").
import { createRotatePrompt, fitScale, portraitSize, type ScreenSize } from 'screen';
import {
    FIELD_TOP,
    FLOOR_FROM_BOTTOM,
    PROMPT_MAX_FONT_SIZE,
    PROMPT_REAL_FONT_SIZE,
    ROTATE_PROMPT_SCALE,
    SCREEN_HEIGHT_MAX,
    SCREEN_HEIGHT_MIN,
    SCREEN_WIDTH,
    WORD_H,
} from '../params';

export { fitScale };
export type { ScreenSize };

/** Logical size for a viewport: fixed width, height following the viewport's aspect ratio (clamped). */
export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, { width: SCREEN_WIDTH, minHeight: SCREEN_HEIGHT_MIN, maxHeight: SCREEN_HEIGHT_MAX });

export const { rotatePromptScale, promptFontSize } = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: PROMPT_REAL_FONT_SIZE,
    maxFontPx: PROMPT_MAX_FONT_SIZE
});

/** The notice, in two lines. */
export const ROTATE_PROMPT_TEXT = 'ROTATE\n画面を縦にしてください';

/** y of the floor line for a logical height. */
export const floorYFor = (height: number): number => height - FLOOR_FROM_BOTTOM;

/** y of a word's top for its progress p (0 at the top of the field, 1 when its bottom meets the floor). */
export const wordYFor = (p: number, fallDistance: number): number => FIELD_TOP + p * fallDistance;

/** How far a word's top travels from where it appears to where its bottom reaches the floor. */
export const fallDistanceFor = (height: number): number => floorYFor(height) - FIELD_TOP - WORD_H;
