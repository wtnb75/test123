import { describe, expect, it } from 'vitest';
import { BUTTON_H } from '../params';
import { boardRect, cellCenter, demoWindow, groupTop, hudLayout, resultLayout, titleLayout } from './layout';

describe('groupTop / boardRect (docs/spec.md "配置" 手計算)', () => {
    it.each([
        [528, 40, 136, 488],
        [520, 36, 132, 484],
        [779, 165, 261, 613],
        [800, 176, 272, 624],
    ])('H = %i: group top %i, board %i to %i', (h, top, boardTop, boardBottom) => {
        expect(groupTop(h)).toBe(top);
        const rect = boardRect(h);
        expect(rect.y).toBe(boardTop);
        expect(rect.y + rect.h).toBe(boardBottom);
        expect(rect.x).toBe(4);
        expect(rect.w).toBe(352);
    });

    it('never goes above the screen top when H is below the group height', () => {
        expect(groupTop(440)).toBe(0);
        expect(groupTop(448)).toBe(0);
        expect(groupTop(450)).toBe(1);
    });
});

describe('cellCenter', () => {
    it('is the middle of the cell: board left + col × 44 + 22', () => {
        const rect = boardRect(528);
        expect(cellCenter(rect, { r: 0, c: 0 })).toEqual({ x: 26, y: 158 });
        expect(cellCenter(rect, { r: 7, c: 7 })).toEqual({ x: 334, y: 466 });
    });

    it('allows rows above the board (refills fall in from there)', () => {
        expect(cellCenter(boardRect(528), { r: -1, c: 2 })).toEqual({ x: 114, y: 114 });
    });
});

describe('hudLayout', () => {
    it('places SCORE left, MOVES right and BEST in the middle relative to the group top', () => {
        const h = hudLayout(528); // group top 40
        expect(h).toEqual({ leftX: 16, rightX: 344, centerX: 180, labelY: 52, valueY: 82, bestY: 116 });
    });
});

describe('titleLayout (docs/spec/title-demo.md "Title の配置" 手計算)', () => {
    it.each([
        [528, [361, 385, 409], 435, 480],
        [779, [612, 636, 660], 686, 731],
        [520, [353, 377, 401], 427, 472],
    ])('H = %i: help lines %j, best %i, START centre %i; name 66 and subtitle 100 never move', (h, help, best, button) => {
        const t = titleLayout(h);
        expect(t.nameY).toBe(66);
        expect(t.subY).toBe(100);
        expect(t.helpY).toEqual(help);
        expect(t.bestY).toBe(best);
        expect(t.buttonY).toBe(button);
    });

    it('puts the START top at H - 74', () => {
        for (const h of [520, 528, 779]) expect(titleLayout(h).buttonY - BUTTON_H / 2).toBe(h - 74);
    });

    it('keeps the name below the "← ゲーム一覧" tap area: its top (centre 66 - 22) is 44', () => {
        expect(titleLayout(528).nameY - 22).toBe(44);
    });

    it('carries the demo window of the same height', () => {
        expect(titleLayout(528).demo).toEqual(demoWindow(528));
    });
});

describe('demoWindow (docs/spec/title-demo.md 手計算の表)', () => {
    it.each([
        // H, cell, side, x, y
        [528, 27, 224, 68, 119],
        [779, 38, 312, 24, 200],
        [520, 26, 216, 72, 119],
        [466, 20, 168, 96, 116],
    ])('H = %i: cell %i, side %i, left %i, top %i', (h, cell, side, x, y) => {
        expect(demoWindow(h)).toEqual({ cell, side, x, y, boardX: x + 4, boardY: y + 4 });
    });

    it('is not placed one pixel below the smallest cell: H = 465 gives a cell of 19', () => {
        expect(demoWindow(465)).toBeNull();
    });

    it('never exceeds the width limit (312) on the tallest screen, H = 800: cell 38, top 211', () => {
        const w = demoWindow(800);
        expect(w?.side).toBe(312);
        expect(w?.y).toBe(211);
    });

    it('stays inside its range and keeps 6 or more from the texts above and below, for every H from 520 to 800', () => {
        for (let h = 520; h <= 800; h++) {
            const w = demoWindow(h);
            if (!w) expect.fail(`no window at H = ${h}`);
            const t = titleLayout(h);
            if (w.y < 116 || w.y + w.side > h - 182) expect.fail(`H = ${h}: window ${w.y}..${w.y + w.side} is out of range`);
            if (w.y - (t.subY + 10) < 6) expect.fail(`H = ${h}: window touches the subtitle`);
            if (t.helpY[0] - 9 - (w.y + w.side) < 6) expect.fail(`H = ${h}: window touches the help lines`);
            if (w.x < 24 || w.cell < 20 || w.cell > 40) expect.fail(`H = ${h}: bad window ${JSON.stringify(w)}`);
        }
    });

    it('keeps the help lines, the best line and START apart for every H from 520 to 800', () => {
        for (let h = 520; h <= 800; h++) {
            const t = titleLayout(h);
            if (t.helpY[2] + 9 > t.bestY - 11) expect.fail(`H = ${h}: help and best overlap`);
            if (t.bestY + 11 > t.buttonY - 26) expect.fail(`H = ${h}: best and START overlap`);
        }
    });
});

describe('resultLayout (docs/spec.md "Result" 手計算)', () => {
    it('H = 528: block top 104, buttons at y 458 and x 94 / 266', () => {
        const r = resultLayout(528);
        expect(r.blockTop).toBe(104);
        expect(r.titleY).toBe(128);
        expect(r.scoreLabelY).toBe(176);
        expect(r.scoreY).toBe(216);
        expect(r.bestY).toBe(274);
        expect(r.buttonY).toBe(458);
        expect(r.leftButtonX).toBe(94);
        expect(r.rightButtonX).toBe(266);
    });

    it('keeps at least 16 from the top on a very short screen', () => {
        expect(resultLayout(300).blockTop).toBe(16);
    });

    it('fits the two buttons inside the width: 2 × 156 + 16 = 328 <= 360', () => {
        const r = resultLayout(600);
        expect(r.rightButtonX - r.leftButtonX).toBe(172);
        expect(r.leftButtonX - 78).toBeGreaterThanOrEqual(0);
        expect(r.rightButtonX + 78).toBeLessThanOrEqual(360);
    });
});
