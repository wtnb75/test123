import { describe, expect, it } from 'vitest';
import { BOARD_MARGIN, BOARD_SIZE, BUTTON_H, CELL, FONT_BUTTON, SCREEN_HEIGHT_MAX, SCREEN_HEIGHT_MIN, SCREEN_WIDTH } from '../params';
import { STONE_MODE_LABEL, stoneButtonLabel } from './messages';
import {
    BOARD_PX,
    cellAt,
    cellOrigin,
    DANGER_BUTTON_W,
    gameLayout,
    HINT_BUTTON_W,
    rectCenter,
    rectContains,
    resultLayout,
    reviewLayout,
    titleLayout,
} from './layout';

const HEIGHTS = [SCREEN_HEIGHT_MIN, 792, 900, 1000, SCREEN_HEIGHT_MAX];

describe('gameLayout', () => {
    it('puts the board right under the HUD at the minimum height (740)', () => {
        const l = gameLayout(740);
        expect(l.boardX).toBe(18);
        expect(l.boardY).toBe(110);
        expect(l.action.y).toBe(740 - 20 - BUTTON_H);
    });

    it('centres the board between the HUD and the buttons on taller screens', () => {
        expect(gameLayout(792).boardY).toBe(136); // (792 - 126 - 110 - 504) / 2 = 26 above 110
        expect(gameLayout(1100).boardY).toBe(290);
    });

    it('keeps the board between the HUD and the button row for every allowed height', () => {
        for (const h of HEIGHTS) {
            const l = gameLayout(h);
            expect(l.boardY).toBeGreaterThanOrEqual(110);
            expect(l.boardY + BOARD_PX).toBeLessThanOrEqual(l.action.y);
            expect(l.action.y + l.action.h).toBeLessThanOrEqual(h);
        }
    });

    it('fits the board across the width: 9 cells of 56 plus margins of 18 make the 540 logical width', () => {
        expect(BOARD_PX).toBe(504);
        expect(CELL * BOARD_SIZE + 2 * gameLayout(740).boardX).toBe(SCREEN_WIDTH);
    });

    it('places the buttons in the bottom third of the screen', () => {
        for (const h of HEIGHTS) expect(gameLayout(h).stone.y).toBeGreaterThanOrEqual((h * 2) / 3);
    });

    it('splits the promotion row into two buttons side by side that do not overlap', () => {
        const l = gameLayout(792);
        expect(l.promote.x + l.promote.w).toBeLessThan(l.keep.x);
        expect(l.keep.x + l.keep.w).toBeLessThanOrEqual(l.action.x + l.action.w);
        expect(l.promote.y).toBe(l.keep.y);
        expect(l.promote.h).toBe(BUTTON_H);
        // Hidden while promoting, so the two buttons keep the whole row.
        expect(l.keep.x + l.keep.w).toBe(l.action.x + l.action.w);
    });

    it('puts the hint button between the stone button and the danger button, 8px apart, in the same row', () => {
        for (const h of HEIGHTS) {
            const l = gameLayout(h);
            expect(l.hint.h).toBe(BUTTON_H);
            expect(l.hint.w).toBe(HINT_BUTTON_W);
            expect(l.hint.y).toBe(l.stone.y);
            expect(l.stone.x + l.stone.w + 8).toBe(l.hint.x);
            expect(l.hint.x + l.hint.w + 8).toBe(l.danger.x);
            expect(l.danger.x + l.danger.w).toBe(l.action.x + l.action.w);
            expect(l.hint.y + l.hint.h).toBeLessThanOrEqual(h);
            expect(l.hint.y).toBeGreaterThanOrEqual((h * 2) / 3);
            expect(l.hint.x + l.hint.w).toBeLessThanOrEqual(l.danger.x); // no overlap
        }
    });

    it('puts the danger button to the right of the hint button, 8px apart, in the same row', () => {
        for (const h of HEIGHTS) {
            const l = gameLayout(h);
            expect(l.danger.h).toBe(BUTTON_H);
            expect(l.danger.w).toBe(DANGER_BUTTON_W);
            expect(l.danger.y).toBe(l.stone.y);
            expect(l.hint.x + l.hint.w + 8).toBe(l.danger.x);
            expect(l.danger.x + l.danger.w).toBe(l.action.x + l.action.w);
            expect(l.danger.y + l.danger.h).toBeLessThanOrEqual(h);
            expect(l.danger.y).toBeGreaterThanOrEqual((h * 2) / 3);
        }
    });

    it('keeps the stone button labels on one line inside the narrowed stone button (268 px)', () => {
        // Independent estimate of the Phaser text width: full-width glyphs 1 em, digits and the space 0.55 em.
        const widthOf = (text: string) =>
            [...text].reduce((sum, ch) => sum + (/[0-9 ]/.test(ch) ? 0.55 : 1) * FONT_BUTTON, 0);
        const l = gameLayout(792);
        expect(l.stone.w).toBe(268);
        for (const text of [stoneButtonLabel(10, false), stoneButtonLabel(0, false), STONE_MODE_LABEL]) {
            // At least 4 px clear on both sides, inside the 3 px frame of the button.
            expect(widthOf(text)).toBeLessThanOrEqual(l.stone.w - 8);
        }
        // The previous 14-glyph stone-mode label was wider than the button and overlapped the hint button.
        expect(widthOf('マスを選ぶ（再タップで取消）')).toBeGreaterThan(l.stone.w);
    });

    it('makes the danger button at least 44px in both directions on screen at 375px', () => {
        const scale = 375 / SCREEN_WIDTH;
        const l = gameLayout(792);
        expect(l.danger.w * scale).toBeGreaterThanOrEqual(44);
        expect(l.danger.h * scale).toBeGreaterThanOrEqual(44);
        expect(l.hint.w * scale).toBeGreaterThanOrEqual(44);
        expect(l.hint.h * scale).toBeGreaterThanOrEqual(44);
    });

    it('makes the buttons at least 44px tall on screen at the 375px-wide scale (about 0.694)', () => {
        expect(BUTTON_H * (375 / SCREEN_WIDTH)).toBeGreaterThanOrEqual(44);
    });

    it('keeps the three HUD lines inside the 110px HUD area, in order, with a gap above the board', () => {
        const [a, b, c] = gameLayout(740).hudY;
        expect(a).toBeLessThan(b);
        expect(b).toBeLessThan(c);
        // A 22px line is about 26px tall (13px each side of its centre): the last line must end clear of the board.
        expect(c + 13).toBeLessThanOrEqual(110 - 8);
        // The first line must not touch the top edge, and the lines must not overlap each other.
        expect(a - 13).toBeGreaterThanOrEqual(0);
        expect(b - a).toBeGreaterThanOrEqual(26);
        expect(c - b).toBeGreaterThanOrEqual(26);
    });
});

describe('cellAt and cellOrigin', () => {
    const l = gameLayout(740);

    it('finds the corner cells from points just inside the board', () => {
        expect(cellAt(l, 18, 110)).toEqual({ x: 0, y: 0 });
        expect(cellAt(l, 18 + 503, 110 + 503)).toEqual({ x: 8, y: 8 });
    });

    it('changes cell exactly at the 56px boundary', () => {
        expect(cellAt(l, 18 + 55, 110)).toEqual({ x: 0, y: 0 });
        expect(cellAt(l, 18 + 56, 110)).toEqual({ x: 1, y: 0 });
    });

    it('returns null outside the board on every side', () => {
        expect(cellAt(l, 17, 200)).toBeNull();
        expect(cellAt(l, 18 + 504, 200)).toBeNull();
        expect(cellAt(l, 100, 109)).toBeNull();
        expect(cellAt(l, 100, 110 + 504)).toBeNull();
    });

    it('gives the top-left corner of a cell, the inverse of cellAt', () => {
        const o = cellOrigin(l, { x: 3, y: 5 });
        expect(o).toEqual({ x: 18 + 3 * 56, y: 110 + 5 * 56 });
        expect(cellAt(l, o.x, o.y)).toEqual({ x: 3, y: 5 });
    });
});

describe('rect helpers', () => {
    const r = { x: 10, y: 20, w: 30, h: 40 };

    it('contains the top-left corner but not the right or bottom edge', () => {
        expect(rectContains(r, 10, 20)).toBe(true);
        expect(rectContains(r, 39, 59)).toBe(true);
        expect(rectContains(r, 40, 30)).toBe(false);
        expect(rectContains(r, 20, 60)).toBe(false);
        expect(rectContains(r, 9, 30)).toBe(false);
        expect(rectContains(r, 20, 19)).toBe(false);
    });

    it('finds the centre', () => {
        expect(rectCenter(r)).toEqual({ x: 25, y: 40 });
    });
});

describe('titleLayout', () => {
    it('puts the START button in the bottom third and inside the screen for every height', () => {
        for (const h of HEIGHTS) {
            const b = titleLayout(h).button;
            expect(b.y).toBeGreaterThanOrEqual((h * 2) / 3);
            expect(b.y + b.h).toBeLessThanOrEqual(h);
            expect(b.h).toBe(BUTTON_H);
        }
    });

    it('puts the three strength buttons side by side right above START with a 16px gap', () => {
        for (const h of HEIGHTS) {
            const t = titleLayout(h);
            expect(t.button.y).toBe(h - 162); // START itself did not move
            expect(t.weak.y).toBeGreaterThanOrEqual((h * 2) / 3); // both rows are in the bottom third
            for (const b of [t.weak, t.normal, t.strong]) {
                expect(b.y).toBe(h - 242);
                expect(b.y + b.h).toBe(h - 178);
                expect(b.h).toBe(BUTTON_H);
                expect(b.w).toBe(t.button.w / 3);
                expect(t.button.y - (b.y + b.h)).toBe(16);
            }
            expect(t.weak.x).toBe(BOARD_MARGIN);
            expect(t.normal.x).toBe(t.weak.x + t.weak.w);
            expect(t.strong.x).toBe(t.normal.x + t.normal.w);
            expect(t.strong.x + t.strong.w).toBe(t.button.x + t.button.w);
        }
    });

    it('keeps the last help line (five lines at most) above the strength buttons and the buttons on screen', () => {
        for (const h of HEIGHTS) {
            const t = titleLayout(h);
            const helpTop = Math.round(h * 0.38);
            expect(helpTop + 4 * 34 + 17).toBeLessThan(t.weak.y); // the fifth line's bottom: 434 < 498 at 740
            expect(t.weak.y).toBeGreaterThan(t.nameY);
        }
        expect(Math.round(740 * 0.38) + 4 * 34 + 17).toBe(434);
        expect(titleLayout(740).weak.y).toBe(498);
    });

    it('keeps the strength buttons wide enough to tap at 375px (about 116 x 44 on screen)', () => {
        const scale = 375 / SCREEN_WIDTH;
        const t = titleLayout(792);
        expect(t.weak.w * scale).toBeGreaterThan(115);
        expect(t.weak.h * scale).toBeGreaterThanOrEqual(44);
    });

    it('lists the four help lines top to bottom under the name, clear of the top-left link area', () => {
        const t = titleLayout(740);
        expect(t.helpY).toHaveLength(4);
        expect(t.helpY[0]).toBeGreaterThan(t.nameY);
        for (let i = 1; i < 4; i++) expect(t.helpY[i] - t.helpY[i - 1]).toBe(34);
        expect(t.nameY).toBeGreaterThan(60); // the "back to the list" link occupies the top-left corner
        expect(t.helpY[3]).toBeLessThan(t.button.y);
    });
});

describe('resultLayout', () => {
    it('keeps the text in order above the two button rows, all inside the screen', () => {
        for (const h of HEIGHTS) {
            const r = resultLayout(h);
            expect(r.winnerY).toBeLessThan(r.levelY);
            expect(r.levelY).toBeLessThan(r.reasonY);
            expect(r.reasonY).toBeLessThan(r.countsY);
            expect(r.countsY).toBeLessThan(r.pliesY);
            expect(r.pliesY).toBeLessThan(r.copyStatusY);
            expect(r.copyStatusY).toBeLessThan(r.review.y);
            expect(r.review.y).toBe(r.copy.y);
            expect(r.again.y).toBe(r.title.y);
            expect(r.review.y + r.review.h + 16).toBe(r.again.y);
            expect(r.again.y + r.again.h).toBeLessThanOrEqual(h);
        }
    });

    it('puts 感想戦 and 棋譜をコピー on the top row, もう一度 and タイトルへ on the bottom row, 2 x 2', () => {
        for (const h of HEIGHTS) {
            const r = resultLayout(h);
            const w = (BOARD_PX - 16) / 2;
            for (const b of [r.review, r.copy, r.again, r.title]) {
                expect(b.w).toBe(w);
                expect(b.h).toBe(BUTTON_H);
            }
            expect(r.review.x).toBe(BOARD_MARGIN);
            expect(r.copy.x).toBe(r.review.x + w + 16);
            expect(r.copy.x + r.copy.w).toBe(BOARD_MARGIN + BOARD_PX);
            expect(r.again.x).toBe(r.review.x);
            expect(r.title.x).toBe(r.copy.x);
            expect(r.title.x + r.title.w).toBe(r.copy.x + r.copy.w);
            expect(r.review.y + r.review.h).toBeLessThan(r.again.y);
            expect(r.copy.y + r.copy.h).toBeLessThan(r.title.y);
        }
    });

    it('puts all four buttons in the bottom third, at least 44px on screen at 375px', () => {
        for (const h of HEIGHTS) {
            const r = resultLayout(h);
            for (const b of [r.review, r.copy, r.again, r.title]) {
                expect(b.y).toBeGreaterThanOrEqual((h * 2) / 3);
                expect(b.y + b.h).toBeLessThanOrEqual(h);
            }
        }
        const scale = 375 / SCREEN_WIDTH;
        for (const b of Object.values(resultLayout(792)).filter((v): v is { x: number; y: number; w: number; h: number } => typeof v === 'object' && 'w' in v)) {
            expect(b.w * scale).toBeGreaterThanOrEqual(44);
            expect(b.h * scale).toBeGreaterThanOrEqual(44);
        }
    });
});

describe('reviewLayout', () => {
    it('keeps the two info lines at the top and the board between them and the button rows, for every height', () => {
        for (const h of HEIGHTS) {
            const l = reviewLayout(h);
            expect(l.hudY[0]).toBeLessThan(l.hudY[1]);
            // A 22px line is about 26px tall: the second line must end clear of the board.
            expect(l.hudY[0] - 13).toBeGreaterThanOrEqual(0);
            expect(l.hudY[1] + 13).toBeLessThanOrEqual(80);
            expect(l.boardX).toBe(BOARD_MARGIN);
            expect(l.boardY).toBeGreaterThanOrEqual(80);
            expect(l.boardY + BOARD_PX).toBeLessThanOrEqual(l.stone.y);
            expect(l.stone.y + l.stone.h).toBeLessThanOrEqual(l.back.y);
            expect(l.exit.y + l.exit.h).toBeLessThanOrEqual(h);
            const topSpace = l.boardY - 80;
            const bottomSpace = l.stone.y - (l.boardY + BOARD_PX);
            expect(topSpace).toBeGreaterThanOrEqual(0);
            expect(Math.abs(topSpace - bottomSpace)).toBeLessThanOrEqual(1);
        }
        expect(reviewLayout(740).boardY).toBe(80);
        expect(reviewLayout(740).boardY + BOARD_PX).toBe(reviewLayout(740).stone.y);
    });

    it('puts the stone button across the board width above the navigation row, 8px apart', () => {
        for (const h of HEIGHTS) {
            const l = reviewLayout(h);
            expect(l.stone.x).toBe(BOARD_MARGIN);
            expect(l.stone.w).toBe(BOARD_PX);
            expect(l.stone.h).toBe(BUTTON_H);
            expect(l.stone.y + l.stone.h + 8).toBe(l.back.y);
            for (const b of [l.back, l.forward, l.main, l.exit]) {
                expect(b.y).toBe(l.back.y);
                expect(b.h).toBe(BUTTON_H);
                expect(b.y + b.h).toBeLessThanOrEqual(h);
            }
            expect(l.back.w).toBe(92);
            expect(l.forward.w).toBe(92);
            expect(l.main.w).toBe(148);
            expect(l.exit.w).toBe(148);
            expect(l.back.x).toBe(BOARD_MARGIN);
            expect(l.forward.x).toBe(l.back.x + l.back.w + 8);
            expect(l.main.x).toBe(l.forward.x + l.forward.w + 8);
            expect(l.exit.x).toBe(l.main.x + l.main.w + 8);
            expect(l.exit.x + l.exit.w).toBe(BOARD_MARGIN + BOARD_PX);
            // The promote buttons split the stone row in two with an 8px gap.
            expect(l.promote.y).toBe(l.stone.y);
            expect(l.promote.x).toBe(BOARD_MARGIN);
            expect(l.promote.w).toBe((BOARD_PX - 8) / 2);
            expect(l.keep.x).toBe(l.promote.x + l.promote.w + 8);
            expect(l.keep.w).toBe(l.promote.w);
            expect(l.keep.x + l.keep.w).toBe(BOARD_MARGIN + BOARD_PX);
        }
    });

    it('puts the stone row and the navigation row in the bottom third and makes every button at least 44px on screen at 375px', () => {
        const scale = 375 / SCREEN_WIDTH;
        for (const h of HEIGHTS) {
            const l = reviewLayout(h);
            expect(l.stone.y).toBeGreaterThanOrEqual((h * 2) / 3);
            for (const b of [l.stone, l.promote, l.keep, l.back, l.forward, l.main, l.exit]) {
                expect(b.h * scale).toBeGreaterThanOrEqual(44);
                expect(b.w * scale).toBeGreaterThanOrEqual(44);
            }
        }
    });

    it('keeps every label on one line inside its button', () => {
        const widthOf = (text: string) =>
            [...text].reduce((sum, ch) => sum + (/[0-9 ]/.test(ch) ? 0.55 : 1) * FONT_BUTTON, 0);
        const l = reviewLayout(792);
        expect(widthOf('戻る')).toBeLessThanOrEqual(l.back.w - 8);
        expect(widthOf('進む')).toBeLessThanOrEqual(l.forward.w - 8);
        expect(widthOf('本譜に戻る')).toBeLessThanOrEqual(l.main.w - 8);
        expect(widthOf('結果へ戻る')).toBeLessThanOrEqual(l.exit.w - 8);
        expect(widthOf(stoneButtonLabel(10, false))).toBeLessThanOrEqual(l.stone.w - 8);
        expect(widthOf(STONE_MODE_LABEL)).toBeLessThanOrEqual(l.stone.w - 8);
        expect(widthOf('成る')).toBeLessThanOrEqual(l.promote.w - 8);
        expect(widthOf('成らない')).toBeLessThanOrEqual(l.keep.w - 8);
    });

    it('shares cellAt and cellOrigin with the review board placement', () => {
        const l = reviewLayout(792);
        expect(cellAt(l, l.boardX, l.boardY)).toEqual({ x: 0, y: 0 });
        expect(cellAt(l, l.boardX + 55, l.boardY + 55)).toEqual({ x: 0, y: 0 });
        expect(cellAt(l, l.boardX + 56, l.boardY)).toEqual({ x: 1, y: 0 });
        expect(cellAt(l, l.boardX - 1, l.boardY)).toBeNull();
        expect(cellOrigin(l, { x: 2, y: 3 })).toEqual({ x: l.boardX + 2 * CELL, y: l.boardY + 3 * CELL });
    });
});
