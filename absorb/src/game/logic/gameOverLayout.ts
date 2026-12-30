import { GAMEOVER_TITLE_H, GAMEOVER_TITLE_OFFSET, GAMEOVER_TITLE_W } from './constants';
import type { ScreenSize } from './screen';

/** Logical font sizes on the game-over screen (docs/spec.md, GameOver screen). */
export const GAMEOVER_HEADER_FONT_SIZE = 56;
/** Large enough that the breakdown rows stay at least 14 px on the smallest screen (667×310 viewport). */
export const GAMEOVER_ROW_FONT_SIZE = 36;
export const GAMEOVER_TOTAL_FONT_SIZE = 40;
export const GAMEOVER_BEST_FONT_SIZE = 30;
export const GAMEOVER_HINT_FONT_SIZE = 22;
export const GAMEOVER_TITLE_FONT_SIZE = 22;

/** Vertical pitch between the centres of the breakdown rows (logical px). */
export const GAMEOVER_ROW_SPACING = 46;

/** Column anchors relative to a column's centre: name (left-aligned), count (left-aligned), points (right-aligned). */
export const GAMEOVER_NAME_X = -230;
export const GAMEOVER_COUNT_X = -10;
export const GAMEOVER_POINTS_X = 230;

/** Vertical anchors relative to the screen centre: header, table top, and the gaps below the table. */
const HEADER_TOP_OFFSET = 280;
const TABLE_TOP_OFFSET = 200;
const GAP_TABLE_TO_TOTAL = 16;
const GAP_TOTAL_TO_BEST = 50;
const GAP_BEST_TO_NEW_BEST = 40;
const GAP_NEW_BEST_TO_HINT = 44;

/** Centre of one breakdown row: the column centre horizontally and the row centre vertically. */
export interface GameOverRowSlot {
    x: number;
    y: number;
}

export interface GameOverLayout {
    centerX: number;
    headerY: number;
    /** One slot per table line, in table order (left column top to bottom, then right column). */
    rows: GameOverRowSlot[];
    totalY: number;
    bestY: number;
    newBestY: number;
    hintY: number;
    titleCenterY: number;
    titleLeft: number;
    titleTop: number;
    titleWidth: number;
    titleHeight: number;
    /** Whether the breakdown is laid out in two columns (landscape screens). */
    twoColumns: boolean;
}

/**
 * Places the game-over screen (docs/spec.md, GameOver screen). Portrait keeps the breakdown in one
 * centred column; landscape splits it into two columns, the first ceil(n/2) lines on the left and the
 * rest on the right, both starting at the same top, with the total and everything below the longer column.
 */
export function computeGameOverLayout(screen: ScreenSize, lineCount: number): GameOverLayout {
    const centerX = Math.round(screen.width / 2);
    const centerY = Math.round(screen.height / 2);
    const twoColumns = screen.width > screen.height;
    const leftCount = twoColumns ? Math.ceil(lineCount / 2) : lineCount;
    const leftX = Math.round(screen.width / 4);
    const rightX = Math.round((screen.width * 3) / 4);
    const tableTop = centerY - TABLE_TOP_OFFSET;
    const rows: GameOverRowSlot[] = [];
    for (let i = 0; i < lineCount; i++) {
        if (!twoColumns) {
            rows.push({ x: centerX, y: tableTop + i * GAMEOVER_ROW_SPACING });
        } else if (i < leftCount) {
            rows.push({ x: leftX, y: tableTop + i * GAMEOVER_ROW_SPACING });
        } else {
            rows.push({ x: rightX, y: tableTop + (i - leftCount) * GAMEOVER_ROW_SPACING });
        }
    }
    const tableBottomY = tableTop + leftCount * GAMEOVER_ROW_SPACING;
    const totalY = tableBottomY + GAP_TABLE_TO_TOTAL;
    const bestY = totalY + GAP_TOTAL_TO_BEST;
    const newBestY = bestY + GAP_BEST_TO_NEW_BEST;
    const hintY = newBestY + GAP_NEW_BEST_TO_HINT;
    const titleCenterY = hintY + GAMEOVER_TITLE_OFFSET;
    return {
        centerX,
        headerY: centerY - HEADER_TOP_OFFSET,
        rows,
        totalY,
        bestY,
        newBestY,
        hintY,
        titleCenterY,
        titleLeft: centerX - GAMEOVER_TITLE_W / 2,
        titleTop: titleCenterY - GAMEOVER_TITLE_H / 2,
        titleWidth: GAMEOVER_TITLE_W,
        titleHeight: GAMEOVER_TITLE_H,
        twoColumns
    };
}
