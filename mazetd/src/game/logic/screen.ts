import { createRotatePrompt } from 'screen';
import { PROMPT_MAX_FONT_SIZE, PROMPT_REAL_FONT_SIZE, ROTATE_PROMPT_SCALE } from './config';

// The rotate notice's arithmetic and text (docs/spec.md "画面サイズ"). Pure: no Phaser (the drawing is
// scenes/rotateGuard.ts).
export const { rotatePromptScale, promptFontSize } = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: PROMPT_REAL_FONT_SIZE,
    maxFontPx: PROMPT_MAX_FONT_SIZE
});

/** The notice, in two lines (Japanese has no spaces to break at; 6 characters fit 540 px at the 72 cap). */
export const ROTATE_PROMPT_TEXT = '画面を縦に\nしてください';
