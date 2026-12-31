// Where things sit on Title and Result for a logical height H (docs/spec.md "Title", "Result").
import {
    BUTTON_FROM_BOTTOM,
    BUTTON_H,
    RESULT_BUTTON_GAP,
    RESULT_BUTTON_W,
    SCREEN_WIDTH,
    TITLE_NAME_MIN_Y,
    TRACE_BUTTON_GAP,
    TRACE_BUTTON_W,
} from '../params';

/** Half the glyph height of the 36 px name. */
const TITLE_NAME_HALF = 21;
/** Gap from the name's bottom glyph edge to the demo's top. */
const NAME_TO_DEMO = 6;
/** Gap from the demo's bottom to BEST's top glyph edge. */
const DEMO_TO_BEST = 8;
/** Half the glyph height of the 16 px BEST line. */
const BEST_HALF = 8;
/** Gap from BEST's bottom glyph edge to the START button's top edge. */
const BEST_TO_START = 5;

export interface TitleLayout {
    nameY: number;
    /** Top and bottom of the Title demo's drawing region (the word field and the side column). */
    demoTop: number;
    demoBottom: number;
    bestY: number;
    buttonY: number;
}

/**
 * Title layout: the name at the top (below the game-list link), the demo filling the room down to BEST,
 * and BEST just above the START button. The old 3 help lines are gone; the demo explains the rules.
 */
export function titleLayout(height: number): TitleLayout {
    const nameY = TITLE_NAME_MIN_Y;
    const buttonY = height - BUTTON_FROM_BOTTOM;
    const startTop = buttonY - BUTTON_H / 2;
    const bestY = startTop - BEST_TO_START - BEST_HALF;
    return {
        nameY,
        demoTop: nameY + TITLE_NAME_HALF + NAME_TO_DEMO,
        demoBottom: bestY - BEST_HALF - DEMO_TO_BEST,
        bestY,
        buttonY,
    };
}

export interface ResultButton {
    label: 'RETRY' | 'COPY LOG' | 'TITLE';
    x: number;
}

/**
 * The Result buttons, left to right. With trace on (docs/spec.md "操作仕様"), a narrower COPY LOG takes the
 * middle so the three buttons (3 x 104 + 2 x 8 = 328) still fit the 360 width; without it the two stay as they were.
 */
export function resultButtons(trace: boolean): ResultButton[] {
    if (!trace) {
        const half = (RESULT_BUTTON_W + RESULT_BUTTON_GAP) / 2;
        return [
            { label: 'RETRY', x: SCREEN_WIDTH / 2 - half },
            { label: 'TITLE', x: SCREEN_WIDTH / 2 + half },
        ];
    }
    const step = TRACE_BUTTON_W + TRACE_BUTTON_GAP;
    return [
        { label: 'RETRY', x: SCREEN_WIDTH / 2 - step },
        { label: 'COPY LOG', x: SCREEN_WIDTH / 2 },
        { label: 'TITLE', x: SCREEN_WIDTH / 2 + step },
    ];
}

export interface ResultLayout {
    titleY: number;
    scoreY: number;
    wordsY: number;
    comboY: number;
    bestY: number;
    accuracyY: number;
    newBestY: number;
    buttonY: number;
    /** Centres of the two stat columns: WORDS / BEST on the left, max combo / accuracy on the right. */
    statLeftX: number;
    statRightX: number;
    /** Centre of the RETRY button (left) and of TITLE (right); COPY LOG sits between them when trace is on. */
    retryX: number;
    titleButtonX: number;
    /** Centre of the COPY LOG button, or null when the trace is off (no button then). */
    copyLogX: number | null;
    /** Every button in left-to-right order, as placed for this height. */
    buttons: ResultButton[];
}

export function resultLayout(height: number, trace = false): ResultLayout {
    const buttons = resultButtons(trace);
    return {
        titleY: 34,
        scoreY: 72,
        wordsY: 104,
        comboY: 104,
        bestY: 128,
        accuracyY: 128,
        newBestY: 152,
        buttonY: height - BUTTON_FROM_BOTTOM,
        statLeftX: SCREEN_WIDTH / 4,
        statRightX: (SCREEN_WIDTH * 3) / 4,
        retryX: buttons[0].x,
        titleButtonX: buttons[buttons.length - 1].x,
        copyLogX: trace ? buttons[1].x : null,
        buttons,
    };
}
