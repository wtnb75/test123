// Screen scale and the "rotate to portrait" notice (docs/spec.md "画面の大きさ（論理サイズ）"). Pure; no Phaser.
import { createRotatePrompt, fitScale as fitSize } from 'screen';
import { H, PROMPT_MAX_FONT_SIZE, PROMPT_REAL_FONT_SIZE, ROTATE_PROMPT_SCALE, W } from '../params';

const prompt = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: PROMPT_REAL_FONT_SIZE,
    maxFontPx: PROMPT_MAX_FONT_SIZE
});
const SIZE = { width: W, height: H };

/** FIT scale of the fixed W x H logical screen inside a viewport. */
export const fitScale = (viewWidth: number, viewHeight: number): number => fitSize(viewWidth, viewHeight, SIZE);

/** The FIT scale when the "rotate" notice should show, otherwise null. */
export const rotatePromptScale = (viewWidth: number, viewHeight: number): number | null =>
    prompt.rotatePromptScale(viewWidth, viewHeight, SIZE);

export const { promptFontSize } = prompt;

export const ROTATE_PROMPT_TEXT = '画面を縦にしてください';
/** Where the notice breaks when it does not fit one line (a natural break, not one orphaned character). */
const ROTATE_PROMPT_LINES = ['画面を縦に', 'してください'];
/** The width the notice may use: promptText and the Scene's word wrap both use it. */
export const PROMPT_WRAP_WIDTH = W - 40;

/** One line when 1 em per character fits the wrap width, otherwise two lines. */
export function promptText(fontSize: number): string {
    return ROTATE_PROMPT_TEXT.length * fontSize <= PROMPT_WRAP_WIDTH ? ROTATE_PROMPT_TEXT : ROTATE_PROMPT_LINES.join('\n');
}
