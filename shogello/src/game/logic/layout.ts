import {
    ACTION_AREA_HEIGHT,
    ACTION_BOTTOM_MARGIN,
    BOARD_MARGIN,
    BOARD_SIZE,
    BUTTON_H,
    BUTTON_W,
    CELL,
    HUD_HEIGHT,
} from '../params';
import type { Cell } from './board';

export const BOARD_PX = CELL * BOARD_SIZE;
/** Width of the danger hint button in the action row. */
export const DANGER_BUTTON_W = 120;
/** Width of the move hint button in the action row. */
export const HINT_BUTTON_W = 100;
/** Gap between buttons in the action row. */
export const BUTTON_GAP = 8;

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface GameLayout {
    boardX: number;
    boardY: number;
    /** Centre y of the three HUD lines. */
    hudY: readonly [number, number, number];
    /** The button row at the bottom (the stone button, or the two promotion buttons, or the end message). */
    action: Rect;
    stone: Rect;
    /** The move hint toggle, between the stone and danger buttons (hidden while promoting). */
    hint: Rect;
    /** The danger hint toggle, to the right of the hint button (hidden while promoting). */
    danger: Rect;
    promote: Rect;
    keep: Rect;
}

/** Layout of the Game Scene for a logical height: HUD on top, the board centred between HUD and buttons. */
export function gameLayout(height: number): GameLayout {
    const actionTop = height - ACTION_AREA_HEIGHT;
    const boardY = HUD_HEIGHT + Math.max(0, Math.floor((actionTop - HUD_HEIGHT - BOARD_PX) / 2));
    const y = height - ACTION_BOTTOM_MARGIN - BUTTON_H;
    const half = (BUTTON_W - BUTTON_GAP) / 2;
    const stoneW = BUTTON_W - DANGER_BUTTON_W - HINT_BUTTON_W - BUTTON_GAP * 2;
    const hintX = BOARD_MARGIN + stoneW + BUTTON_GAP;
    return {
        boardX: BOARD_MARGIN,
        boardY,
        hudY: [20, 54, 88],
        action: { x: BOARD_MARGIN, y, w: BUTTON_W, h: BUTTON_H },
        stone: { x: BOARD_MARGIN, y, w: stoneW, h: BUTTON_H },
        hint: { x: hintX, y, w: HINT_BUTTON_W, h: BUTTON_H },
        danger: { x: BOARD_MARGIN + BUTTON_W - DANGER_BUTTON_W, y, w: DANGER_BUTTON_W, h: BUTTON_H },
        promote: { x: BOARD_MARGIN, y, w: half, h: BUTTON_H },
        keep: { x: BOARD_MARGIN + half + BUTTON_GAP, y, w: half, h: BUTTON_H },
    };
}

export const rectContains = (r: Rect, px: number, py: number): boolean =>
    px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;

export const rectCenter = (r: Rect): { x: number; y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** The board cell under a point, or null when the point is outside the board. */
export function cellAt(layout: GameLayout, px: number, py: number): Cell | null {
    const x = Math.floor((px - layout.boardX) / CELL);
    const y = Math.floor((py - layout.boardY) / CELL);
    return x >= 0 && y >= 0 && x < BOARD_SIZE && y < BOARD_SIZE ? { x, y } : null;
}

/** Top-left corner of a cell in logical px. */
export const cellOrigin = (layout: GameLayout, cell: Cell): { x: number; y: number } => ({
    x: layout.boardX + cell.x * CELL,
    y: layout.boardY + cell.y * CELL,
});

export interface TitleLayout {
    nameY: number;
    helpY: readonly number[];
    button: Rect;
    /** The three strength buttons, side by side right above START. */
    weak: Rect;
    normal: Rect;
    strong: Rect;
}

/** Gap between the strength buttons and START (logical px). */
export const LEVEL_GAP = 16;

export function titleLayout(height: number): TitleLayout {
    const nameY = Math.round(height * 0.2);
    const helpTop = Math.round(height * 0.38);
    const button = { x: BOARD_MARGIN, y: height - 130 - BUTTON_H / 2, w: BUTTON_W, h: BUTTON_H };
    const levelY = button.y - LEVEL_GAP - BUTTON_H;
    const third = BUTTON_W / 3;
    return {
        nameY,
        helpY: [0, 1, 2, 3].map((i) => helpTop + i * 34),
        button,
        weak: { x: BOARD_MARGIN, y: levelY, w: third, h: BUTTON_H },
        normal: { x: BOARD_MARGIN + third, y: levelY, w: third, h: BUTTON_H },
        strong: { x: BOARD_MARGIN + third * 2, y: levelY, w: third, h: BUTTON_H },
    };
}

export interface ResultLayout {
    winnerY: number;
    /** Centre y of the opponent CPU strength line, right under the winner. */
    levelY: number;
    reasonY: number;
    countsY: number;
    pliesY: number;
    /** Centre y of the line that says the record was copied. */
    copyStatusY: number;
    /** "Copy the record", above the again button. */
    copy: Rect;
    again: Rect;
    title: Rect;
}

/** Gap between the stacked buttons of the Result (logical px). */
const RESULT_BUTTON_GAP = 16;

export function resultLayout(height: number): ResultLayout {
    const winnerY = Math.round(height * 0.2);
    const titleTop = height - ACTION_BOTTOM_MARGIN - BUTTON_H;
    const againTop = titleTop - RESULT_BUTTON_GAP - BUTTON_H;
    const copyTop = againTop - RESULT_BUTTON_GAP - BUTTON_H;
    return {
        winnerY,
        levelY: winnerY + 52,
        reasonY: winnerY + 110,
        countsY: winnerY + 158,
        pliesY: winnerY + 196,
        copyStatusY: copyTop - 28,
        copy: { x: BOARD_MARGIN, y: copyTop, w: BUTTON_W, h: BUTTON_H },
        again: { x: BOARD_MARGIN, y: againTop, w: BUTTON_W, h: BUTTON_H },
        title: { x: BOARD_MARGIN, y: titleTop, w: BUTTON_W, h: BUTTON_H },
    };
}

