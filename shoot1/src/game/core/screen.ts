import { createRotatePrompt, fitScale } from 'screen';
import {
    PROMPT_MAX_FONT_SIZE,
    PROMPT_REAL_FONT_SIZE,
    ROTATE_PROMPT_SCALE
} from './constants';

// The rotate notice's arithmetic and text (docs/spec.md「画面の大きさと回転の案内」) and the
// readable text sizes on portrait phones. Pure: no Phaser (the drawing is scenes/rotateGuard.ts).

export { fitScale };

/** The FIT scale when the viewport is landscape and too small to read, otherwise null (threshold 0.7). */
export const { rotatePromptScale, promptFontSize } = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: PROMPT_REAL_FONT_SIZE,
    maxFontPx: PROMPT_MAX_FONT_SIZE
});

/** The notice, in two lines (Japanese has no spaces to break at; both fit 480 px at the cap). */
export const ROTATE_PROMPT_TEXT = '画面を縦に\nしてください';
