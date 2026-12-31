import {
    ACTION_AREA_HEIGHT,
    ACTION_BOTTOM_MARGIN,
    BOARD_MARGIN,
    BOARD_SIZE,
    BUTTON_H,
    BUTTON_W,
    CELL,
    HUD_HEIGHT,
    SCREEN_WIDTH,
} from '../params';
import type { Cell } from './board';

export const BOARD_PX = CELL * BOARD_SIZE;
/** Width of the danger hint button in the action row. */
export const DANGER_BUTTON_W = 120;
/** Width of the move hint button in the action row. */
export const HINT_BUTTON_W = 100;
/** Gap between buttons in the action row. */
export const BUTTON_GAP = 8;
/** Side of the square icon buttons (takeback and resignation) in the Game HUD (logical px; 44px on screen at 375). */
export const ICON_BUTTON = 64;
/** Top edge of the icon buttons inside the HUD. */
const ICON_TOP = 12;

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
    /** The takeback icon button, in the top-left corner of the HUD. */
    undo: Rect;
    /** The resignation icon button, in the top-right corner of the HUD. */
    resign: Rect;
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
        undo: { x: BOARD_MARGIN, y: ICON_TOP, w: ICON_BUTTON, h: ICON_BUTTON },
        resign: { x: SCREEN_WIDTH - BOARD_MARGIN - ICON_BUTTON, y: ICON_TOP, w: ICON_BUTTON, h: ICON_BUTTON },
    };
}

export const rectContains = (r: Rect, px: number, py: number): boolean =>
    px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;

export const rectCenter = (r: Rect): { x: number; y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Where the board sits: enough to find cells (Game and Review layouts both have it). */
export interface BoardGeometry {
    boardX: number;
    boardY: number;
}

/** The board cell under a point, or null when the point is outside the board. */
export function cellAt(layout: BoardGeometry, px: number, py: number): Cell | null {
    const x = Math.floor((px - layout.boardX) / CELL);
    const y = Math.floor((py - layout.boardY) / CELL);
    return x >= 0 && y >= 0 && x < BOARD_SIZE && y < BOARD_SIZE ? { x, y } : null;
}

/** Top-left corner of a cell in logical px. */
export const cellOrigin = (layout: BoardGeometry, cell: Cell): { x: number; y: number } => ({
    x: layout.boardX + cell.x * CELL,
    y: layout.boardY + cell.y * CELL,
});

export interface TitleLayout {
    nameY: number;
    helpY: readonly number[];
    button: Rect;
    /** The practice lessons button under START (full board width). */
    lessons: Rect;
    /** The three strength buttons, side by side right above START. */
    weak: Rect;
    normal: Rect;
    strong: Rect;
    /** The two game-mode buttons (CPU / two players), side by side above the strength buttons. */
    modeCpu: Rect;
    modeHotseat: Rect;
}

/** Gap between the strength buttons and START (logical px). */
export const LEVEL_GAP = 16;

export function titleLayout(height: number): TitleLayout {
    const nameY = Math.round(height * 0.2);
    const helpTop = Math.round(height * 0.38);
    const button = { x: BOARD_MARGIN, y: height - 130 - BUTTON_H / 2, w: BUTTON_W, h: BUTTON_H };
    const levelY = button.y - LEVEL_GAP - BUTTON_H;
    const modeY = levelY - LEVEL_GAP - BUTTON_H;
    const third = BUTTON_W / 3;
    const half = (BUTTON_W - BUTTON_GAP) / 2;
    return {
        nameY,
        helpY: [0, 1, 2, 3].map((i) => helpTop + i * 34),
        button,
        lessons: { x: BOARD_MARGIN, y: height - BOARD_MARGIN - BUTTON_H, w: BUTTON_W, h: BUTTON_H },
        weak: { x: BOARD_MARGIN, y: levelY, w: third, h: BUTTON_H },
        normal: { x: BOARD_MARGIN + third, y: levelY, w: third, h: BUTTON_H },
        strong: { x: BOARD_MARGIN + third * 2, y: levelY, w: third, h: BUTTON_H },
        modeCpu: { x: BOARD_MARGIN, y: modeY, w: half, h: BUTTON_H },
        modeHotseat: { x: BOARD_MARGIN + half + BUTTON_GAP, y: modeY, w: half, h: BUTTON_H },
    };
}

/** Vertical distance between the top of one lesson item's button and the next (logical px). */
export const LESSON_ITEM_PITCH = 112;
/** Offset of an item's description line from its button top (logical px). */
export const LESSON_BLURB_OFFSET = 84;
/** Height of the block of three lessons, from the first button top to the last description bottom. */
export const LESSON_LIST_HEIGHT = 318;

export interface LessonItemLayout {
    button: Rect;
    /** Centre y of the one-line description under the button. */
    blurbY: number;
}

export interface LessonsLayout {
    headingY: number;
    introY: number;
    items: readonly LessonItemLayout[];
    /** The back-to-Title button at the bottom. */
    title: Rect;
}

/** Layout of the lesson menu: heading, intro, three items centred above the back button. */
export function lessonsLayout(height: number): LessonsLayout {
    const headingY = 74;
    const introY = 124;
    const title = { x: BOARD_MARGIN, y: height - BOARD_MARGIN - BUTTON_H, w: BUTTON_W, h: BUTTON_H };
    const listMin = 170;
    const top = listMin + Math.floor((title.y - 24 - listMin - LESSON_LIST_HEIGHT) / 2);
    const items = [0, 1, 2].map((i) => {
        const y = top + i * LESSON_ITEM_PITCH;
        return { button: { x: BOARD_MARGIN, y, w: BUTTON_W, h: BUTTON_H }, blurbY: y + LESSON_BLURB_OFFSET };
    });
    return { headingY, introY, items, title };
}

/** Height of the lesson header: title, prompt and feedback, like the Game HUD. */
export const LESSON_HEADER_HEIGHT = HUD_HEIGHT;
/** Width of the "to Title" button sharing the action row with the stone button (logical px). */
export const LESSON_TITLE_BUTTON_W = 168;

export interface LessonLayout {
    /** Centre y of the three header lines: title, prompt, feedback. */
    headerY: readonly [number, number, number];
    boardX: number;
    boardY: number;
    /** The whole action row (the full-width "to Title" button on a lesson without stones). */
    action: Rect;
    /** The stone button on the left of the action row (shown when the lesson has stones). */
    stone: Rect;
    /** The "to Title" button on the right of the action row. */
    title: Rect;
    promote: Rect;
    keep: Rect;
}

/** Layout of the lesson screen: header on top, board centred between it and the action row. */
export function lessonLayout(height: number): LessonLayout {
    const actionY = height - ACTION_BOTTOM_MARGIN - BUTTON_H;
    const boardY = LESSON_HEADER_HEIGHT + Math.max(0, Math.floor((actionY - LESSON_HEADER_HEIGHT - BOARD_PX) / 2));
    const action = { x: BOARD_MARGIN, y: actionY, w: BUTTON_W, h: BUTTON_H };
    const title = {
        x: BOARD_MARGIN + BUTTON_W - LESSON_TITLE_BUTTON_W,
        y: actionY,
        w: LESSON_TITLE_BUTTON_W,
        h: BUTTON_H,
    };
    const stone = {
        x: BOARD_MARGIN,
        y: actionY,
        w: BUTTON_W - LESSON_TITLE_BUTTON_W - BUTTON_GAP,
        h: BUTTON_H,
    };
    const half = (BUTTON_W - BUTTON_GAP) / 2;
    return {
        headerY: [20, 54, 88],
        boardX: BOARD_MARGIN,
        boardY,
        action,
        stone,
        title,
        promote: { x: BOARD_MARGIN, y: actionY, w: half, h: BUTTON_H },
        keep: { x: BOARD_MARGIN + half + BUTTON_GAP, y: actionY, w: half, h: BUTTON_H },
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
    /** Top row: "Post-game review" (left) and "Copy the record" (right). */
    review: Rect;
    copy: Rect;
    /** Bottom row: "Again" (left) and "To title" (right). */
    again: Rect;
    title: Rect;
}

/** Gap between the buttons of the Result grid (logical px, vertical and horizontal). */
const RESULT_BUTTON_GAP = 16;

export function resultLayout(height: number): ResultLayout {
    const winnerY = Math.round(height * 0.2);
    const bottomTop = height - ACTION_BOTTOM_MARGIN - BUTTON_H;
    const topTop = bottomTop - RESULT_BUTTON_GAP - BUTTON_H;
    const w = (BUTTON_W - RESULT_BUTTON_GAP) / 2;
    const rightX = BOARD_MARGIN + w + RESULT_BUTTON_GAP;
    return {
        winnerY,
        levelY: winnerY + 52,
        reasonY: winnerY + 110,
        countsY: winnerY + 158,
        pliesY: winnerY + 196,
        copyStatusY: topTop - 28,
        review: { x: BOARD_MARGIN, y: topTop, w, h: BUTTON_H },
        copy: { x: rightX, y: topTop, w, h: BUTTON_H },
        again: { x: BOARD_MARGIN, y: bottomTop, w, h: BUTTON_H },
        title: { x: rightX, y: bottomTop, w, h: BUTTON_H },
    };
}

/** Height of the two information lines at the top of the Review Scene (logical px). */
export const REVIEW_INFO_HEIGHT = 80;
const REVIEW_ROW_GAP = 8;
/** Widths of the Review navigation buttons, left to right: back, forward, back to the main line, to Result. */
const REVIEW_NAV_WIDTHS = [92, 92, 148, 148] as const;

export interface ReviewLayout {
    /** Centre y of the two information lines (moves / whose turn and stones). */
    hudY: readonly [number, number];
    boardX: number;
    boardY: number;
    /** The stone button (full board width), or the two promotion buttons in the same row. */
    stone: Rect;
    promote: Rect;
    keep: Rect;
    back: Rect;
    forward: Rect;
    main: Rect;
    exit: Rect;
}

/** Layout of the Review Scene: two info lines, the board, the stone row and the navigation row. */
export function reviewLayout(height: number): ReviewLayout {
    const exitY = height - ACTION_BOTTOM_MARGIN - BUTTON_H;
    const stoneY = exitY - REVIEW_ROW_GAP - BUTTON_H;
    const boardY = Math.max(
        REVIEW_INFO_HEIGHT,
        REVIEW_INFO_HEIGHT + Math.floor((stoneY - REVIEW_INFO_HEIGHT - BOARD_PX) / 2),
    );
    const half = (BUTTON_W - BUTTON_GAP) / 2;
    let x = BOARD_MARGIN;
    const nav = REVIEW_NAV_WIDTHS.map((w) => {
        const r: Rect = { x, y: exitY, w, h: BUTTON_H };
        x += w + BUTTON_GAP;
        return r;
    });
    return {
        hudY: [24, 56],
        boardX: BOARD_MARGIN,
        boardY,
        stone: { x: BOARD_MARGIN, y: stoneY, w: BUTTON_W, h: BUTTON_H },
        promote: { x: BOARD_MARGIN, y: stoneY, w: half, h: BUTTON_H },
        keep: { x: BOARD_MARGIN + half + BUTTON_GAP, y: stoneY, w: half, h: BUTTON_H },
        back: nav[0],
        forward: nav[1],
        main: nav[2],
        exit: nav[3],
    };
}

