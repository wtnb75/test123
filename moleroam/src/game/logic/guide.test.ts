import { describe, expect, it } from 'vitest';
import { guideFrameAt } from 'gesture-guide';
import { PARAMS } from '../params';
import { GUIDE, createGuide } from './guide';

const DRAG = PARAMS.guideDragMs;
const TAP = PARAMS.guideTapMs;
const CYCLE = DRAG + TAP;

describe('guide timing (docs/spec/effects.md "first-operation guide")', () => {
    it('shows the drag phase first and then the tap phase, repeating while under guideShowMs', () => {
        expect(guideFrameAt(0, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(DRAG - 1, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(DRAG, GUIDE).phase).toBe('tap');
        expect(guideFrameAt(CYCLE - 1, GUIDE).phase).toBe('tap');
        expect(guideFrameAt(CYCLE, GUIDE).phase).toBe('drag');
        expect(PARAMS.guideShowMs).toBeGreaterThan(CYCLE);
    });

    it('keeps the same guide parameters as before', () => {
        expect(GUIDE.timing).toMatchObject({
            dragMs: DRAG, tapMs: TAP, showMs: PARAMS.guideShowMs, dismissOnAction: true,
        });
        expect(GUIDE.timing.fadeMs).toBeUndefined();
        expect(GUIDE.geometry).toEqual({
            slideHalf: PARAMS.guideSlideHalf,
            trackHalf: PARAMS.guideTrackHalf,
            ringMin: PARAMS.guideRingMin,
            ringMax: PARAMS.guideRingMax,
        });
        expect(GUIDE.style.finger.size).toBe(PARAMS.guideFingerRadius);
        expect(GUIDE.style.finger.ring).toBe(PARAMS.guideFingerRing);
    });

    it('ends as soon as the player acts or when guideShowMs has passed', () => {
        const acted = createGuide();
        acted.advance(100);
        acted.act();
        expect(acted.frame()).toBeNull();
        expect(acted.visible).toBe(false);

        const late = createGuide();
        late.advance(PARAMS.guideShowMs - 1);
        expect(late.visible).toBe(true);
        expect(late.frame()).not.toBeNull();
        late.advance(1);
        expect(late.visible).toBe(false);
        expect(late.frame()).toBeNull();
    });

    it('keeps the guide time still while the game is paused', () => {
        const guide = createGuide();
        guide.advance(500);
        guide.advance(1000, false);
        expect(guide.elapsedMs).toBe(500);
        expect(guide.frame()?.phase).toBe('drag');
    });

    it('keeps a negative elapsed time inside the cycle', () => {
        expect(guideFrameAt(-1, GUIDE).phase).toBe('tap');
    });
});

describe('guide motion', () => {
    it('slides the finger along the track in the drag phase', () => {
        expect(guideFrameAt(0, GUIDE)).toMatchObject({
            phase: 'drag', progress: 0, fingerX: 0, press: 0, ringAlpha: 0, alpha: 1,
        });
        expect(guideFrameAt(DRAG / 4, GUIDE).fingerX).toBeCloseTo(PARAMS.guideSlideHalf, 9);
        expect(guideFrameAt(DRAG / 2, GUIDE)).toMatchObject({ phase: 'drag', progress: 0.5 });
        expect(guideFrameAt(DRAG / 2, GUIDE).fingerX).toBeCloseTo(0, 9);
        expect(guideFrameAt((DRAG * 3) / 4, GUIDE).fingerX).toBeCloseTo(-PARAMS.guideSlideHalf, 9);
    });

    it('presses the finger with an expanding ring in the tap phase, without fading out', () => {
        const start = guideFrameAt(DRAG, GUIDE);
        expect(start).toMatchObject({
            phase: 'tap', progress: 0, fingerX: 0, press: 0, ringAlpha: 1, alpha: 1,
        });
        expect(start.ringRadius).toBeCloseTo(PARAMS.guideRingMin, 9);
        const middle = guideFrameAt(DRAG + TAP / 2, GUIDE);
        expect(middle.press).toBeCloseTo(1, 9);
        expect(middle.progress).toBeCloseTo(0.5, 9);
        expect(middle.ringRadius).toBeCloseTo((PARAMS.guideRingMin + PARAMS.guideRingMax) / 2, 9);
        expect(middle.ringAlpha).toBeCloseTo(0.5, 9);
        const end = guideFrameAt(DRAG + TAP - 1, GUIDE);
        expect(end.ringAlpha).toBeGreaterThan(0);
        expect(end.ringAlpha).toBeLessThan(0.01);
        expect(guideFrameAt(PARAMS.guideShowMs - 1, GUIDE).alpha).toBe(1);
    });

    it('wraps around every cycle', () => {
        expect(guideFrameAt(CYCLE, GUIDE)).toEqual(guideFrameAt(0, GUIDE));
        expect(guideFrameAt(CYCLE + DRAG / 4, GUIDE).fingerX).toBeCloseTo(PARAMS.guideSlideHalf, 9);
        expect(guideFrameAt(-1, GUIDE).phase).toBe('tap');
    });
});
