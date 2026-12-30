// Screen size and coordinates, in logical pixels.
import { createRotatePrompt, portraitSize, type ScreenSize } from 'screen';
import {
    BOARD_OFFSET, BOARD_SIZE, CELL_SIZE, ROTATE_PROMPT_SCALE, SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH,
} from '../params';

export type { ScreenSize };

export const BOARD_PIXELS = BOARD_SIZE * CELL_SIZE;
export const BOARD_LEFT = (SCREEN_WIDTH - BOARD_PIXELS) / 2;

export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, {
        width: SCREEN_WIDTH,
        minHeight: SCREEN_HEIGHT_MIN,
        maxHeight: SCREEN_HEIGHT_MAX,
    });

// The prompt is a picture, so the font sizes are unused.
const prompt = createRotatePrompt({ threshold: ROTATE_PROMPT_SCALE, realFontPx: 1, maxFontPx: 1 });

/** Judged with the size this viewport would get now, not with the one a Scene started with. */
export const needsRotate = (viewWidth: number, viewHeight: number): boolean =>
    prompt.rotatePromptScale(viewWidth, viewHeight, computeScreenSize(viewWidth, viewHeight)) !== null;

/** The Title is rebuilt when a usable viewport asks for another height than the current one. */
export const titleNeedsRebuild = (viewWidth: number, viewHeight: number, height: number): boolean =>
    viewWidth > 0 && viewHeight > 0 && !needsRotate(viewWidth, viewHeight)
    && computeScreenSize(viewWidth, viewHeight).height !== height;

/** Horizontal positions and sizes of the HUD, the PASS notice and the result row. */
export const HUD = { blackIconX: 90, blackCountX: 140, whiteCountX: 400, whiteIconX: 450, iconRadius: 30, countFont: 40 };
/** Who plays which colour: a person next to Black, a chip next to White. */
export const PLAYERS = { personX: 230, cpuX: 310, size: 32 };
export const TURN_RING = { radius: 42, width: 5 };
/** How much the stone of the side to move grows in its pulse. */
export const PULSE_SCALE = 1.25;
/** How much a count grows when it has just changed. */
export const COUNT_BUMP_SCALE = 1.3;
export const PASS = { iconX: -110, textX: 30, iconRadius: 24, font: 64, panelWidth: 320, panelHeight: 110 };
export const RESULT = { labelRight: 222, font: 32, titleX: 304, retryX: 456, buttonWidth: 140, buttonHeight: 66 };

export const TITLE = {
    nameFont: 64,
    stoneRadius: 40,
    blackX: 190,
    whiteX: 350,
    startWidth: 260,
    startHeight: 90,
    startFont: 40,
};

/** Centre of the mark on a used cell, from the cell's top-left corner. */
export const USED_MARK_INSET = 11;
export const USED_SLASH = { size: 14, width: 5 };
/** How far below the cell centre the finger starts when it pokes a cell. */
export const FINGER_LIFT = 14;
export const TITLE_ARROW_RADIUS = 30;

export const titleLayout = (height: number): { nameY: number; figureY: number; startY: number } => ({
    nameY: height * 0.22,
    figureY: height * 0.47,
    startY: height * 0.75,
});

export interface PlayLayout {
    boardTop: number;
    hudY: number;
    resultY: number;
}

export const playLayout = (height: number): PlayLayout => {
    const boardTop = Math.floor((height - BOARD_PIXELS) / 2) + BOARD_OFFSET;
    return { boardTop, hudY: boardTop - 70, resultY: (boardTop + BOARD_PIXELS + height) / 2 };
};

export const cellCenter = (layout: PlayLayout, cell: number): { x: number; y: number } => ({
    x: BOARD_LEFT + (cell % BOARD_SIZE) * CELL_SIZE + CELL_SIZE / 2,
    y: layout.boardTop + Math.floor(cell / BOARD_SIZE) * CELL_SIZE + CELL_SIZE / 2,
});

export const cellAt = (layout: PlayLayout, x: number, y: number): number | null => {
    const column = Math.floor((x - BOARD_LEFT) / CELL_SIZE);
    const row = Math.floor((y - layout.boardTop) / CELL_SIZE);
    const inside = column >= 0 && column < BOARD_SIZE && row >= 0 && row < BOARD_SIZE;
    return inside ? row * BOARD_SIZE + column : null;
};
