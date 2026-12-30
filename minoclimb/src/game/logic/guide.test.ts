import { describe, expect, it } from 'vitest';
import { P, WIDTH } from '../params';
import { guideFrame, guideShapes, GUIDE_CYCLE, GUIDE_JUMP_TIME, GUIDE_MOVE_TIME, GUIDE_TAP_PERIOD } from './guide';

const CX = WIDTH / 2;
const CY = P.ROWS * P.CELL - P.CELL * 3;

describe('guideFrame (docs/spec/effects.md "guide")', () => {
    it('shows the move phase for GUIDE_MOVE_TIME, then the jump phase', () => {
        expect(GUIDE_MOVE_TIME).toBe(P.GUIDE_MOVE_TIME);
        expect(GUIDE_JUMP_TIME).toBe(P.GUIDE_JUMP_TIME);
        expect(GUIDE_CYCLE).toBe(P.GUIDE_MOVE_TIME + P.GUIDE_JUMP_TIME);
        expect(guideFrame(0).phase).toBe('move');
        expect(guideFrame(GUIDE_MOVE_TIME - 0.001).phase).toBe('move');
        expect(guideFrame(GUIDE_MOVE_TIME).phase).toBe('jump');
        expect(guideFrame(GUIDE_CYCLE - 0.001).phase).toBe('jump');
        expect(guideFrame(GUIDE_CYCLE).phase).toBe('move');
        expect(guideFrame(100 * GUIDE_CYCLE + 0.1).phase).toBe('move');
    });

    it('slides the finger right, back through the centre to the left, and back during the move phase', () => {
        expect(guideFrame(0).fingerX).toBeCloseTo(0, 9);
        expect(guideFrame(GUIDE_MOVE_TIME / 4).fingerX).toBeCloseTo(P.GUIDE_SLIDE_HALF, 9);
        expect(guideFrame(GUIDE_MOVE_TIME / 2).fingerX).toBeCloseTo(0, 9);
        expect(guideFrame((GUIDE_MOVE_TIME * 3) / 4).fingerX).toBeCloseTo(-P.GUIDE_SLIDE_HALF, 9);
        const move = guideFrame(GUIDE_MOVE_TIME / 3);
        expect(move.press).toBe(0);
        expect(move.ringRadius).toBe(0);
        expect(move.ringAlpha).toBe(0);
    });

    it('taps twice in the jump phase: the ring grows and fades, and the finger presses', () => {
        const start = guideFrame(GUIDE_MOVE_TIME);
        expect(start.press).toBeCloseTo(0, 9);
        expect(start.ringRadius).toBeCloseTo(P.GUIDE_RING_MIN, 9);
        expect(start.ringAlpha).toBe(1);
        const mid = guideFrame(GUIDE_MOVE_TIME + GUIDE_TAP_PERIOD / 2);
        expect(mid.press).toBeCloseTo(1, 9);
        expect(mid.ringRadius).toBeCloseTo((P.GUIDE_RING_MIN + P.GUIDE_RING_MAX) / 2, 9);
        expect(mid.ringAlpha).toBeCloseTo(0.5, 9);
        const end = guideFrame(GUIDE_MOVE_TIME + GUIDE_TAP_PERIOD * 0.99);
        expect(end.ringAlpha).toBeCloseTo(0.01, 6);
        expect(end.ringRadius).toBeGreaterThan((P.GUIDE_RING_MIN + P.GUIDE_RING_MAX) / 2);
        expect(end.fingerX).toBe(0);
    });

    it('wraps a negative time into the cycle', () => {
        const wrapped = guideFrame(-0.1);
        const expected = guideFrame(GUIDE_CYCLE - 0.1);
        expect(wrapped.phase).toBe(expected.phase);
        expect(wrapped.fingerX).toBeCloseTo(expected.fingerX, 9);
        expect(wrapped.press).toBeCloseTo(expected.press, 9);
        expect(wrapped.ringRadius).toBeCloseTo(expected.ringRadius, 9);
        expect(wrapped.ringAlpha).toBeCloseTo(expected.ringAlpha, 9);
    });

    it('keeps every finger position within GUIDE_SLIDE_HALF and every ring within its range', () => {
        for (let t = 0; t < GUIDE_CYCLE * 3; t += 0.05) {
            const f = guideFrame(t);
            expect(Math.abs(f.fingerX)).toBeLessThanOrEqual(P.GUIDE_SLIDE_HALF + 1e-9);
            expect(f.ringAlpha).toBeGreaterThanOrEqual(0);
            expect(f.ringAlpha).toBeLessThanOrEqual(1);
            expect(f.press).toBeGreaterThanOrEqual(0);
            expect(f.press).toBeLessThanOrEqual(1);
            if (f.phase === 'jump') {
                expect(f.ringRadius).toBeGreaterThanOrEqual(P.GUIDE_RING_MIN - 1e-9);
                expect(f.ringRadius).toBeLessThanOrEqual(P.GUIDE_RING_MAX + 1e-9);
            }
        }
    });
});

const bounds = (shapes: ReturnType<typeof guideShapes>) => {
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
        if (s.kind === 'line') {
            add(s.x1, s.y1);
            add(s.x2, s.y2);
        } else if (s.kind === 'triangle') {
            for (let i = 0; i < s.points.length; i += 2) add(s.points[i], s.points[i + 1]);
        } else if (s.kind === 'circle') {
            add(s.x - s.r, s.y - s.r);
            add(s.x + s.r, s.y + s.r);
        } else if (s.kind === 'ring') {
            add(s.x - s.r - s.width / 2, s.y - s.r - s.width / 2);
            add(s.x + s.r + s.width / 2, s.y + s.r + s.width / 2);
        } else {
            add(s.x, s.y);
            add(s.x + s.w, s.y + s.h);
        }
    }
    return { minX, maxX, minY, maxY };
};

describe('guideShapes', () => {
    it('draws a double-headed slide track and the finger in the move phase', () => {
        const frame = guideFrame(GUIDE_MOVE_TIME / 4);
        const shapes = guideShapes(frame, CX, CY, 0.5);
        const kinds = shapes.map((s) => s.kind);
        expect(kinds.filter((k) => k === 'triangle')).toHaveLength(2);
        expect(kinds).toContain('line');
        const fingerRing = shapes.find((s) => s.kind === 'ring');
        expect(fingerRing && fingerRing.kind === 'ring' ? fingerRing.x : 0).toBeCloseTo(CX + P.GUIDE_SLIDE_HALF, 9);
        const b = bounds(shapes);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        expect(b.maxY).toBeLessThanOrEqual(P.ROWS * P.CELL);
    });

    it('draws the tap ring, an up arrow and the pressed finger in the jump phase', () => {
        const frame = guideFrame(GUIDE_MOVE_TIME + GUIDE_TAP_PERIOD / 2);
        const shapes = guideShapes(frame, CX, CY, 0.55);
        const rings = shapes.filter((s) => s.kind === 'ring');
        expect(rings).toHaveLength(2);
        const tapRing = rings.find((s) => s.kind === 'ring' && s.r === frame.ringRadius);
        expect(tapRing && tapRing.kind === 'ring' ? tapRing.alpha : 0).toBeCloseTo(frame.ringAlpha * 0.55, 9);
        const up = shapes.find((s) => s.kind === 'line');
        expect(up && up.kind === 'line' ? up.width : 0).toBe(4);
        const b = bounds(shapes);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        // Stays clear of the bottom two board rows (where the player and landing frames are).
        expect(b.maxY).toBeLessThanOrEqual(P.ROWS * P.CELL - P.CELL * 2);
    });

    it('leaves out the tap ring when its opacity is zero', () => {
        const frame = { ...guideFrame(GUIDE_MOVE_TIME), ringAlpha: 0 };
        const shapes = guideShapes(frame, CX, CY, 1);
        expect(shapes.filter((s) => s.kind === 'ring')).toHaveLength(1);
    });
});
