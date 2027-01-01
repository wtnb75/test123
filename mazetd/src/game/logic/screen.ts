import { createRotatePrompt } from 'screen';
import { CANVAS_H, CANVAS_W, ROTATE_PROMPT_SCALE } from './config';

// The rotate notice's arithmetic (docs/spec.md "画面サイズ"). The notice is an icon (a phone with a turning
// arrow), so the shared font sizes are unused. Pure: no Phaser (the drawing is scenes/rotateGuard.ts).
const prompt = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: 1,
    maxFontPx: 1
});
const SIZE = { width: CANVAS_W, height: CANVAS_H };

/** The FIT scale when the rotate notice should show, otherwise null. */
export function rotatePromptScale(viewWidth: number, viewHeight: number): number | null {
    return prompt.rotatePromptScale(viewWidth, viewHeight, SIZE);
}
