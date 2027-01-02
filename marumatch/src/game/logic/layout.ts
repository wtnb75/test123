import { portraitSize, type ScreenSize } from 'screen';
import {
    BOARD_SIZE, CELL_SIZE, CPU_ROW_Y, PLAYER_ROW_BOTTOM, SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH,
    TURN_BAR_BOTTOM, TURN_BAR_WIDTH, TURN_COUNT_BOTTOM, TURN_LIMIT, WIN_SCORE,
    PIP_FIRST_X, PIP_SIZE, PIP_STEP, TITLE_OPTION_GAP, TITLE_OPTION_WIDTH, TITLE_FIGURE_Y, TITLE_LEVEL_Y, TITLE_NAME_Y, TITLE_START_Y,
    RESULT_LABEL_Y, RESULT_MARKS_Y, RESULT_RETRY_Y, RESULT_TITLE_Y,
    BUTTON_WIDTH, RESULT_NEXT_GAP, RESULT_NEXT_MARK_RADIUS,
} from '../params';
import { CPU, type Owner } from './rules';
import { TITLE_CHOICES } from './titleChoice';

export type { ScreenSize };

export interface Point {
    x: number;
    y: number;
}

/** Centers of the score slots. */
export const PIP_X: readonly number[] = Array.from({ length: WIN_SCORE }, (_, i) => PIP_FIRST_X + i * PIP_STEP);

export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, {
        width: SCREEN_WIDTH,
        minHeight: SCREEN_HEIGHT_MIN,
        maxHeight: SCREEN_HEIGHT_MAX,
    });

export const playLayout = (height: number) => {
    const playerRowY = height - PLAYER_ROW_BOTTOM;
    const side = CELL_SIZE * BOARD_SIZE;
    const board = { x: (SCREEN_WIDTH - side) / 2, y: (CPU_ROW_Y + playerRowY - side) / 2, size: side };
    return {
        board,
        /** Center of the board area, where the start reveal shows the first side's mark. */
        reveal: { x: board.x + side / 2, y: board.y + side / 2 },
        countY: height - TURN_COUNT_BOTTOM,
        /** Left end and center of the bar of the remaining turns. */
        bar: { x: (SCREEN_WIDTH - TURN_BAR_WIDTH) / 2, y: height - TURN_BAR_BOTTOM },
        rowY: (owner: Owner) => (owner === CPU ? CPU_ROW_Y : playerRowY),
        cell: (i: number): Point => ({
            x: board.x + (i % BOARD_SIZE) * CELL_SIZE + CELL_SIZE / 2,
            y: board.y + Math.floor(i / BOARD_SIZE) * CELL_SIZE + CELL_SIZE / 2,
        }),
        cellAt: ({ x, y }: Point): number | null => {
            const col = Math.floor((x - board.x) / CELL_SIZE);
            const row = Math.floor((y - board.y) / CELL_SIZE);
            if (col < 0 || row < 0 || col >= BOARD_SIZE || row >= BOARD_SIZE) return null;
            return row * BOARD_SIZE + col;
        },
    };
};

/** Where a popping slot is anchored: the last one by its right edge, so that it does not grow into LAST. */
export const popAnchor = (slot: number): { x: number; originX: number } => (slot === WIN_SCORE - 1
    ? { x: PIP_X[slot] + PIP_SIZE / 2, originX: 1 }
    : { x: PIP_X[slot], originX: 0.5 });

/** Width of the bar of the remaining turns. */
export const turnBarWidth = (turns: number): number => (TURN_BAR_WIDTH * (TURN_LIMIT - turns)) / TURN_LIMIT;

export type PlayLayout = ReturnType<typeof playLayout>;

/** Centers of the Title options, in the order of `TITLE_CHOICES`, in one row centered on the screen. */
export const titleOptionCenters = (): readonly number[] => {
    const count = TITLE_CHOICES.length;
    const step = TITLE_OPTION_WIDTH + TITLE_OPTION_GAP;
    const first = (SCREEN_WIDTH - (step * count - TITLE_OPTION_GAP)) / 2 + TITLE_OPTION_WIDTH / 2;
    return Array.from({ length: count }, (_, i) => first + i * step);
};

export const titleLayout = (height: number) => ({
    nameY: height * TITLE_NAME_Y,
    figureY: height * TITLE_FIGURE_Y,
    levelY: height * TITLE_LEVEL_Y,
    startY: height * TITLE_START_Y,
});

export const resultLayout = (height: number) => ({
    marksY: height * RESULT_MARKS_Y,
    labelY: height * RESULT_LABEL_Y,
    retryY: height * RESULT_RETRY_Y,
    titleY: height * RESULT_TITLE_Y,
    /** The next game's first side, beside RETRY. */
    next: {
        x: SCREEN_WIDTH / 2 + BUTTON_WIDTH / 2 + RESULT_NEXT_GAP + RESULT_NEXT_MARK_RADIUS,
        y: height * RESULT_RETRY_Y,
    },
});
