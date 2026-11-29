import type { Point } from './layout';
import { PARAMS } from '../params';

export const RESULT_TITLE_LABEL = 'TITLE';

/** The "TITLE" button on the Result: top-left corner, size, text size and centre, in canvas px. */
export interface ResultTitleRect {
    x: number;
    y: number;
    w: number;
    h: number;
    size: number;
    cx: number;
    cy: number;
}

/** The button's rectangle for a Result whose layout centre is `center` (the same offset in every layout kind). */
export const resultTitleRect = (center: Point): ResultTitleRect => {
    const b = PARAMS.resultTitleButton;
    const cx = center.x;
    const cy = center.y + b.dy;
    return { x: cx - b.w / 2, y: cy - b.h / 2, w: b.w, h: b.h, size: b.size, cx, cy };
};

/** True when a canvas point is inside the button (its edge counts as inside). */
export const inResultTitleButton = (center: Point, px: number, py: number): boolean => {
    const b = resultTitleRect(center);
    return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
};

/** What a tap on the Result does: the button goes back to the Title, anywhere else plays again. */
export const resultTapTarget = (center: Point, px: number, py: number): 'title' | 'game' =>
    inResultTitleButton(center, px, py) ? 'title' : 'game';
