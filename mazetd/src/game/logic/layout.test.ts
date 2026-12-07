import { describe, expect, it } from 'vitest';
import { BOARD_RECT, BUTTONS, buttonAt, cellCenterX, cellCenterY, contains, fittedFontSize, pointToCell } from './layout';
import {
    HUD_H,
    HUD_MESSAGE_FONT,
    HUD_MESSAGE_Y,
    HUD_PREVIEW_FONT,
    HUD_PREVIEW_FONT_MIN,
    HUD_PREVIEW_Y,
    HUD_STATUS_FONT,
    HUD_STATUS_Y
} from './config';

describe('HUD rows', () => {
    it('puts the status, message and preview rows at y = 22, 52 and 74 with fonts 24, 20 and 20', () => {
        expect([HUD_STATUS_Y, HUD_MESSAGE_Y, HUD_PREVIEW_Y]).toEqual([22, 52, 74]);
        expect([HUD_STATUS_FONT, HUD_MESSAGE_FONT, HUD_PREVIEW_FONT]).toEqual([24, 20, 20]);
    });

    it('keeps the three rows apart (10-34, 42-62, 64-84) inside HUD_H = 88, above the board', () => {
        const rows = [
            [HUD_STATUS_Y, HUD_STATUS_FONT],
            [HUD_MESSAGE_Y, HUD_MESSAGE_FONT],
            [HUD_PREVIEW_Y, HUD_PREVIEW_FONT]
        ].map(([y, font]) => [y - font / 2, y + font / 2]);
        expect(rows).toEqual([[10, 34], [42, 62], [64, 84]]);
        expect(rows[0][1]).toBeLessThan(rows[1][0]);
        expect(rows[1][1]).toBeLessThan(rows[2][0]);
        expect(rows[2][1]).toBeLessThanOrEqual(HUD_H);
        expect(HUD_H).toBe(88);
        expect(BOARD_RECT.y).toBe(96);
    });

    it('keeps the smallest preview font at 14 px or more on a 390-wide screen (scale 0.72)', () => {
        expect(HUD_PREVIEW_FONT_MIN * 0.72).toBeGreaterThanOrEqual(14);
        expect(HUD_PREVIEW_FONT_MIN).toBeLessThanOrEqual(HUD_PREVIEW_FONT);
    });
});

describe('fittedFontSize', () => {
    it('keeps the full size when the text fits exactly (boundary)', () => {
        expect(fittedFontSize(540, 20, 19.5, 540)).toBe(20);
    });

    it('keeps the full size when the text is narrower than the limit', () => {
        expect(fittedFontSize(400, 20, 19.5, 540)).toBe(20);
    });

    it('scales the size down in proportion when the text overflows slightly', () => {
        expect(fittedFontSize(544, 20, 19.5, 540)).toBeCloseTo((20 * 540) / 544, 10);
    });

    it('never goes below the minimum, even when the text is far too wide', () => {
        expect(fittedFontSize(700, 20, 19.5, 540)).toBe(19.5);
    });
});

describe('board geometry', () => {
    it('centres the 504x672 board horizontally with its top at y=96', () => {
        expect(BOARD_RECT).toEqual({ x: 18, y: 96, w: 504, h: 672 });
    });

    it('maps the top-left pixel of the board to cell (0,0)', () => {
        expect(pointToCell(18, 96)).toEqual({ col: 0, row: 0 });
    });

    it('maps the last pixel before the bottom-right edge to cell (8,11)', () => {
        expect(pointToCell(521.99, 767.99)).toEqual({ col: 8, row: 11 });
    });

    it('maps a point exactly on an inner cell border to the cell right/below it', () => {
        expect(pointToCell(18 + 56, 96 + 56)).toEqual({ col: 1, row: 1 });
    });

    it.each([
        ['left of the board', 17.99, 400],
        ['right edge of the board', 522, 400],
        ['above the board (HUD)', 200, 95.99],
        ['bottom edge of the board (panel)', 200, 768]
    ])('returns null for a point %s', (_label, x, y) => {
        expect(pointToCell(x, y)).toBeNull();
    });

    it('returns cell centres 56px apart starting at (46,124)', () => {
        expect(cellCenterX(0)).toBe(46);
        expect(cellCenterY(0)).toBe(124);
        expect(cellCenterX(4)).toBe(270);
        expect(cellCenterY(11)).toBe(740);
    });
});

describe('tool bar: five tools in one row, then Start (spec: 操作パネル)', () => {
    it('puts the five tools 104 × 72 px, 4 px apart, with 2 px margins: wall, turret, slow, splash, sell', () => {
        expect(BUTTONS.wall).toEqual({ x: 2, y: 784, w: 104, h: 72 });
        expect(BUTTONS.turret).toEqual({ x: 110, y: 784, w: 104, h: 72 });
        expect(BUTTONS.slow).toEqual({ x: 218, y: 784, w: 104, h: 72 });
        expect(BUTTONS.splash).toEqual({ x: 326, y: 784, w: 104, h: 72 });
        expect(BUTTONS.sell).toEqual({ x: 434, y: 784, w: 104, h: 72 });
    });

    it('puts Start 8 px below the tools, full board width and 64 px tall', () => {
        expect(BUTTONS.start).toEqual({ x: 18, y: 864, w: 504, h: 64 });
    });

    it('hits the outer tools inside the 2 px margins and not outside them', () => {
        expect(buttonAt(2, 820)).toBe('wall');
        expect(buttonAt(1.9, 820)).toBeNull();
        expect(buttonAt(537.9, 820)).toBe('sell');
        expect(buttonAt(538, 820)).toBeNull();
    });
});

describe('buttons', () => {
    it('finds each button by a point at its centre', () => {
        for (const [id, r] of Object.entries(BUTTONS)) {
            expect(buttonAt(r.x + r.w / 2, r.y + r.h / 2)).toBe(id);
        }
    });

    it('lays out wall, turret and sell left-to-right above a full-width start button, all below the board', () => {
        expect(BUTTONS.wall.x).toBeLessThan(BUTTONS.turret.x);
        expect(BUTTONS.turret.x).toBeLessThan(BUTTONS.sell.x);
        expect(BUTTONS.start.y).toBeGreaterThan(BUTTONS.wall.y + BUTTONS.wall.h);
        expect(BUTTONS.start.w).toBe(BOARD_RECT.w);
        expect(BUTTONS.wall.y).toBeGreaterThanOrEqual(BOARD_RECT.y + BOARD_RECT.h);
        expect(BUTTONS.start.y + BUTTONS.start.h).toBeLessThanOrEqual(960);
    });

    it('returns null on the board, in the HUD and in the gap between buttons', () => {
        expect(buttonAt(270, 400)).toBeNull();
        expect(buttonAt(270, 40)).toBeNull();
        const gapX = BUTTONS.wall.x + BUTTONS.wall.w + 1;
        expect(buttonAt(gapX, BUTTONS.wall.y + 5)).toBeNull();
    });

    it('treats the right/bottom edge of a rect as outside', () => {
        const r = { x: 0, y: 0, w: 10, h: 10 };
        expect(contains(r, 0, 0)).toBe(true);
        expect(contains(r, 10, 5)).toBe(false);
        expect(contains(r, 5, 10)).toBe(false);
    });
});
