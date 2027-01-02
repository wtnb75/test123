// Screen size and coordinates, in logical pixels.
import { createRotatePrompt, portraitSize, type ScreenSize } from 'screen';
import {
    BOARD_OFFSET, BOARD_SIZE, BOARD_SIZES, CELL_SIZE, DEFAULT_BOARD_SIZE, OPPONENT_CHOICES, ROTATE_PROMPT_SCALE,
    SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH, type BoardSize,
} from '../params';

export type { BoardSize, ScreenSize };

export const BOARD_PIXELS = BOARD_SIZE * CELL_SIZE;
export const BOARD_LEFT = (SCREEN_WIDTH - BOARD_PIXELS) / 2;

/** The board square stays 512 px wide, so a smaller board has bigger cells. */
export const cellSizeOf = (size: BoardSize = DEFAULT_BOARD_SIZE): number => BOARD_PIXELS / size;
/** How much larger than the 8x8 cell this board's cell is: marks and hints grow by this. */
export const cellScaleOf = (size: BoardSize = DEFAULT_BOARD_SIZE): number => cellSizeOf(size) / CELL_SIZE;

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
export const RESULT = {
    labelRight: 222, font: 32, titleX: 304, retryX: 456, buttonWidth: 140, buttonHeight: 66,
    stoneX: 78, stoneRadius: 30, ringRadius: 36, ringWidth: 4, winX: 164,
};

export const TITLE = {
    nameFont: 64,
    stoneRadius: 40,
    blackX: 190,
    whiteX: 350,
    startWidth: 260,
    startHeight: 90,
    startFont: 40,
    /** The 4 / 6 / 8 choice: a square button with a small board picture and the digit. */
    sizeButton: { size: 72, gap: 24, font: 24, board: 32 },
    /** The opponent choice: weak / normal / strong bars and two people in square buttons. */
    levelButton: { size: 64, gap: 16 },
};

/** Centre of the mark on a used cell, from the cell's top-left corner. */
export const USED_MARK_INSET = 11;
export const USED_SLASH = { size: 14, width: 5 };
/** How far below the cell centre the finger starts when it pokes a cell. */
export const FINGER_LIFT = 14;
export const TITLE_ARROW_RADIUS = 30;
/** Board hints at the 8x8 cell size; scaled by `cellScaleOf` on a smaller board. */
export const HINTS = { placeRadius: 10, swapRadius: 13, arrowReach: 11, selectWidth: 4, selectRadiusRatio: 0.45 };

export interface TitleLayout {
    nameY: number;
    /** Between the bottom of the name and the top of the figure. */
    levelY: number;
    figureY: number;
    /** Between the bottom of the figure and the top of START. */
    sizeY: number;
    startY: number;
}

export const titleLayout = (height: number): TitleLayout => {
    const nameY = height * 0.22;
    const figureY = height * 0.47;
    const startY = height * 0.75;
    const levelY = (nameY + TITLE.nameFont / 2 + figureY - TITLE.stoneRadius) / 2;
    const sizeY = (figureY + TITLE.stoneRadius + startY - TITLE.startHeight / 2) / 2;
    return { nameY, levelY, figureY, sizeY, startY };
};

/** Centres of `count` square buttons of `size` with `gap` between them, centred on `centerX`. */
const rowCenters = (centerX: number, count: number, size: number, gap: number): number[] => {
    const step = size + gap;
    const first = centerX - ((count - 1) * step) / 2;
    return Array.from({ length: count }, (_, i) => first + i * step);
};

/** Centres of the 4 / 6 / 8 buttons, in the order of `BOARD_SIZES`. */
export const sizeChoiceCenters = (centerX: number): number[] =>
    rowCenters(centerX, BOARD_SIZES.length, TITLE.sizeButton.size, TITLE.sizeButton.gap);

/** Centres of the opponent buttons, in the order of `OPPONENT_CHOICES`. */
export const opponentChoiceCenters = (centerX: number): number[] =>
    rowCenters(centerX, OPPONENT_CHOICES.length, TITLE.levelButton.size, TITLE.levelButton.gap);

export interface PlayLayout {
    boardTop: number;
    hudY: number;
    resultY: number;
}

export const playLayout = (height: number): PlayLayout => {
    const boardTop = Math.floor((height - BOARD_PIXELS) / 2) + BOARD_OFFSET;
    return { boardTop, hudY: boardTop - 70, resultY: (boardTop + BOARD_PIXELS + height) / 2 };
};

export const cellCenter = (
    layout: PlayLayout,
    cell: number,
    size: BoardSize = DEFAULT_BOARD_SIZE,
): { x: number; y: number } => {
    const cellSize = cellSizeOf(size);
    return {
        x: BOARD_LEFT + (cell % size) * cellSize + cellSize / 2,
        y: layout.boardTop + Math.floor(cell / size) * cellSize + cellSize / 2,
    };
};

export const cellAt = (
    layout: PlayLayout,
    x: number,
    y: number,
    size: BoardSize = DEFAULT_BOARD_SIZE,
): number | null => {
    const cellSize = cellSizeOf(size);
    const column = Math.floor((x - BOARD_LEFT) / cellSize);
    const row = Math.floor((y - layout.boardTop) / cellSize);
    const inside = column >= 0 && column < size && row >= 0 && row < size;
    return inside ? row * size + column : null;
};
