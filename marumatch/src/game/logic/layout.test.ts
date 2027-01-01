import { describe, expect, it } from 'vitest';
import { PIP_POP_SCALE, TITLE_OPTION_GAP, TITLE_OPTION_HEIGHT, TITLE_OPTION_WIDTH, CPU_ROW_Y, TURN_BAND_HEIGHT, TURN_BAR_HEIGHT, TURN_BAR_WIDTH, LAST_FRAME_WIDTH, TILE_MARGIN,
    ACTIVE_MARK_RADIUS, BUTTON_HEIGHT, BUTTON_WIDTH, FIGURE_RADIUS, LAST_FONT, LAST_PULSE_SCALE, LAST_X, PIP_SIZE, PIP_STROKE, RESULT_MARK_GAP, SCREEN_WIDTH, TURN_COUNT_FONT, MARK_LINE_RATIO, MARK_PULSE_SCALE, RESULT_LABEL_FONT,
    RESULT_MARK_RADIUS, RESULT_NEXT_MARK_RADIUS, START_REVEAL_PULSE_SCALE, START_REVEAL_RADIUS, TITLE_FONT,
} from '../params';
import { popAnchor, titleOptionCenters, turnBarWidth, computeScreenSize, PIP_X, playLayout, resultLayout, titleLayout } from './layout';
import { CPU, PLAYER } from './rules';
import { TITLE_CHOICES } from './titleChoice';

/** How far a mark of this radius reaches from its center, half its line included. */
const reach = (radius: number) => radius * (1 + MARK_LINE_RATIO / 2);
/** Largest reach of the pulsing turn mark from its center. */
const MARK_REACH = reach(ACTIVE_MARK_RADIUS) * MARK_PULSE_SCALE;
// Text is taller than its font size: allow 1.2 times of it.
const textHalf = (font: number) => (font * 1.2) / 2;
/** Half width of "LAST" in bold sans-serif (about 0.62 em a letter) at the largest pulse. */
const LAST_HALF_WIDTH = (LAST_FONT * 0.62 * 4 * LAST_PULSE_SCALE) / 2;

describe('computeScreenSize', () => {
    it.each([
        [375, 550, 800],
        [390, 844, 1169],
        [1280, 720, 800],
        [300, 900, 1170],
    ])('gives a %ix%i viewport the height %i', (w, h, height) => {
        expect(computeScreenSize(w, h)).toEqual({ width: 540, height });
    });
});

describe('playLayout', () => {
    it.each([800, 1170])('keeps the board and the rows apart at height %i', (height) => {
        const layout = playLayout(height);
        expect(layout.rowY(CPU) - MARK_REACH).toBeGreaterThanOrEqual(0);
        expect(layout.board.y).toBeGreaterThanOrEqual(layout.rowY(CPU) + MARK_REACH);
        expect(layout.board.y + layout.board.size).toBeLessThanOrEqual(layout.rowY(PLAYER) - MARK_REACH);
        const countHalf = textHalf(TURN_COUNT_FONT);
        expect(layout.rowY(PLAYER) + MARK_REACH).toBeLessThanOrEqual(layout.countY - countHalf);
        expect(layout.countY + countHalf).toBeLessThanOrEqual(height);
    });

    it('numbers the cells row by row', () => {
        const layout = playLayout(800);
        expect(layout.cell(0)).toEqual({ x: 110, y: 210 });
        expect(layout.cell(5)).toEqual({ x: 430, y: 370 });
        for (let i = 0; i < 9; i++) expect(layout.cellAt(layout.cell(i))).toBe(i);
    });

    it.each([
        [30, 130, 0],
        [509, 609, 8],
        [29, 130, null],
        [30, 129, null],
        [510, 609, null],
        [509, 610, null],
    ])('maps the point %i,%i to cell %j', (x, y, cell) => {
        expect(playLayout(800).cellAt({ x, y })).toBe(cell);
    });

    it('leaves room for LAST beside the score slots', () => {
        expect(PIP_X).toEqual([230, 310, 390]);
        expect(LAST_X - LAST_HALF_WIDTH).toBeGreaterThanOrEqual(PIP_X[2] + (PIP_SIZE + PIP_STROKE) / 2);
        expect(LAST_X + LAST_HALF_WIDTH).toBeLessThanOrEqual(SCREEN_WIDTH - 4);
    });
});

describe('title and result layouts', () => {
    /** Each part is [center, half height], listed from the top. */
    const expectStacked = (parts: [number, number][], height: number) => {
        let bottom = 0;
        for (const [center, half] of parts) {
            expect(center - half).toBeGreaterThanOrEqual(bottom);
            bottom = center + half;
        }
        expect(bottom).toBeLessThanOrEqual(height);
    };
    it('keeps the two marks of a draw apart', () => {
        expect(RESULT_MARK_GAP).toBeGreaterThanOrEqual(2 * reach(RESULT_MARK_RADIUS));
    });

    it('places RETRY and TITLE at 0.68H and 0.86H with a 24px gap at the minimum height', () => {
        const result = resultLayout(800);
        expect(result.retryY).toBeCloseTo(544);
        expect(result.titleY).toBeCloseTo(688);
        expect(result.titleY - result.retryY).toBeCloseTo(144);
        expect(result.titleY - result.retryY - BUTTON_HEIGHT).toBeCloseTo(24);
        expect(result.titleY + BUTTON_HEIGHT / 2).toBeLessThanOrEqual(800);
    });

    it.each([800, 1170])('stack their parts without overlap at height %i', (height) => {
        const title = titleLayout(height);
        expectStacked([
            [title.nameY, textHalf(TITLE_FONT)],
            [title.figureY, reach(FIGURE_RADIUS)],
            [title.levelY, TITLE_OPTION_HEIGHT / 2],
            [title.startY, BUTTON_HEIGHT / 2],
        ], height);
        const result = resultLayout(height);
        expectStacked([
            [result.marksY, reach(RESULT_MARK_RADIUS)],
            [result.labelY, textHalf(RESULT_LABEL_FONT)],
            [result.retryY, BUTTON_HEIGHT / 2],
            [result.titleY, BUTTON_HEIGHT / 2],
        ], height);
    });
});

describe('turn band and turn bar', () => {
    it('shrinks the bar with every move', () => {
        expect([0, 20, 40].map(turnBarWidth)).toEqual([240, 120, 0]);
    });

    it.each([800, 1170])('stays clear of the board and the count at height %i', (height) => {
        const layout = playLayout(height);
        const half = TURN_BAND_HEIGHT / 2;
        expect(layout.bar.x + TURN_BAR_WIDTH / 2).toBe(SCREEN_WIDTH / 2);
        // The board frame stays in the margin around a tile.
        expect(LAST_FRAME_WIDTH).toBeLessThanOrEqual(TILE_MARGIN);
        expect(CPU_ROW_Y - half).toBeGreaterThanOrEqual(0);
        expect(CPU_ROW_Y + half).toBeLessThanOrEqual(layout.board.y);
        expect(layout.rowY(PLAYER) - half).toBeGreaterThanOrEqual(layout.board.y + layout.board.size);
        expect(layout.rowY(PLAYER) + half).toBeLessThanOrEqual(layout.countY - textHalf(TURN_COUNT_FONT));
        expect(layout.bar.y - TURN_BAR_HEIGHT / 2).toBeGreaterThanOrEqual(layout.countY + textHalf(TURN_COUNT_FONT));
        expect(layout.bar.y + TURN_BAR_HEIGHT / 2).toBeLessThanOrEqual(height);
    });
});

describe('next first preview and start reveal', () => {
    it.each([800, 1170])('puts the next-first mark beside RETRY, clear of the other result parts at height %i', (height) => {
        const result = resultLayout(height);
        const r = reach(RESULT_NEXT_MARK_RADIUS);
        const { x, y } = result.next;
        expect(x - r).toBeGreaterThanOrEqual(SCREEN_WIDTH / 2 + BUTTON_WIDTH / 2);
        expect(x + r).toBeLessThanOrEqual(SCREEN_WIDTH);
        expect(y - r).toBeGreaterThanOrEqual(result.labelY + textHalf(RESULT_LABEL_FONT));
        expect(y + r).toBeLessThanOrEqual(result.titleY - BUTTON_HEIGHT / 2);
    });

    it.each([800, 1170])('shows the first mark inside the board area, clear of the rows and the count at height %i', (height) => {
        const layout = playLayout(height);
        const { x, y } = layout.reveal;
        const r = reach(START_REVEAL_RADIUS) * START_REVEAL_PULSE_SCALE;
        // The board is not drawn during the reveal, so the mark stays inside its area.
        expect(x - r).toBeGreaterThanOrEqual(layout.board.x);
        expect(x + r).toBeLessThanOrEqual(layout.board.x + layout.board.size);
        expect(y - r).toBeGreaterThanOrEqual(layout.board.y);
        expect(y + r).toBeLessThanOrEqual(layout.board.y + layout.board.size);
        expect(y - r).toBeGreaterThanOrEqual(CPU_ROW_Y + TURN_BAND_HEIGHT / 2);
        expect(y + r).toBeLessThanOrEqual(layout.rowY(PLAYER) - TURN_BAND_HEIGHT / 2);
        expect(y + r).toBeLessThanOrEqual(layout.countY - textHalf(TURN_COUNT_FONT));
    });
});

describe('title choice options', () => {
    it('lays one option per choice (weak, normal, strong, two players) in a row inside the screen', () => {
        const centers = titleOptionCenters();
        expect(TITLE_CHOICES).toHaveLength(4);
        expect(centers).toHaveLength(TITLE_CHOICES.length);
        expect(centers[0] - TITLE_OPTION_WIDTH / 2).toBeGreaterThanOrEqual(0);
        expect(centers[centers.length - 1] + TITLE_OPTION_WIDTH / 2).toBeLessThanOrEqual(SCREEN_WIDTH);
        for (let i = 1; i < centers.length; i++) {
            expect(centers[i] - centers[i - 1] - TITLE_OPTION_WIDTH).toBe(TITLE_OPTION_GAP);
        }
        // The whole row is centered.
        expect((centers[0] - TITLE_OPTION_WIDTH / 2 + centers[centers.length - 1] + TITLE_OPTION_WIDTH / 2) / 2)
            .toBeCloseTo(SCREEN_WIDTH / 2);
    });

    it('keeps the four options within the screen without overlap at the 4.6 screen sizes', () => {
        const centers = titleOptionCenters();
        for (const [viewWidth, viewHeight] of [[375, 550], [667, 310], [390, 844], [1280, 720]]) {
            const size = computeScreenSize(viewWidth, viewHeight);
            const scale = Math.min(viewWidth / size.width, viewHeight / size.height);
            expect(centers[0] - TITLE_OPTION_WIDTH / 2).toBeGreaterThanOrEqual(0);
            expect(centers[centers.length - 1] + TITLE_OPTION_WIDTH / 2).toBeLessThanOrEqual(size.width);
            for (let i = 1; i < centers.length; i++) {
                expect(centers[i] - centers[i - 1] - TITLE_OPTION_WIDTH).toBeGreaterThanOrEqual(0);
            }
            expect(TITLE_OPTION_WIDTH * scale).toBeGreaterThanOrEqual(44);
            expect(TITLE_OPTION_HEIGHT * scale).toBeGreaterThanOrEqual(44);
        }
    });
});

describe('popping score slots', () => {
    it.each([0, 1, 2])('slot %i stays clear of its neighbors and of LAST at its largest', (slot) => {
        const { x, originX } = popAnchor(slot);
        const size = PIP_SIZE * PIP_POP_SCALE;
        const stroke = (PIP_STROKE * PIP_POP_SCALE) / 2;
        const left = x - size * originX - stroke;
        const right = x + size * (1 - originX) + stroke;
        const edge = (PIP_SIZE + PIP_STROKE) / 2;
        if (slot > 0) expect(left).toBeGreaterThanOrEqual(PIP_X[slot - 1] + edge);
        if (slot < 2) expect(right).toBeLessThanOrEqual(PIP_X[slot + 1] - edge);
        else expect(right).toBeLessThanOrEqual(LAST_X - LAST_HALF_WIDTH);
    });
});
