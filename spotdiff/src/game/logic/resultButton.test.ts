import { describe, expect, it } from 'vitest';
import { layoutFor } from './layout';
import type { LayoutKind } from './layout';
import { RESULT_TITLE_LABEL, inResultTitleButton, resultTapTarget, resultTitleRect } from './resultButton';

const KINDS: LayoutKind[] = ['portrait', 'landscape', 'wide'];

// Worked by hand from docs/spec.md "Result" (配置): centre y = layout centre + 240, 320x100, text 36px.
const WANT: Record<LayoutKind, { x: number; y: number; w: number; h: number; canvasH: number }> = {
    portrait: { x: 224, y: 1022, w: 320, h: 100, canvasH: 1664 },
    landscape: { x: 352, y: 574, w: 320, h: 100, canvasH: 768 },
    wide: { x: 672, y: 574, w: 320, h: 100, canvasH: 768 },
};

describe('Result "TITLE" button label', () => {
    it('reads TITLE', () => {
        expect(RESULT_TITLE_LABEL).toBe('TITLE');
    });
});

describe.each(KINDS)('Result "TITLE" button (%s)', (kind) => {
    const want = WANT[kind];
    const layout = layoutFor(kind);

    it('has the rectangle the spec gives', () => {
        const b = resultTitleRect(layout.center);
        expect([b.x, b.y, b.w, b.h, b.size]).toEqual([want.x, want.y, want.w, want.h, 36]);
        expect([b.cx, b.cy]).toEqual([want.x + want.w / 2, want.y + want.h / 2]);
    });

    it('fits the canvas and clears the prompt (centre + 130, 36px text)', () => {
        const b = resultTitleRect(layout.center);
        expect(b.y + b.h).toBeLessThanOrEqual(want.canvasH);
        expect(b.y).toBeGreaterThan(layout.center.y + 130 + 18);
    });

    it('counts the centre and the four corners (the edge) as inside', () => {
        expect(inResultTitleButton(layout.center, want.x + want.w / 2, want.y + want.h / 2)).toBe(true);
        for (const [x, y] of [
            [want.x, want.y],
            [want.x + want.w, want.y],
            [want.x, want.y + want.h],
            [want.x + want.w, want.y + want.h],
        ]) {
            expect(inResultTitleButton(layout.center, x, y)).toBe(true);
        }
    });

    it('treats one pixel outside each edge as outside', () => {
        expect(inResultTitleButton(layout.center, want.x - 1, want.y + 50)).toBe(false);
        expect(inResultTitleButton(layout.center, want.x + want.w + 1, want.y + 50)).toBe(false);
        expect(inResultTitleButton(layout.center, want.x + 160, want.y - 1)).toBe(false);
        expect(inResultTitleButton(layout.center, want.x + 160, want.y + want.h + 1)).toBe(false);
    });

    it('goes to the Title inside the button and replays everywhere else', () => {
        expect(resultTapTarget(layout.center, want.x + 160, want.y + 50)).toBe('title');
        expect(resultTapTarget(layout.center, want.x - 1, want.y + 50)).toBe('game');
        expect(resultTapTarget(layout.center, layout.center.x, layout.center.y + 130)).toBe('game');
        expect(resultTapTarget(layout.center, 0, 0)).toBe('game');
    });
});
