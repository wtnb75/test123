import { BOARD_LEFT, BOARD_TOP, CANVAS_W, CELL, GRID_COLS, GRID_ROWS, SPEED_W, START_H, START_W, TOOL_GAP, TOOL_H, TOOL_W } from './config';
import type { CellPos } from './board';

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export type Tool = 'wall' | 'turret' | 'slow' | 'splash' | 'sell';
export type ButtonId = Tool | 'start' | 'speed';
export type TowerButtonId = 'upgrade' | 'close';

export const BOARD_RECT: Rect = { x: BOARD_LEFT, y: BOARD_TOP, w: GRID_COLS * CELL, h: GRID_ROWS * CELL };

const PANEL_TOP = BOARD_TOP + GRID_ROWS * CELL;
const PANEL_PAD = 16;
const START_GAP = 8;
const TOOL_Y = PANEL_TOP + PANEL_PAD;
const START_Y = TOOL_Y + TOOL_H + START_GAP;
// Five tools with 2 px of margin on each side: 5 × 104 + 4 × 4 + 2 × 2 = 540.
const TOOLS_LEFT = (CANVAS_W - (TOOL_W * 5 + TOOL_GAP * 4)) / 2;

function toolRect(index: number): Rect {
    return { x: TOOLS_LEFT + index * (TOOL_W + TOOL_GAP), y: TOOL_Y, w: TOOL_W, h: TOOL_H };
}

export const BUTTONS: Readonly<Record<ButtonId, Rect>> = {
    wall: toolRect(0),
    turret: toolRect(1),
    slow: toolRect(2),
    splash: toolRect(3),
    sell: toolRect(4),
    start: { x: BOARD_LEFT, y: START_Y, w: START_W, h: START_H },
    speed: { x: BOARD_LEFT + START_W + START_GAP, y: START_Y, w: SPEED_W, h: START_H }
};

/** The second-row buttons shown instead of Start and Speed while a tower is selected (same rects). */
export const TOWER_BUTTONS: Readonly<Record<TowerButtonId, Rect>> = {
    upgrade: { ...BUTTONS.start },
    close: { ...BUTTONS.speed }
};

const TOOL_ORDER: readonly Tool[] = ['wall', 'turret', 'slow', 'splash', 'sell'];
const NORMAL_ROW2: readonly ButtonId[] = ['start', 'speed'];
export const TOWER_BUTTON_ORDER: readonly TowerButtonId[] = ['upgrade', 'close'];

export function contains(rect: Rect, x: number, y: number): boolean {
    return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

/** Board cell under a screen point, or null outside the board. */
export function pointToCell(x: number, y: number): CellPos | null {
    if (!contains(BOARD_RECT, x, y)) return null;
    return {
        col: Math.floor((x - BOARD_RECT.x) / CELL),
        row: Math.floor((y - BOARD_RECT.y) / CELL)
    };
}

/** Top of an enemy's HP bar: above its body, but never above the board (the frame above it would hide the bar at S). */
export const HP_BAR_GAP = 8;
export const HP_BAR_BOARD_MARGIN = 2;
export function hpBarTop(centerY: number, radius: number): number {
    return Math.max(centerY - radius - HP_BAR_GAP, BOARD_RECT.y + HP_BAR_BOARD_MARGIN);
}

/**
 * Font size that makes text of `widthAtMax` px (measured at `maxSize`) fit in `limit` px:
 * `maxSize` when it already fits, otherwise scaled down, but never below `minSize`.
 */
export function fittedFontSize(widthAtMax: number, maxSize: number, minSize: number, limit: number): number {
    if (widthAtMax <= limit) return maxSize;
    return Math.max(minSize, (maxSize * limit) / widthAtMax);
}

export function cellCenterX(col: number): number {
    return BOARD_RECT.x + col * CELL + CELL / 2;
}

export function cellCenterY(row: number): number {
    return BOARD_RECT.y + row * CELL + CELL / 2;
}

export function buttonAt(x: number, y: number, towerPanel = false): ButtonId | TowerButtonId | null {
    for (const id of TOOL_ORDER) {
        if (contains(BUTTONS[id], x, y)) return id;
    }
    if (towerPanel) {
        for (const id of TOWER_BUTTON_ORDER) {
            if (contains(TOWER_BUTTONS[id], x, y)) return id;
        }
    } else {
        for (const id of NORMAL_ROW2) {
            if (contains(BUTTONS[id], x, y)) return id;
        }
    }
    return null;
}
