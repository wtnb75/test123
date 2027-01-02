import { describe, expect, it } from 'vitest';
import { HAND_SHADOW_OFFSET, guideFrameAt, guideMarks, handBounds, type GuideMark } from 'gesture-guide';
import {
    GUIDE_ARROW_LIFT,
    GUIDE_ARROW_OFFSET,
    GUIDE_DRAG_MS,
    GUIDE_FADE_MS,
    GUIDE_FINGER_RING,
    GUIDE_FINGER_SIZE,
    GUIDE_RING_MAX,
    GUIDE_RING_MIN,
    GUIDE_SHOW_MS,
    GUIDE_SLIDE_HALF,
    GUIDE_TAP_MS,
    GUIDE_TRACK_HALF,
    GUIDE_Y,
    PADDLE_HEIGHT,
    PADDLE_Y,
    PLAYER_H,
    SCREEN_WIDTH,
} from '../params';
import { stageTop } from './stages';
import { GUIDE, createGuide } from './guide';

const CX = SCREEN_WIDTH / 2;
const CY = GUIDE_Y;
const CYCLE_MS = GUIDE_DRAG_MS + GUIDE_TAP_MS;
/** Middle of the first tap of the two taps in the tap phase. */
const TAP_MID = GUIDE_DRAG_MS + GUIDE_TAP_MS / 4;

/** The box a guide frame's marks and hand occupy. */
const boundsOf = (marks: readonly GuideMark[]) => {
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
    const hand = handBounds(GUIDE_FINGER_SIZE);
    for (const mark of marks) {
        if (mark.kind === 'line') {
            add(mark.x1, mark.y1);
            add(mark.x2, mark.y2);
        } else if (mark.kind === 'triangle') {
            for (let i = 0; i < mark.points.length; i += 2) add(mark.points[i], mark.points[i + 1]);
        } else if (mark.kind === 'ring') {
            add(mark.x - mark.r - mark.width / 2, mark.y - mark.r - mark.width / 2);
            add(mark.x + mark.r + mark.width / 2, mark.y + mark.r + mark.width / 2);
        } else {
            add(mark.x + hand.minX, mark.y + hand.minY);
            add(
                mark.x + hand.maxX + GUIDE_FINGER_SIZE * HAND_SHADOW_OFFSET.x,
                mark.y + hand.maxY + GUIDE_FINGER_SIZE * HAND_SHADOW_OFFSET.y,
            );
        }
    }
    return { minX, maxX, minY, maxY };
};

describe('first-operation guide timing and visibility', () => {
    it('matches the game parameters in ms and dismisses on the first action', () => {
        expect(GUIDE.timing).toMatchObject({
            dragMs: GUIDE_DRAG_MS,
            tapMs: GUIDE_TAP_MS,
            tapPeriodMs: GUIDE_TAP_MS / 2,
            showMs: GUIDE_SHOW_MS,
            fadeMs: GUIDE_FADE_MS,
            dismissOnAction: true,
        });
        expect(GUIDE.geometry).toEqual({
            slideHalf: GUIDE_SLIDE_HALF,
            trackHalf: GUIDE_TRACK_HALF,
            ringMin: GUIDE_RING_MIN,
            ringMax: GUIDE_RING_MAX,
        });
        expect(GUIDE.style.finger).toMatchObject({ size: GUIDE_FINGER_SIZE, ring: GUIDE_FINGER_RING, angle: 0 });
        expect(GUIDE.style.tapArrow).toMatchObject({ offset: GUIDE_ARROW_OFFSET, lift: GUIDE_ARROW_LIFT });
    });

    it('shows the drag phase for GUIDE_DRAG_MS, then the tap phase', () => {
        expect(guideFrameAt(0, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(GUIDE_DRAG_MS - 0.001, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(GUIDE_DRAG_MS, GUIDE).phase).toBe('tap');
        expect(guideFrameAt(CYCLE_MS - 0.001, GUIDE).phase).toBe('tap');
        expect(guideFrameAt(CYCLE_MS, GUIDE).phase).toBe('drag');
        expect(guideFrameAt(100 * CYCLE_MS + 100, GUIDE).phase).toBe('drag');
    });

    it('fades out over GUIDE_FADE_MS ending at GUIDE_SHOW_MS', () => {
        const guide = createGuide();
        expect(guide.visible).toBe(true);
        guide.advance(GUIDE_SHOW_MS - GUIDE_FADE_MS);
        const full = guide.frame()?.alpha ?? 0;
        expect(full).toBeCloseTo(0.9, 9);
        guide.advance(GUIDE_FADE_MS / 2);
        expect(guide.frame()?.alpha).toBeCloseTo(0.45, 9);
        guide.advance(GUIDE_FADE_MS / 2);
        expect(guide.visible).toBe(false);
        expect(guide.frame()).toBeNull();
    });

    it('dismisses at once when the player acts', () => {
        const guide = createGuide();
        guide.act();
        expect(guide.visible).toBe(false);
        expect(guide.frame()).toBeNull();
    });

    it('does not advance while the play is stopped (paused or ended)', () => {
        const guide = createGuide();
        guide.advance(500, false);
        expect(guide.elapsedMs).toBe(0);
        guide.advance(500, true);
        expect(guide.elapsedMs).toBe(500);
        expect(guide.frame()?.phase).toBe('drag');
    });
});

describe('first-operation guide motion', () => {
    it('slides the finger left and right during the drag phase', () => {
        expect(guideFrameAt(0, GUIDE).fingerX).toBeCloseTo(0, 9);
        expect(guideFrameAt(GUIDE_DRAG_MS / 4, GUIDE).fingerX).toBeCloseTo(GUIDE_SLIDE_HALF, 9);
        expect(guideFrameAt(GUIDE_DRAG_MS / 2, GUIDE).fingerX).toBeCloseTo(0, 9);
        expect(guideFrameAt((GUIDE_DRAG_MS * 3) / 4, GUIDE).fingerX).toBeCloseTo(-GUIDE_SLIDE_HALF, 9);
        const move = guideFrameAt(GUIDE_DRAG_MS / 3, GUIDE);
        expect(move.press).toBe(0);
        expect(move.ringRadius).toBe(0);
        expect(move.ringAlpha).toBe(0);
    });

    it('taps twice in the tap phase with a growing ring and the finger pressed', () => {
        const start = guideFrameAt(GUIDE_DRAG_MS, GUIDE);
        expect(start.press).toBeCloseTo(0, 9);
        expect(start.ringRadius).toBeCloseTo(GUIDE_RING_MIN, 9);
        expect(start.ringAlpha).toBe(1);
        const mid = guideFrameAt(TAP_MID, GUIDE);
        expect(mid.press).toBeCloseTo(1, 9);
        expect(mid.ringRadius).toBeCloseTo((GUIDE_RING_MIN + GUIDE_RING_MAX) / 2, 9);
        expect(mid.ringAlpha).toBeCloseTo(0.5, 9);
        const second = guideFrameAt(GUIDE_DRAG_MS + GUIDE_TAP_MS * 0.75, GUIDE);
        expect(second.press).toBeCloseTo(1, 9);
        expect(second.fingerX).toBe(0);
    });

    it('draws the drag track with two arrows and the tap ring with an up arrow', () => {
        const drag = guideMarks(guideFrameAt(GUIDE_DRAG_MS / 4, GUIDE), CX, CY, GUIDE);
        expect(drag.filter((mark) => mark.kind === 'triangle')).toHaveLength(2);
        expect(drag.some((mark) => mark.kind === 'line')).toBe(true);
        expect(drag.some((mark) => mark.kind === 'hand')).toBe(true);
        const tap = guideMarks(guideFrameAt(TAP_MID, GUIDE), CX, CY, GUIDE);
        expect(tap.filter((mark) => mark.kind === 'ring')).toHaveLength(2);
        const arrow = tap.find((mark) => mark.kind === 'line');
        expect(arrow && arrow.kind === 'line' ? arrow.width : 0).toBe(4);
        const hand = tap.find((mark) => mark.kind === 'hand');
        expect(hand && hand.kind === 'hand' ? hand.x : -1).toBeCloseTo(CX, 9);
        expect(hand && hand.kind === 'hand' ? hand.y : -1).toBeGreaterThan(CY);
    });

    it('stays on screen, clear of the HUD and paddle, and above the blocks and player', () => {
        const playerTop = stageTop(1) - PLAYER_H;
        const paddleBottom = PADDLE_Y + PADDLE_HEIGHT / 2;
        for (let t = 0; t < CYCLE_MS * 2; t += 25) {
            const bounds = boundsOf(guideMarks(guideFrameAt(t, GUIDE), CX, CY, GUIDE));
            expect(bounds.minX).toBeGreaterThanOrEqual(0);
            expect(bounds.maxX).toBeLessThanOrEqual(SCREEN_WIDTH);
            expect(bounds.minY).toBeGreaterThan(paddleBottom);
            expect(bounds.maxY).toBeLessThan(playerTop);
        }
    });
});
