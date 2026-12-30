import { describe, expect, it } from 'vitest';
import { guideFrameAt, guideMarks, handBounds, type HandBounds, type GuideMark } from 'gesture-guide';
import { P, WIDTH } from '../params';
import { GUIDE, createGuide } from './guide';

const CX = WIDTH / 2;
const CY = P.ROWS * P.CELL - P.CELL * 3;
const MOVE_MS = GUIDE.timing.dragMs;
const JUMP_MS = GUIDE.timing.tapMs;
const CYCLE_MS = MOVE_MS + JUMP_MS;
const TAP_MS = MOVE_MS + JUMP_MS / 2;

describe('guide timing (docs/spec/effects.md "guide")', () => {
    it('keeps the same times as the game parameters, in ms, with the fade at the end', () => {
        expect(MOVE_MS).toBe(P.GUIDE_MOVE_TIME * 1000);
        expect(JUMP_MS).toBe(P.GUIDE_JUMP_TIME * 1000);
        expect(CYCLE_MS).toBe((P.GUIDE_MOVE_TIME + P.GUIDE_JUMP_TIME) * 1000);
        expect(TAP_MS - MOVE_MS).toBe((P.GUIDE_JUMP_TIME / 2) * 1000);
        expect(GUIDE.timing).toMatchObject({
            showMs: P.HINT_TIME * 1000, fadeMs: P.HINT_FADE * 1000, dismissOnAction: false,
        });
    });

    it('shows the move phase for GUIDE_MOVE_TIME, then the jump phase', () => {
        expect(guideFrameAt(0, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(MOVE_MS - 0.001, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(MOVE_MS, GUIDE).phase).toBe('tap');
        expect(guideFrameAt(CYCLE_MS - 0.001, GUIDE).phase).toBe('tap');
        expect(guideFrameAt(CYCLE_MS, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(100 * CYCLE_MS + 100, GUIDE).phase).toBe('drag');
    });

    it('fades in a straight line over HINT_FADE, ending at HINT_TIME, and stays faint before', () => {
        const guide = createGuide();
        expect(guide.frame()?.alpha).toBeCloseTo(0.55, 9);
        guide.advance(P.HINT_TIME * 1000 - P.HINT_FADE * 1000);
        expect(guide.frame()?.alpha).toBeCloseTo(0.55, 9);
        guide.advance((P.HINT_FADE * 1000) / 2);
        expect(guide.frame()?.alpha).toBeCloseTo(0.275, 9);
        guide.advance((P.HINT_FADE * 1000) / 2);
        expect(guide.visible).toBe(false);
        expect(guide.frame()).toBeNull();
        guide.advance(1);
        expect(guide.visible).toBe(false);
    });

    it('does not hide on player action, and does not advance while the play is stopped', () => {
        const guide = createGuide();
        guide.act();
        expect(guide.visible).toBe(true);
        guide.advance(500, false);
        expect(guide.elapsedMs).toBe(0);
        guide.advance(500, true);
        expect(guide.elapsedMs).toBe(500);
        expect(guide.frame()?.phase).toBe('drag');
    });
});

describe('guide motion', () => {
    it('slides the finger right, back through the centre to the left, and back during the move phase', () => {
        expect(guideFrameAt(0, GUIDE).fingerX).toBeCloseTo(0, 9);
        expect(guideFrameAt(MOVE_MS / 4, GUIDE).fingerX).toBeCloseTo(P.GUIDE_SLIDE_HALF, 9);
        expect(guideFrameAt(MOVE_MS / 2, GUIDE).fingerX).toBeCloseTo(0, 9);
        expect(guideFrameAt((MOVE_MS * 3) / 4, GUIDE).fingerX).toBeCloseTo(-P.GUIDE_SLIDE_HALF, 9);
        const move = guideFrameAt(MOVE_MS / 3, GUIDE);
        expect(move.press).toBe(0);
        expect(move.ringRadius).toBe(0);
        expect(move.ringAlpha).toBe(0);
    });

    it('taps twice in the jump phase: the ring grows and fades, and the finger presses', () => {
        const start = guideFrameAt(MOVE_MS, GUIDE);
        expect(start.press).toBeCloseTo(0, 9);
        expect(start.ringRadius).toBeCloseTo(P.GUIDE_RING_MIN, 9);
        expect(start.ringAlpha).toBe(1);
        const mid = guideFrameAt(MOVE_MS + (JUMP_MS / 2) / 2, GUIDE);
        expect(mid.press).toBeCloseTo(1, 9);
        expect(mid.ringRadius).toBeCloseTo((P.GUIDE_RING_MIN + P.GUIDE_RING_MAX) / 2, 9);
        expect(mid.ringAlpha).toBeCloseTo(0.5, 9);
        const second = guideFrameAt(MOVE_MS + JUMP_MS / 2 + (JUMP_MS / 2) / 2, GUIDE);
        expect(second.press).toBeCloseTo(1, 9);
        const end = guideFrameAt(MOVE_MS + (JUMP_MS / 2) * 0.99, GUIDE);
        expect(end.ringAlpha).toBeCloseTo(0.01, 6);
        expect(end.ringRadius).toBeGreaterThan((P.GUIDE_RING_MIN + P.GUIDE_RING_MAX) / 2);
        expect(end.fingerX).toBe(0);
    });

    it('wraps a negative time into the cycle', () => {
        const wrapped = guideFrameAt(-100, GUIDE);
        const expected = guideFrameAt(CYCLE_MS - 100, GUIDE);
        expect(wrapped.phase).toBe(expected.phase);
        expect(wrapped.fingerX).toBeCloseTo(expected.fingerX, 9);
        expect(wrapped.press).toBeCloseTo(expected.press, 9);
        expect(wrapped.ringRadius).toBeCloseTo(expected.ringRadius, 9);
        expect(wrapped.ringAlpha).toBeCloseTo(expected.ringAlpha, 9);
    });

    it('keeps every finger position within GUIDE_SLIDE_HALF and every ring within its range', () => {
        for (let t = 0; t < CYCLE_MS * 3; t += 50) {
            const f = guideFrameAt(t, GUIDE);
            expect(Math.abs(f.fingerX)).toBeLessThanOrEqual(P.GUIDE_SLIDE_HALF + 1e-9);
            expect(f.ringAlpha).toBeGreaterThanOrEqual(0);
            expect(f.ringAlpha).toBeLessThanOrEqual(1);
            expect(f.press).toBeGreaterThanOrEqual(0);
            expect(f.press).toBeLessThanOrEqual(1);
            if (f.phase === 'tap') {
                expect(f.ringRadius).toBeGreaterThanOrEqual(P.GUIDE_RING_MIN - 1e-9);
                expect(f.ringRadius).toBeLessThanOrEqual(P.GUIDE_RING_MAX + 1e-9);
            }
        }
    });
});

const rotatedHand = (size: number): HandBounds => {
    const b = handBounds(size);
    const angle = GUIDE.style.finger.angle ?? 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const xs: number[] = [];
    const ys: number[] = [];
    for (const x of [b.minX, b.maxX]) {
        for (const y of [b.minY, b.maxY]) {
            xs.push(x * cos - y * sin);
            ys.push(x * sin + y * cos);
        }
    }
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

const bounds = (marks: readonly GuideMark[]) => {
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
    for (const m of marks) {
        if (m.kind === 'line') {
            add(m.x1, m.y1);
            add(m.x2, m.y2);
        } else if (m.kind === 'triangle') {
            for (let i = 0; i < m.points.length; i += 2) add(m.points[i], m.points[i + 1]);
        } else if (m.kind === 'ring') {
            add(m.x - m.r - m.width / 2, m.y - m.r - m.width / 2);
            add(m.x + m.r + m.width / 2, m.y + m.r + m.width / 2);
        } else {
            const h = rotatedHand(GUIDE.style.finger.size);
            add(m.x + h.minX, m.y + h.minY);
            add(m.x + h.maxX, m.y + h.maxY);
        }
    }
    return { minX, maxX, minY, maxY };
};

describe('guideMarks', () => {
    it('draws a double-headed slide track, the halo ring and the hand in the move phase', () => {
        const frame = guideFrameAt(MOVE_MS / 4, GUIDE);
        const marks = guideMarks(frame, CX, CY, GUIDE);
        const kinds = marks.map((s) => s.kind);
        expect(kinds.filter((k) => k === 'triangle')).toHaveLength(2);
        expect(kinds).toContain('line');
        expect(kinds).toContain('hand');
        const fingerRing = marks.find((s) => s.kind === 'ring');
        expect(fingerRing && fingerRing.kind === 'ring' ? fingerRing.x : 0).toBeCloseTo(CX + P.GUIDE_SLIDE_HALF, 9);
        const hand = marks.find((s) => s.kind === 'hand');
        expect(hand && hand.kind === 'hand' ? hand.x : 0).toBeCloseTo(CX + P.GUIDE_SLIDE_HALF, 9);
        expect(hand && hand.kind === 'hand' ? hand.alpha : 0).toBeCloseTo(0.55, 9);
        const b = bounds(marks);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        expect(b.maxY).toBeLessThanOrEqual(P.ROWS * P.CELL);
    });

    it('draws the tap ring, an up arrow and the pressed hand in the jump phase', () => {
        const frame = guideFrameAt(MOVE_MS + (JUMP_MS / 2) / 2, GUIDE);
        const marks = guideMarks(frame, CX, CY, GUIDE);
        const rings = marks.filter((s) => s.kind === 'ring');
        expect(rings).toHaveLength(2);
        const tapRing = rings.find((s) => s.kind === 'ring' && s.r === frame.ringRadius);
        expect(tapRing && tapRing.kind === 'ring' ? tapRing.alpha : 0).toBeCloseTo(frame.ringAlpha * 0.55, 9);
        const up = marks.find((s) => s.kind === 'line');
        expect(up && up.kind === 'line' ? up.width : 0).toBe(4);
        const hand = marks.find((s) => s.kind === 'hand');
        expect(hand && hand.kind === 'hand' ? hand.y : 0).toBeCloseTo(CY + 3 * frame.press, 9);
        const b = bounds(marks);
        expect(b.minX).toBeGreaterThanOrEqual(0);
        expect(b.maxX).toBeLessThanOrEqual(WIDTH);
        expect(b.minY).toBeGreaterThanOrEqual(0);
        // Stays clear of the bottom two board rows (where the player and landing frames are).
        expect(b.maxY).toBeLessThanOrEqual(P.ROWS * P.CELL - P.CELL * 2);
    });

    it('leaves out the tap ring when its opacity is zero', () => {
        const frame = { ...guideFrameAt(MOVE_MS, GUIDE), ringAlpha: 0 };
        const marks = guideMarks(frame, CX, CY, GUIDE);
        expect(marks.filter((s) => s.kind === 'ring')).toHaveLength(1);
    });

    it('keeps every mark of every phase inside the 360 px width and above the bottom two rows', () => {
        for (let t = 0; t < CYCLE_MS * 2; t += 50) {
            const b = bounds(guideMarks(guideFrameAt(t, GUIDE), CX, CY, GUIDE));
            expect(b.minX).toBeGreaterThanOrEqual(0);
            expect(b.maxX).toBeLessThanOrEqual(WIDTH);
            expect(b.minY).toBeGreaterThanOrEqual(0);
            expect(b.maxY).toBeLessThanOrEqual(P.ROWS * P.CELL - P.CELL * 2);
        }
    });
});
