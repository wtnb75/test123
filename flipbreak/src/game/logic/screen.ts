// Screen scale and the "rotate to portrait" notice (docs/spec.md "画面の大きさ（論理サイズ）"). Pure; no Phaser.
import { createRotatePrompt, fitScale as fitSize } from 'screen';
import { H, ROTATE_ICON, ROTATE_PROMPT_SCALE, W } from '../params';

/** The notice is an icon (no text), so the shared font-size settings are unused (the game passes 1). */
const prompt = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: 1,
    maxFontPx: 1,
});
const SIZE = { width: W, height: H };

/** FIT scale of the fixed W x H logical screen inside a viewport. */
export const fitScale = (viewWidth: number, viewHeight: number): number => fitSize(viewWidth, viewHeight, SIZE);

/** The FIT scale when the "rotate" notice should show, otherwise null. */
export const rotatePromptScale = (viewWidth: number, viewHeight: number): number | null =>
    prompt.rotatePromptScale(viewWidth, viewHeight, SIZE);

/** The notice's icon in logical px is in `ROTATE_ICON` (params); this is its bounding box around the centre. */
export function rotateIconSize(): { width: number; height: number } {
    const reach = ROTATE_ICON.arrowRadius + ROTATE_ICON.stroke + ROTATE_ICON.arrowHead;
    return { width: 2 * reach, height: Math.max(ROTATE_ICON.phoneHeight, 2 * reach) };
}
