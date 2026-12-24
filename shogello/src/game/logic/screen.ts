import { createRotatePrompt, fitScale, portraitSize, type ScreenSize } from 'screen';
import {
    PROMPT_MAX_FONT_SIZE,
    PROMPT_REAL_FONT_SIZE,
    ROTATE_PROMPT_SCALE,
    SCREEN_HEIGHT_MAX,
    SCREEN_HEIGHT_MIN,
    SCREEN_WIDTH,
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

/** The notice, in two lines (Japanese has no spaces to break at). */
export const ROTATE_PROMPT_TEXT = '画面を縦に\nしてください';
