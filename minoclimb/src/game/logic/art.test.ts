import { describe, expect, it } from 'vitest';
import { P, WIDTH } from '../params';
import {
    boardDangerArt, difficultyArt, drawShapes, lossReasonArt, resultPromptArt, titleButtonArt, type ArtShape,
    type ShapeGraphics,
} from './art';
import { DIFFICULTY_RECTS, TITLE_LAYOUT } from './titleLayout';

const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

function recorder(): { g: ShapeGraphics; calls: { name: string; args: unknown[] }[] } {
    const calls: { name: string; args: unknown[] }[] = [];
    const rec = (name: string) => (...args: unknown[]) => {
        calls.push({ name, args });
        return undefined;
    };
    const g: ShapeGraphics = {
        fillStyle: rec('fillStyle'),
        fillRect: rec('fillRect'),
        lineStyle: rec('lineStyle'),
        strokeRect: rec('strokeRect'),
        fillCircle: rec('fillCircle'),
        strokeCircle: rec('strokeCircle'),
        fillTriangle: rec('fillTriangle'),
        lineBetween: rec('lineBetween'),
        fillRoundedRect: rec('fillRoundedRect'),
        strokeRoundedRect: rec('strokeRoundedRect'),
    };
    return { g, calls };
}

const bounds = (shapes: readonly ArtShape[]) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const add = (x: number, y: number) => {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
    };
    for (const s of shapes) {
        if (s.kind === 'rect' || s.kind === 'round' || s.kind === 'roundStroke') {
            add(s.x, s.y);
            add(s.x + s.w, s.y + s.h);
        } else if (s.kind === 'circle') {
            add(s.x - s.r, s.y - s.r);
            add(s.x + s.r, s.y + s.r);
        } else if (s.kind === 'ring') {
            add(s.x - s.r - s.width / 2, s.y - s.r - s.width / 2);
            add(s.x + s.r + s.width / 2, s.y + s.r + s.width / 2);
        } else if (s.kind === 'triangle') {
            for (let i = 0; i < s.points.length; i += 2) add(s.points[i], s.points[i + 1]);
        } else {
            add(s.x1, s.y1);
            add(s.x2, s.y2);
        }
    }
    return { minX, maxX, minY, maxY };
};

describe('drawShapes', () => {
    it('draws every shape kind with its colour, geometry and alpha (1 when unset)', () => {
        const shapes: ArtShape[] = [
            { kind: 'rect', x: 1, y: 2, w: 3, h: 4, color: 0x111111 },
            { kind: 'round', x: 1, y: 2, w: 3, h: 4, radius: 5, color: 0x222222, alpha: 0.5 },
            { kind: 'roundStroke', x: 1, y: 2, w: 3, h: 4, radius: 5, width: 2, color: 0x333333 },
            { kind: 'circle', x: 1, y: 2, r: 3, color: 0x444444 },
            { kind: 'ring', x: 1, y: 2, r: 3, width: 2, color: 0x555555, alpha: 0.25 },
            { kind: 'triangle', points: [1, 2, 3, 4, 5, 6], color: 0x666666 },
            { kind: 'line', x1: 1, y1: 2, x2: 3, y2: 4, width: 5, color: 0x777777, alpha: 0.75 },
        ];
        const { g, calls } = recorder();
        drawShapes(g, shapes);
        expect(calls).toEqual([
            { name: 'fillStyle', args: [0x111111, 1] },
            { name: 'fillRect', args: [1, 2, 3, 4] },
            { name: 'fillStyle', args: [0x222222, 0.5] },
            { name: 'fillRoundedRect', args: [1, 2, 3, 4, 5] },
            { name: 'lineStyle', args: [2, 0x333333, 1] },
            { name: 'strokeRoundedRect', args: [1, 2, 3, 4, 5] },
            { name: 'fillStyle', args: [0x444444, 1] },
            { name: 'fillCircle', args: [1, 2, 3] },
            { name: 'lineStyle', args: [2, 0x555555, 0.25] },
            { name: 'strokeCircle', args: [1, 2, 3] },
            { name: 'fillStyle', args: [0x666666, 1] },
            { name: 'fillTriangle', args: [1, 2, 3, 4, 5, 6] },
            { name: 'lineStyle', args: [5, 0x777777, 0.75] },
            { name: 'lineBetween', args: [1, 2, 3, 4] },
        ]);
    });

    it('draws nothing for an empty list', () => {
        const { g, calls } = recorder();
        drawShapes(g, []);
        expect(calls).toEqual([]);
    });
});

describe('boardDangerArt (the lose height: line and colour, no text)', () => {
    it('marks the bottom of the top-out band with a bright line and a warning icon inside it', () => {
        const shapes = boardDangerArt();
        const bandBottom = P.TOP_OUT_ROW * P.CELL;
        const b = bounds(shapes);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        expect(b.maxY).toBeLessThanOrEqual(bandBottom);
        expect(shapes.some((s) => s.kind === 'rect' && s.h === P.DANGER_LINE_THICKNESS)).toBe(true);
        expect(shapes.some((s) => s.kind === 'triangle')).toBe(true);
        expect(shapes.some((s) => s.kind === 'circle')).toBe(true);
    });
});

describe('lossReasonArt (why the round was lost, as pictures)', () => {
    const reasons = ['crushed', 'toppedOut'] as const;

    it.each(reasons)('draws %s inside the detail area, clear of the heading and the prompt', (reason) => {
        const shapes = lossReasonArt(reason);
        expect(shapes.length).toBeGreaterThan(3);
        const b = bounds(shapes);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThan(260);
        expect(b.maxY).toBeLessThan(P.RESULT_PROMPT_Y - 40);
    });

    it('tells crushed (a mino on the player) apart from topped out (a stack in the danger band)', () => {
        const crushed = lossReasonArt('crushed');
        const topped = lossReasonArt('toppedOut');
        expect(crushed.some((s) => s.kind === 'line')).toBe(true);
        expect(topped.every((s) => s.kind === 'rect')).toBe(true);
        expect(crushed).not.toEqual(topped);
    });
});

describe('resultPromptArt (retry / next stage with icons and keycaps)', () => {
    it('shows a tap icon, RETRY and the R and SPACE keys after a loss', () => {
        const art = resultPromptArt(false);
        expect(art.labels.map((l) => l.text)).toEqual(['RETRY', 'R', 'SPACE']);
        expect(art.shapes.some((s) => s.kind === 'ring')).toBe(true);
        expect(art.shapes.filter((s) => s.kind === 'round')).toHaveLength(2);
        const b = bounds(art.shapes);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThan(P.RESULT_PROMPT_Y - 20);
        expect(b.maxY).toBeLessThan(P.RESULT_PROMPT_Y + 20);
    });

    it('shows a tap icon, NEXT with an arrow and the SPACE key after a clear', () => {
        const art = resultPromptArt(true);
        expect(art.labels.map((l) => l.text)).toEqual(['NEXT', 'SPACE']);
        expect(art.shapes.filter((s) => s.kind === 'round')).toHaveLength(1);
        expect(art.shapes.some((s) => s.kind === 'triangle')).toBe(true);
        expect(art.shapes.some((s) => s.kind === 'line')).toBe(true);
        const b = bounds(art.shapes);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThan(P.RESULT_PROMPT_Y - 20);
        expect(b.maxY).toBeLessThan(P.RESULT_PROMPT_Y + 20);
    });

    it('uses only letters, digits, symbols and spaces, with every label on the canvas', () => {
        for (const cleared of [false, true]) {
            for (const label of resultPromptArt(cleared).labels) {
                expect(label.text).not.toMatch(JAPANESE);
                expect(label.x - label.size).toBeGreaterThanOrEqual(0);
                expect(label.x + label.size).toBeLessThanOrEqual(WIDTH);
            }
        }
    });
});

describe('difficultyArt (the Title’s turtle and rabbit icons, no text)', () => {
    it('draws each icon inside its 84 x 84 plate and inside its tap rectangle', () => {
        for (const level of ['slow', 'normal'] as const) {
            const r = DIFFICULTY_RECTS[level];
            const cx = r.x + r.width / 2;
            const cy = r.y + r.height / 2;
            const shapes = difficultyArt(level, cx, cy);
            expect(shapes.length).toBeGreaterThan(4);
            const b = bounds(shapes);
            const plate = TITLE_LAYOUT.difficultyPlateSize / 2;
            expect(b.minX).toBeGreaterThanOrEqual(cx - plate);
            expect(b.maxX).toBeLessThanOrEqual(cx + plate);
            expect(b.minY).toBeGreaterThanOrEqual(cy - plate);
            expect(b.maxY).toBeLessThanOrEqual(cy + plate);
            expect(b.minX).toBeGreaterThanOrEqual(r.x);
            expect(b.maxX).toBeLessThanOrEqual(r.x + r.width);
            expect(b.minY).toBeGreaterThanOrEqual(r.y);
            expect(b.maxY).toBeLessThanOrEqual(r.y + r.height);
            expect(b.minX).toBeGreaterThanOrEqual(0);
            expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        }
    });

    it('tells the turtle (slow) and the rabbit (normal) apart', () => {
        const cx = TITLE_LAYOUT.difficultySlowX;
        const cy = TITLE_LAYOUT.difficultyY;
        const turtle = difficultyArt('slow', cx, cy);
        const rabbit = difficultyArt('normal', TITLE_LAYOUT.difficultyNormalX, cy);
        expect(turtle).not.toEqual(rabbit);
        // The turtle is a low, wide shell; the rabbit stands on long ears above its head.
        expect(bounds(turtle).maxY - bounds(turtle).minY).toBeLessThan(bounds(rabbit).maxY - bounds(rabbit).minY);
    });
});

describe('titleButtonArt (home icon and T keycap)', () => {
    it('fits inside the back-to-Title button rectangle', () => {
        const art = titleButtonArt();
        expect(art.labels.map((l) => l.text)).toEqual(['T']);
        const b = bounds(art.shapes);
        expect(b.minX).toBeGreaterThanOrEqual(P.RESULT_TITLE_X - P.RESULT_TITLE_W / 2);
        expect(b.maxX).toBeLessThanOrEqual(P.RESULT_TITLE_X + P.RESULT_TITLE_W / 2);
        expect(b.minY).toBeGreaterThanOrEqual(P.RESULT_TITLE_Y - P.RESULT_TITLE_H / 2);
        expect(b.maxY).toBeLessThanOrEqual(P.RESULT_TITLE_Y + P.RESULT_TITLE_H / 2);
        const label = art.labels[0];
        expect(label.x).toBeGreaterThanOrEqual(b.minX);
        expect(label.x).toBeLessThanOrEqual(b.maxX);
        expect(label.y).toBeGreaterThanOrEqual(b.minY);
        expect(label.y).toBeLessThanOrEqual(b.maxY);
    });
});
