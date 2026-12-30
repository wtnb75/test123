import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { guideFrame, guideKind } from './guide';

const DRAG = PARAMS.guideDragMs;
const TAP = PARAMS.guideTapMs;
const CYCLE = DRAG + TAP;

describe('guideKind', () => {
    it('shows the drag phase first and then the tap phase, repeating while under guideShowMs', () => {
        expect(guideKind(0, false)).toBe('drag');
        expect(guideKind(DRAG - 1, false)).toBe('drag');
        expect(guideKind(DRAG, false)).toBe('tap');
        expect(guideKind(CYCLE - 1, false)).toBe('tap');
        expect(guideKind(CYCLE, false)).toBe('drag');
        expect(PARAMS.guideShowMs).toBeGreaterThan(CYCLE);
    });

    it('ends as soon as the player acts or when guideShowMs has passed', () => {
        expect(guideKind(0, true)).toBe('none');
        expect(guideKind(100, true)).toBe('none');
        expect(guideKind(PARAMS.guideShowMs - 1, false)).not.toBe('none');
        expect(guideKind(PARAMS.guideShowMs, false)).toBe('none');
    });

    it('keeps a negative elapsed time inside the cycle', () => {
        expect(guideKind(-1, false)).toBe('tap');
    });
});

describe('guideFrame', () => {
    it('slides the finger along the track in the drag phase', () => {
        expect(guideFrame(0)).toMatchObject({ phase: 'drag', progress: 0, fingerX: 0, press: 0, ringAlpha: 0 });
        expect(guideFrame(DRAG / 4).fingerX).toBeCloseTo(PARAMS.guideSlideHalf, 9);
        expect(guideFrame(DRAG / 2)).toMatchObject({ phase: 'drag', progress: 0.5 });
        expect(guideFrame(DRAG / 2).fingerX).toBeCloseTo(0, 9);
        expect(guideFrame((DRAG * 3) / 4).fingerX).toBeCloseTo(-PARAMS.guideSlideHalf, 9);
    });

    it('presses the finger with an expanding ring in the tap phase', () => {
        const start = guideFrame(DRAG);
        expect(start).toMatchObject({ phase: 'tap', progress: 0, fingerX: 0, press: 0, ringAlpha: 1 });
        expect(start.ringRadius).toBeCloseTo(PARAMS.guideRingMin, 9);
        const middle = guideFrame(DRAG + TAP / 2);
        expect(middle.press).toBeCloseTo(1, 9);
        expect(middle.progress).toBeCloseTo(0.5, 9);
        expect(middle.ringRadius).toBeCloseTo((PARAMS.guideRingMin + PARAMS.guideRingMax) / 2, 9);
        expect(middle.ringAlpha).toBeCloseTo(0.5, 9);
        const end = guideFrame(DRAG + TAP - 1);
        expect(end.ringAlpha).toBeGreaterThan(0);
        expect(end.ringAlpha).toBeLessThan(0.01);
    });

    it('wraps around every cycle', () => {
        expect(guideFrame(CYCLE)).toEqual(guideFrame(0));
        expect(guideFrame(CYCLE + DRAG / 4).fingerX).toBeCloseTo(PARAMS.guideSlideHalf, 9);
        expect(guideFrame(-1).phase).toBe('tap');
    });
});
