import { describe, expect, it } from 'vitest';
import { GestureGuide, guideFrameAt, guideMarks, type GuideParams } from './guide';

const FULL: GuideParams = {
    timing: {
        dragMs: 1000,
        tapMs: 500,
        tapPeriodMs: 250,
        showMs: 4000,
        fadeMs: 400,
        dismissOnAction: true,
        maxAlpha: 0.5,
    },
    geometry: { slideHalf: 40, trackHalf: 80, ringMin: 10, ringMax: 30 },
    style: {
        pressDepth: 4,
        finger: { size: 12, angle: -Math.PI / 2, ring: 20, ringWidth: 3, ringAlpha: 0.8, alpha: 0.9 },
        track: { width: 5, alpha: 0.6, arrowAlpha: 0.8, arrowHead: 15, arrowHalf: 10 },
        tapRingWidth: 4,
        tapRingAlpha: 0.75,
        tapArrow: { offset: 30, lift: 6, head: 9, half: 7, stem: 18, width: 2 },
    },
};

const make = (patch?: (p: GuideParams) => void): GuideParams => {
    const p = JSON.parse(JSON.stringify(FULL)) as GuideParams;
    patch?.(p);
    return p;
};

const MINIMAL: GuideParams = {
    timing: { dragMs: 1000, tapMs: 500, showMs: 2000 },
    geometry: { slideHalf: 40, trackHalf: 80, ringMin: 10, ringMax: 30 },
    style: {
        pressDepth: 4,
        finger: { size: 12, ring: 20, ringWidth: 3, ringAlpha: 0.8 },
        track: { width: 5, alpha: 0.6, arrowAlpha: 0.8, arrowHead: 15, arrowHalf: 10 },
        tapRingWidth: 4,
        tapRingAlpha: 0.75,
    },
};

describe('guideFrameAt', () => {
    it('slides the finger on the drag phase and wraps the cycle', () => {
        const p = make();
        expect(guideFrameAt(0, p)).toMatchObject({
            phase: 'drag', progress: 0, fingerX: 0, press: 0, ringRadius: 0, ringAlpha: 0, alpha: 0.5,
        });
        expect(guideFrameAt(250, p).fingerX).toBeCloseTo(40, 9);
        expect(guideFrameAt(500, p).fingerX).toBeCloseTo(0, 9);
        expect(guideFrameAt(750, p).fingerX).toBeCloseTo(-40, 9);
        expect(guideFrameAt(1000, p).phase).toBe('tap');
        expect(guideFrameAt(1500, p)).toEqual(guideFrameAt(0, p));
        expect(guideFrameAt(-100, p).phase).toBe('tap');
        expect(guideFrameAt(-250, p).fingerX).toBeCloseTo(guideFrameAt(1250, p).fingerX, 9);
    });

    it('taps at each tapPeriodMs in the tap phase and grows/fades the ring', () => {
        const p = make();
        expect(guideFrameAt(1000, p)).toMatchObject({
            phase: 'tap', progress: 0, fingerX: 0, press: 0, ringRadius: 10, ringAlpha: 1,
        });
        const mid = guideFrameAt(1125, p);
        expect(mid.progress).toBeCloseTo(0.5, 9);
        expect(mid.press).toBeCloseTo(1, 9);
        expect(mid.ringRadius).toBeCloseTo(20, 9);
        expect(mid.ringAlpha).toBeCloseTo(0.5, 9);
        expect(guideFrameAt(1250, p).progress).toBeCloseTo(0, 9);
        expect(guideFrameAt(1375, p).press).toBeCloseTo(1, 9);
        const end = guideFrameAt(1499, p);
        expect(end.ringAlpha).toBeGreaterThan(0);
        expect(end.ringAlpha).toBeLessThan(0.01);
    });

    it('defaults to one tap per cycle, no fade, full opacity and no extra fields', () => {
        expect(guideFrameAt(1250, MINIMAL).progress).toBeCloseTo(0.5, 9);
        expect(guideFrameAt(1375, MINIMAL).press).toBeCloseTo(Math.sin(Math.PI * 0.75), 9);
        expect(guideFrameAt(1999, MINIMAL).alpha).toBe(1);
        expect(guideFrameAt(2000, MINIMAL).alpha).toBe(1);
    });

    it('fades linearly over fadeMs up to showMs, and stays at maxAlpha before the fade', () => {
        const p = make();
        expect(guideFrameAt(-10, p).alpha).toBeCloseTo(0.5, 9);
        expect(guideFrameAt(3600, p).alpha).toBeCloseTo(0.5, 9);
        expect(guideFrameAt(3800, p).alpha).toBeCloseTo(0.25, 9);
        expect(guideFrameAt(4000, p).alpha).toBe(0);
        expect(guideFrameAt(4500, p).alpha).toBe(0);
    });
});

describe('GestureGuide', () => {
    it('shows until showMs, advancing only while active', () => {
        const g = new GestureGuide(make());
        expect(g.visible).toBe(true);
        expect(g.elapsedMs).toBe(0);
        g.advance(1000);
        expect(g.elapsedMs).toBe(1000);
        expect(g.frame()?.phase).toBe('tap');
        g.advance(500, false);
        expect(g.elapsedMs).toBe(1000);
        g.advance(2999);
        expect(g.visible).toBe(true);
        expect(g.frame()?.alpha).toBeGreaterThan(0);
        g.advance(1);
        expect(g.visible).toBe(false);
        expect(g.frame()).toBeNull();
    });

    it('hides as soon as the player acts when dismissOnAction is on (default)', () => {
        const g = new GestureGuide(make());
        g.advance(100);
        g.act();
        expect(g.visible).toBe(false);
        expect(g.frame()).toBeNull();
        const fallback = new GestureGuide(make((p) => {
            delete p.timing.dismissOnAction;
        }));
        fallback.act();
        expect(fallback.visible).toBe(false);
    });

    it('keeps showing after an action when dismissOnAction is off', () => {
        const g = new GestureGuide(make((p) => {
            p.timing.dismissOnAction = false;
        }));
        g.advance(100);
        g.act();
        expect(g.visible).toBe(true);
        expect(g.frame()?.phase).toBe('drag');
    });

    it('advances by default when no active argument is given', () => {
        const g = new GestureGuide(make());
        g.advance(250);
        expect(g.elapsedMs).toBe(250);
    });
});

describe('guideMarks', () => {
    it('draws the drag track, its arrows, the halo ring and the hand', () => {
        const p = make();
        const marks = guideMarks(guideFrameAt(250, p), 100, 200, p);
        expect(marks).toEqual([
            { kind: 'line', x1: 20, y1: 200, x2: 180, y2: 200, width: 5, alpha: 0.3 },
            { kind: 'triangle', points: [5, 200, 20, 190, 20, 210], alpha: 0.4 },
            { kind: 'triangle', points: [195, 200, 180, 210, 180, 190], alpha: 0.4 },
            { kind: 'ring', x: 140, y: 200, r: 20, width: 3, alpha: 0.4 },
            { kind: 'hand', x: 140, y: 200, alpha: 0.45 },
        ]);
    });

    it('draws the tap ring, up arrow, pressed halo ring and hand in the tap phase', () => {
        const p = make();
        const marks = guideMarks(guideFrameAt(1125, p), 100, 200, p);
        expect(marks).toEqual([
            { kind: 'ring', x: 100, y: 200, r: 20, width: 4, alpha: 0.1875 },
            { kind: 'line', x1: 100, y1: 182, x2: 100, y2: 164, width: 2, alpha: 0.5 },
            { kind: 'triangle', points: [100, 155, 93, 164, 107, 164], alpha: 0.5 },
            { kind: 'ring', x: 100, y: 204, r: 20, width: 3, alpha: 0.4 },
            { kind: 'hand', x: 100, y: 204, alpha: 0.45 },
        ]);
    });

    it('leaves out the tap ring when its opacity is zero and the arrow when none is configured', () => {
        const p = make((x) => {
            delete x.style.tapArrow;
        });
        const frame = { ...guideFrameAt(1100, p), ringAlpha: 0 };
        expect(guideMarks(frame, 100, 200, p).map((m) => m.kind)).toEqual(['ring', 'hand']);
    });

    it('uses the default hand opacity and full opacity for the minimal guide', () => {
        const marks = guideMarks(guideFrameAt(250, MINIMAL), 100, 200, MINIMAL);
        expect(marks[marks.length - 1]).toEqual({ kind: 'hand', x: 140, y: 200, alpha: 1 });
        expect(marks[0]).toMatchObject({ kind: 'line', alpha: 0.6 });
    });
});
