// Layout and tap routing of the Result screen's buttons (docs/spec.md "Result controls", parameters).

export const RESULT_RETRY_Y = 0.8;
export const RESULT_BUTTON_WIDTH = 0.68;
export const RESULT_RETRY_HEIGHT = 72;
export const RESULT_TITLE_Y = 0.92;
export const RESULT_TITLE_HEIGHT = 72;
export const RESULT_TITLE_PX = 26;

export interface ButtonRect {
    /** Centre. */
    cx: number;
    cy: number;
    width: number;
    height: number;
}

export const retryButtonRect = (width: number, height: number): ButtonRect => ({
    cx: width / 2,
    cy: height * RESULT_RETRY_Y,
    width: width * RESULT_BUTTON_WIDTH,
    height: RESULT_RETRY_HEIGHT
});

export const titleButtonRect = (width: number, height: number): ButtonRect => ({
    cx: width / 2,
    cy: height * RESULT_TITLE_Y,
    width: width * RESULT_BUTTON_WIDTH,
    height: RESULT_TITLE_HEIGHT
});

/** True when (x, y) is inside the rectangle (its edge counts as inside). */
export const inRect = (r: ButtonRect, x: number, y: number): boolean =>
    Math.abs(x - r.cx) <= r.width / 2 && Math.abs(y - r.cy) <= r.height / 2;

export type ResultExit = 'retry' | 'title';

/** What a tap on the Result does: the TITLE button goes back to the Title, anywhere else retries. */
export const resultTapExit = (width: number, height: number, x: number, y: number): ResultExit =>
    inRect(titleButtonRect(width, height), x, y) ? 'title' : 'retry';

/** What a key press (`KeyboardEvent.code`) on the Result does: Enter retries, T goes to the Title; any other key is null. */
export const resultKeyExit = (code: string): ResultExit | null => {
    if (code === 'Enter' || code === 'NumpadEnter') return 'retry';
    if (code === 'KeyT') return 'title';
    return null;
};
