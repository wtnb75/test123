// Layout of the play screen (`Game`) in logical pixels. The width is fixed; the height follows the
// viewport's aspect ratio, with a minimum. Pure functions, so the numbers can be tested without Phaser.

export const CANVAS_WIDTH = 480;
export const CANVAS_MIN_HEIGHT = 960;

export const TABLE_TOP = 110;
export const ROW_HEIGHT = 56;
export const BUTTON_WIDTH = 72;
export const BUTTON_HEIGHT = 44;
export const BUTTON_CENTERS_X = [40, 120, 200, 280, 360];

/** Result screen (`result-fit`): narrower buttons packed to the left so the value column gets 128 px. */
export const RESULT_TABLE_BUTTON_WIDTH = 64;
export const RESULT_TABLE_BUTTON_CENTERS_X = [36, 104, 172, 240, 308];
/** Gap between the last button and the value column. */
const VALUE_COLUMN_GAP = 8;
/** Right end of the value column on the result screen. */
export const RESULT_VALUE_COLUMN_RIGHT = 476;
/** Gap between the history value and the correct value. */
export const VALUE_PAIR_GAP = 6;

export type TableMode = 'play' | 'result';

export type TableMetrics = {
    buttonWidth: number;
    buttonCenters: number[];
    /** Left edge of the value column. */
    valueX: number;
    /** Right edge of the value column; the same in both modes (only the result screen draws the correct values). */
    valueRight: number;
};

/** Button widths and centres plus the value column of the table, for the play screen or the result screen. */
export function tableMetrics(mode: TableMode): TableMetrics {
    const buttonWidth = mode === 'result' ? RESULT_TABLE_BUTTON_WIDTH : BUTTON_WIDTH;
    const buttonCenters = mode === 'result' ? RESULT_TABLE_BUTTON_CENTERS_X : BUTTON_CENTERS_X;
    const valueX = buttonCenters[buttonCenters.length - 1] + buttonWidth / 2 + VALUE_COLUMN_GAP;
    return { buttonWidth, buttonCenters, valueX, valueRight: RESULT_VALUE_COLUMN_RIGHT };
}

/**
 * Scale (<= 1) that fits the history value and the correct value, side by side with the pair gap,
 * into the result column. 1 when they already fit.
 */
export function valuePairScale(historyWidth: number, correctWidth: number): number {
    const total = historyWidth + correctWidth;
    if (total <= 0) return 1;
    const result = tableMetrics('result');
    const columnWidth = result.valueRight - result.valueX;
    return Math.min(1, (columnWidth - VALUE_PAIR_GAP) / total);
}

/** Scale (<= 1) that fits one value into a column; 1 when it already fits (or the width is unusable). */
export function valueFitScale(valueWidth: number, columnWidth: number): number {
    if (!(valueWidth > 0)) return 1;
    return Math.min(1, columnWidth / valueWidth);
}

/** Top line: level (left), target/start/current (centre), remaining time (right). */
export const TOP_TEXT_SIZE = 26;
export const TOP_TEXT_Y = 14;
export const LEVEL_TEXT_X = 12;
export const TIMER_TEXT_RIGHT_X = 468;
export const HEADER_TEXT_X = 240;
export const HEADER_TEXT_Y = 52;

const STATUS_FROM_BOTTOM = 82;
const SCORE_FROM_BOTTOM = 48;

/** Result-screen button (「最初から」 on a loss, TITLE on a clear): fixed centre y, fits between the table and the status line. */
export const RESULT_BUTTON_X = 240;
export const RESULT_BUTTON_Y = 824;
export const RESULT_BUTTON_WIDTH = 240;
export const RESULT_BUTTON_HEIGHT = 77;

/** Hint button (play only): on the result button's row and height, right of it so a late tap cannot hit `Title`. */
export const HINT_BUTTON_X = 420;
export const HINT_BUTTON_WIDTH = 104;
/** Centre x of the "hint used" note on the top line of a result, between the level and the remaining time. */
export const HINT_USED_TEXT_X = 200;
/** Minimum tap target on screen in CSS px (AGENTS.md 4.6). */
export const MIN_TAP_SIZE = 44;

/** A centred rectangle in logical px. */
export type HintTapArea = {
    x: number;
    y: number;
    width: number;
    height: number;
};

const HINT_RIGHT = HINT_BUTTON_X + HINT_BUTTON_WIDTH / 2;
const TABLE_BOTTOM = TABLE_TOP + 12 * ROW_HEIGHT;
/** Space below the 12-row table inside the minimum canvas (960 − 782 = 178). */
const HINT_LANDSCAPE_MAX_SIZE = CANVAS_MIN_HEIGHT - TABLE_BOTTOM;

/**
 * Tap area of the hint button for a viewport. Portrait keeps the 104 × 77 face.
 * On a landscape screen (`width > height`) whose FIT scale is too small for the 44 px tap target,
 * the tap area grows to at least 44 CSS px on each side, placed right-aligned in the margin below
 * the 12-row table (the visible face does not move; docs/spec.md). `fitScale` is the canvas' actual
 * CSS px per logical px (`Scene.scale.displayScale`); without it, the viewport and the minimum canvas
 * give an estimate that ignores the safe-area padding and a logical height fixed at startup.
 */
export function hintTapArea(
    viewWidth: number,
    viewHeight: number,
    fitScale = Math.min(viewWidth / CANVAS_WIDTH, viewHeight / CANVAS_MIN_HEIGHT),
): HintTapArea {
    const face: HintTapArea = {
        x: HINT_BUTTON_X,
        y: RESULT_BUTTON_Y,
        width: HINT_BUTTON_WIDTH,
        height: RESULT_BUTTON_HEIGHT,
    };
    if (!(viewWidth > 0) || !(viewHeight > 0) || viewWidth <= viewHeight) return face;
    if (!(fitScale > 0)) return face;

    const scale = fitScale;
    if (Math.min(HINT_BUTTON_WIDTH, RESULT_BUTTON_HEIGHT) * scale >= MIN_TAP_SIZE) return face;

    const needed = Math.min(Math.ceil(MIN_TAP_SIZE / scale), HINT_LANDSCAPE_MAX_SIZE);
    const width = Math.max(HINT_BUTTON_WIDTH, needed);
    const height = Math.max(RESULT_BUTTON_HEIGHT, needed);
    return {
        x: HINT_RIGHT - width / 2,
        y: TABLE_BOTTOM + height / 2,
        width,
        height,
    };
}

/** Logical canvas height for a viewport: fit the aspect ratio, never below CANVAS_MIN_HEIGHT. */
export function canvasHeight(viewWidth: number, viewHeight: number): number {
    if (viewWidth <= 0) return CANVAS_MIN_HEIGHT;
    return Math.max(CANVAS_MIN_HEIGHT, (CANVAS_WIDTH * viewHeight) / viewWidth);
}

/** Centre y of table row `index` (0-based). */
export function rowCenterY(index: number): number {
    return TABLE_TOP + ROW_HEIGHT / 2 + index * ROW_HEIGHT;
}

/** Centre y of the status line, measured from the bottom edge. */
export function statusY(height: number): number {
    return height - STATUS_FROM_BOTTOM;
}

/** Centre y of the score line, measured from the bottom edge. */
export function scoreY(height: number): number {
    return height - SCORE_FROM_BOTTOM;
}
