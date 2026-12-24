import { createRotatePrompt, fitScale, portraitSize, type ScreenSize } from 'screen';
import { PROMPT_MAX_FONT_SIZE, PROMPT_REAL_FONT_SIZE, ROTATE_PROMPT_SCALE, SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';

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

/** The notice shown while the viewport is landscape and too small to read; its length sets PROMPT_MAX_FONT_SIZE. */
export const ROTATE_PROMPT_TEXT = '画面を縦にしてください';
/** Where the notice breaks when it doesn't fit one line (a natural break instead of one orphaned character). */
const ROTATE_PROMPT_LINES = ['画面を縦に', 'してください'];
const PROMPT_WRAP_WIDTH = SCREEN_WIDTH - 40;

/** The notice for a font size: one line when 1 em per character fits the wrap width, otherwise two lines. */
export function promptText(fontSize: number): string {
    return ROTATE_PROMPT_TEXT.length * fontSize <= PROMPT_WRAP_WIDTH ? ROTATE_PROMPT_TEXT : ROTATE_PROMPT_LINES.join('\n');
}
