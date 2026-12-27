import { describe, it, expect } from 'vitest';
import {
    BUTTON_CENTERS_X, BUTTON_HEIGHT, BUTTON_WIDTH, canvasHeight, HEADER_TEXT_X, HEADER_TEXT_Y,
    hintTapArea, LEVEL_TEXT_X,
    rowCenterY, RESULT_BUTTON_HEIGHT, RESULT_BUTTON_WIDTH, RESULT_BUTTON_X, RESULT_BUTTON_Y, scoreY, statusY,
    TABLE_TOP, TIMER_TEXT_RIGHT_X, TOP_TEXT_SIZE, TOP_TEXT_Y, ROW_HEIGHT, CANVAS_WIDTH, tableMetrics, valuePairScale,
    HINT_BUTTON_WIDTH, HINT_BUTTON_X, HINT_USED_TEXT_X, type HintTapArea, valueFitScale,
} from './layout';
import { OPERATION_POOL } from './logic';

// The spec's numbers, written out (not taken from the constants under test).
const SPEC_CANVAS_MIN_HEIGHT = 960;
// Top edge of the result-screen status text (spec 画面・Scene 構成: 文字の上端 約 865 at H = 960).
const STATUS_TEXT_TOP = 865;

describe('canvasHeight', () => {
    it('iPhone 12 portrait (390 × 844) fits the aspect ratio: 480 × 844 ÷ 390 ≒ 1038.8', () => {
        expect(canvasHeight(390, 844)).toBeCloseTo(1038.77, 1);
    });

    it('iPhone SE portrait (375 × 550) is held at the 960 minimum', () => {
        expect(canvasHeight(375, 550)).toBe(960);
    });

    it('a landscape phone (667 × 310) is held at the 960 minimum', () => {
        expect(canvasHeight(667, 310)).toBe(960);
    });

    it('a desktop window (1280 × 720) is held at the 960 minimum', () => {
        expect(canvasHeight(1280, 720)).toBe(960);
    });

    it('a zero-width viewport falls back to the minimum height', () => {
        expect(canvasHeight(0, 844)).toBe(960);
    });
});

describe('row and bottom-anchored positions', () => {
    it('row 0 is centred at 138 and row 11 at 754; the 12-row table ends at 782', () => {
        expect(rowCenterY(0)).toBe(138);
        expect(rowCenterY(11)).toBe(754);
        expect(TABLE_TOP + 12 * ROW_HEIGHT).toBe(782);
    });

    it('at height 960 the status and score lines sit at 878 and 912 (as before)', () => {
        expect(statusY(960)).toBe(878);
        expect(scoreY(960)).toBe(912);
    });

    it('the result button sits at a fixed 824 (240 × 77), between the table and the status line', () => {
        const tableBottom = TABLE_TOP + 12 * ROW_HEIGHT;
        const buttonTop = RESULT_BUTTON_Y - RESULT_BUTTON_HEIGHT / 2;
        const buttonBottom = RESULT_BUTTON_Y + RESULT_BUTTON_HEIGHT / 2;
        expect(RESULT_BUTTON_X).toBe(240);
        expect(RESULT_BUTTON_Y).toBe(824);
        expect(RESULT_BUTTON_WIDTH).toBe(240);
        expect(RESULT_BUTTON_HEIGHT).toBe(77);
        expect(buttonTop).toBeGreaterThan(tableBottom);
        expect(buttonBottom).toBeLessThan(STATUS_TEXT_TOP);
    });

    it('the result button is at least 44 px tall on screen on iPhone SE portrait (375 × 550, scale 0.573)', () => {
        const scale = Math.min(375 / CANVAS_WIDTH, 550 / SPEC_CANVAS_MIN_HEIGHT);
        expect(RESULT_BUTTON_HEIGHT * scale).toBeGreaterThanOrEqual(44);
    });

    it('the top line is 26 px: level at x = 12, target/start/current centred at x = 240 (y = 52), time right-aligned at x = 468 (y = 14)', () => {
        expect(TOP_TEXT_SIZE).toBe(26);
        expect(LEVEL_TEXT_X).toBe(12);
        expect(TOP_TEXT_Y).toBe(14);
        expect(TIMER_TEXT_RIGHT_X).toBe(468);
        expect(HEADER_TEXT_X).toBe(240);
        expect(HEADER_TEXT_Y).toBe(52);
    });

    it('the play-area buttons are 72 × 44 logical px, centred at x = 40, 120, 200, 280, 360', () => {
        expect(BUTTON_WIDTH).toBe(72);
        expect(BUTTON_HEIGHT).toBe(44);
        expect(BUTTON_CENTERS_X).toEqual([40, 120, 200, 280, 360]);
    });

    it('at height 960 the bottom lines sit below the 12-row table and inside the canvas', () => {
        const tableBottom = TABLE_TOP + 12 * ROW_HEIGHT;
        expect(statusY(960) - tableBottom).toBeGreaterThan(40);
        expect(statusY(960)).toBeLessThan(scoreY(960));
        expect(scoreY(960)).toBeLessThan(960);
    });

    it('a taller canvas moves the bottom lines down by the same amount', () => {
        const h = canvasHeight(390, 844);
        expect(statusY(h)).toBeCloseTo(956.77, 1);
        expect(scoreY(h)).toBeCloseTo(990.77, 1);
    });

    it('on the tallest phone (390 × 844) the bottom line still sits inside the canvas', () => {
        const h = canvasHeight(390, 844);
        expect(scoreY(h)).toBeLessThan(h);
    });
});

describe('tableMetrics (result-fit)', () => {
    it('the play table keeps 72-wide buttons at x = 40..360 and the value column from x = 404', () => {
        const m = tableMetrics('play');
        expect(m.buttonWidth).toBe(72);
        expect(m.buttonCenters).toEqual([40, 120, 200, 280, 360]);
        expect(m.valueX).toBe(404);
    });

    it('the result table uses 64-wide buttons at x = 36, 104, 172, 240, 308 and a value column from x = 348', () => {
        const m = tableMetrics('result');
        expect(m.buttonWidth).toBe(64);
        expect(m.buttonCenters).toEqual([36, 104, 172, 240, 308]);
        expect(m.valueX).toBe(348);
        expect(m.valueRight).toBe(476);
    });

    it('result buttons keep a 4 px gap, start at the left edge 4 and end at 340', () => {
        const m = tableMetrics('result');
        const edges = m.buttonCenters.map((c) => [c - m.buttonWidth / 2, c + m.buttonWidth / 2]);
        expect(edges[0][0]).toBe(4);
        expect(edges[4][1]).toBe(340);
        for (let i = 1; i < edges.length; i++) {
            expect(edges[i][0] - edges[i - 1][1]).toBe(4);
        }
    });

    it('every operation label has at most 3 characters, so it fits the 64 px result button at 25 px', () => {
        // Spec (result-fit): the widest label is "+10" (3 chars, about 42 px); a 4-character label would not fit.
        for (const op of OPERATION_POOL) {
            if (op.label.length > 3) expect.fail(`label too long for the result button: ${op.label}`);
        }
        expect(Math.max(...OPERATION_POOL.map((op) => op.label.length))).toBe(3);
    });

    it('the result value column is 128 px wide (476 − 348)', () => {
        const m = tableMetrics('result');
        expect(m.valueRight - m.valueX).toBe(128);
    });
});

describe('valuePairScale (result-fit)', () => {
    it('does not shrink a 3-digit history (47) with a 3-digit correct value (50): 97 ≤ 122', () => {
        expect(valuePairScale(47, 50)).toBe(1);
    });

    it('does not shrink when the pair is exactly 122 wide', () => {
        expect(valuePairScale(70, 52)).toBe(1);
    });

    it('shrinks a hair when the pair is 122.1 wide (below 1, close to 1)', () => {
        const f = valuePairScale(70, 52.1);
        expect(f).toBeLessThan(1);
        expect(f).toBeGreaterThan(0.99);
    });

    it('shrinks a 5-digit history (78) with a 4-digit correct value (67) to about 0.841', () => {
        const f = valuePairScale(78, 67);
        expect(f).toBeCloseTo(122 / 145, 4);
        expect(f).toBeCloseTo(0.841, 3);
    });

    it('shrinks a negative 7-character history (102.7) with a 4-digit correct value (66.7) to about 0.720', () => {
        const f = valuePairScale(102.7, 66.7);
        expect(f).toBeCloseTo(122 / 169.4, 4);
        expect(f).toBeCloseTo(0.72, 3);
    });

    it('after shrinking, history + 6 + correct is exactly the 128 px column', () => {
        const f = valuePairScale(102.7, 66.7);
        expect((102.7 + 66.7) * f + 6).toBeCloseTo(128, 6);
    });

    it('puts the correct value at 348 + scaled history + 6 and ends it at the column right edge 476 (78 / 67)', () => {
        // Hand-worked (spec): f = 122 / 145 ≈ 0.841; left edge ≈ 419.6; right edge ≈ 476.
        const m = tableMetrics('result');
        const f = valuePairScale(78, 67);
        const left = m.valueX + 78 * f + 6;
        expect(left).toBeCloseTo(419.6, 1);
        expect(left + 67 * f).toBeCloseTo(476, 6);
    });

    it('returns 1 when both widths are 0', () => {
        expect(valuePairScale(0, 0)).toBe(1);
    });

    it('has no lower bound: a very wide pair shrinks well below 0.7', () => {
        expect(valuePairScale(400, 200)).toBeCloseTo(122 / 600, 6);
    });
});

describe('valueFitScale (play history column)', () => {
    it('does not shrink a value that already fits the 72 px column', () => {
        expect(valueFitScale(47, 72)).toBe(1);
        expect(valueFitScale(72, 72)).toBe(1);
    });

    it('shrinks a 5-digit or 6-digit history value to the column width', () => {
        expect(valueFitScale(78, 72)).toBeCloseTo(72 / 78, 6);
        expect(valueFitScale(93.6, 72)).toBeCloseTo(72 / 93.6, 6);
    });

    it('returns 1 for zero or a non-positive / NaN width', () => {
        expect(valueFitScale(0, 72)).toBe(1);
        expect(valueFitScale(-5, 72)).toBe(1);
        expect(valueFitScale(Number.NaN, 72)).toBe(1);
    });

    it('fits the play value column between x = 404 and the row right edge 476', () => {
        const m = tableMetrics('play');
        expect(m.valueX).toBe(404);
        expect(m.valueRight).toBe(476);
        expect(valueFitScale(100, m.valueRight - m.valueX)).toBeCloseTo(0.72, 6);
    });
});

describe('hint button', () => {
    const left = HINT_BUTTON_X - HINT_BUTTON_WIDTH / 2;
    const right = HINT_BUTTON_X + HINT_BUTTON_WIDTH / 2;

    it('sits inside the canvas, to the right of the TITLE / restart button without overlapping it', () => {
        expect(left).toBeGreaterThan(RESULT_BUTTON_X + RESULT_BUTTON_WIDTH / 2);
        expect(right).toBeLessThanOrEqual(CANVAS_WIDTH);
    });

    it('is at least 44 px on screen on iPhone SE portrait (it shares the result button row and height)', () => {
        const scale = Math.min(375 / CANVAS_WIDTH, 550 / 960);
        expect(HINT_BUTTON_WIDTH * scale).toBeGreaterThanOrEqual(44);
        expect(RESULT_BUTTON_HEIGHT * scale).toBeGreaterThanOrEqual(44);
    });

    it('sits between the 12-row table and the status line', () => {
        expect(RESULT_BUTTON_Y - RESULT_BUTTON_HEIGHT / 2).toBeGreaterThan(TABLE_TOP + 12 * ROW_HEIGHT);
        expect(RESULT_BUTTON_Y + RESULT_BUTTON_HEIGHT / 2).toBeLessThan(STATUS_TEXT_TOP);
    });

    it('leaves the "hint used" note between the level and the remaining time', () => {
        // Widths at 26 px, read off the QA screenshots: "Lv. 10" about 80, the timer about 160, the note about 130.
        expect(HINT_USED_TEXT_X - 130 / 2).toBeGreaterThan(LEVEL_TEXT_X + 80);
        expect(HINT_USED_TEXT_X + 130 / 2).toBeLessThan(TIMER_TEXT_RIGHT_X - 160);
    });
});

describe('hintTapArea (landscape tap target)', () => {
    const rectOf = (area: HintTapArea) => ({
        left: area.x - area.width / 2,
        right: area.x + area.width / 2,
        top: area.y - area.height / 2,
        bottom: area.y + area.height / 2,
    });
    const face = { x: HINT_BUTTON_X, y: RESULT_BUTTON_Y, width: HINT_BUTTON_WIDTH, height: RESULT_BUTTON_HEIGHT };

    it('keeps the portrait face as the tap area (375 × 550 and 390 × 844)', () => {
        expect(hintTapArea(375, 550)).toEqual(face);
        expect(hintTapArea(390, 844)).toEqual(face);
    });

    it('falls back to the face for a zero or unusable viewport', () => {
        expect(hintTapArea(0, 844)).toEqual(face);
        expect(hintTapArea(844, 0)).toEqual(face);
    });

    it('expands the 667 × 310 tap area to at least 44 × 44 CSS px on screen', () => {
        const area = hintTapArea(667, 310);
        const scale = Math.min(667 / CANVAS_WIDTH, 310 / SPEC_CANVAS_MIN_HEIGHT);
        expect(area.width * scale).toBeGreaterThanOrEqual(44);
        expect(area.height * scale).toBeGreaterThanOrEqual(44);
    });

    it('keeps the 667 × 310 tap area inside the 480 × 960 canvas', () => {
        const bounds = rectOf(hintTapArea(667, 310));
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(CANVAS_WIDTH);
        expect(bounds.top).toBeGreaterThanOrEqual(0);
        expect(bounds.bottom).toBeLessThanOrEqual(SPEC_CANVAS_MIN_HEIGHT);
    });

    it('does not overlap any play-mode option button at 667 × 310', () => {
        const bounds = rectOf(hintTapArea(667, 310));
        for (let i = 0; i < 12; i += 1) {
            const cy = rowCenterY(i);
            const top = cy - BUTTON_HEIGHT / 2;
            const bottom = cy + BUTTON_HEIGHT / 2;
            for (const cx of BUTTON_CENTERS_X) {
                const left = cx - BUTTON_WIDTH / 2;
                const right = cx + BUTTON_WIDTH / 2;
                const overlaps = bounds.left < right && bounds.right > left && bounds.top < bottom && bounds.bottom > top;
                expect(overlaps, `row ${i}, x = ${cx}`).toBe(false);
            }
        }
    });

    it('does not expand a landscape screen whose scale already meets 44 px (1024 × 600)', () => {
        expect(hintTapArea(1024, 600)).toEqual(face);
    });

    it('uses the actual display scale when it is smaller than the viewport estimate (rotated canvas, safe-area padding)', () => {
        const area = hintTapArea(844, 390, 0.375);
        expect(area.width * 0.375).toBeGreaterThanOrEqual(44);
        expect(area.height * 0.375).toBeGreaterThanOrEqual(44);
        expect(area.width).toBeGreaterThan(hintTapArea(844, 390).width);
    });

    it('falls back to the face when the given scale is unusable', () => {
        expect(hintTapArea(667, 310, 0)).toEqual(face);
        expect(hintTapArea(667, 310, Number.NaN)).toEqual(face);
    });

    it('caps the expanded area inside the canvas on a very short landscape screen (320 × 200)', () => {
        const bounds = rectOf(hintTapArea(320, 200));
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(CANVAS_WIDTH);
        expect(bounds.top).toBeGreaterThanOrEqual(0);
        expect(bounds.bottom).toBeLessThanOrEqual(SPEC_CANVAS_MIN_HEIGHT);
    });
});
