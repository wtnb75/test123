import { describe, expect, it } from 'vitest';

import {
    GUIDE_COLOR,
    PLAY_GUIDE_EDGE_MARGIN,
    PLAY_GUIDE_PERIOD_MS,
    PLAY_GUIDE_SIDE_OFFSET,
    TITLE_GUIDE_FINGER_RADIUS,
    TITLE_GUIDE_FINGER_RING,
    TITLE_GUIDE_MOVE_MS,
    TITLE_GUIDE_RELEASE_MS,
    TITLE_GUIDE_TRACK_HALF,
    playGuideKind,
    playGuidePulse,
    playGuideShapes,
    titleGuideFrame,
    titleGuideShapes,
    type GuideShape
} from './guide';

const allY = (shapes: GuideShape[]): number[] => shapes.flatMap((shape) => {
    if (shape.kind === 'line') return [shape.y1, shape.y2];
    if (shape.kind === 'circle' || shape.kind === 'ring') return [shape.y - shape.r, shape.y + shape.r];
    return [shape.points[1], shape.points[3], shape.points[5]];
});

const allX = (shapes: GuideShape[]): number[] => shapes.flatMap((shape) => {
    if (shape.kind === 'line') return [shape.x1, shape.x2];
    if (shape.kind === 'circle' || shape.kind === 'ring') return [shape.x - shape.r, shape.x + shape.r];
    return [shape.points[0], shape.points[2], shape.points[4]];
});

describe('titleGuideFrame', () => {
    it('drags the finger left and right in the move phase', () => {
        expect(titleGuideFrame(0)).toMatchObject({ phase: 'move', fingerX: 0 });
        expect(titleGuideFrame(TITLE_GUIDE_MOVE_MS / 4).fingerX).toBeCloseTo(TITLE_GUIDE_TRACK_HALF, 6);
        expect(titleGuideFrame(TITLE_GUIDE_MOVE_MS / 2).fingerX).toBeCloseTo(0, 6);
        expect(titleGuideFrame((TITLE_GUIDE_MOVE_MS * 3) / 4).fingerX).toBeCloseTo(-TITLE_GUIDE_TRACK_HALF, 6);
    });

    it('releases with a ring and a downward cue in the release phase, then loops', () => {
        const start = titleGuideFrame(TITLE_GUIDE_MOVE_MS);
        expect(start).toMatchObject({ phase: 'release', fingerX: 0, press: 0, ringAlpha: 1 });
        expect(start.ringRadius).toBe(TITLE_GUIDE_FINGER_RADIUS);

        const middle = titleGuideFrame(TITLE_GUIDE_MOVE_MS + TITLE_GUIDE_RELEASE_MS / 2);
        expect(middle.press).toBeCloseTo(1, 6);
        expect(middle.ringAlpha).toBeCloseTo(0.5, 6);
        expect(middle.ringRadius).toBeGreaterThan(TITLE_GUIDE_FINGER_RING);
        expect(middle.arrowAlpha).toBeGreaterThan(start.arrowAlpha);

        const looped = titleGuideFrame(TITLE_GUIDE_MOVE_MS + TITLE_GUIDE_RELEASE_MS);
        expect(looped).toEqual(titleGuideFrame(0));
        expect(titleGuideFrame(-1).phase).toBe('release');
    });
});

describe('titleGuideShapes', () => {
    it('draws the move track with outward arrows and the finger', () => {
        const frame = titleGuideFrame(TITLE_GUIDE_MOVE_MS / 4);
        const shapes = titleGuideShapes(frame, 270, 883);
        const triangles = shapes.filter((shape) => shape.kind === 'triangle');
        expect(triangles).toHaveLength(2);
        const left = triangles[0];
        const right = triangles[1];
        if (left.kind !== 'triangle' || right.kind !== 'triangle') expect.fail('triangles expected');
        // the left arrow points left of its base, the right one right of its base
        expect(left.points[0]).toBeLessThan(left.points[2]);
        expect(right.points[0]).toBeGreaterThan(right.points[2]);
        const finger = shapes.find((shape) => shape.kind === 'circle');
        expect(finger).toMatchObject({ x: 270 + TITLE_GUIDE_TRACK_HALF, y: 883, color: GUIDE_COLOR });
        expect(shapes.every((shape) => shape.alpha >= 0 && shape.alpha <= 1)).toBe(true);
    });

    it('draws a ring and a downward arrow in the release phase, fitting the hint area at the smallest height', () => {
        const shapes = titleGuideShapes(titleGuideFrame(TITLE_GUIDE_MOVE_MS + TITLE_GUIDE_RELEASE_MS / 2), 270, 810);
        expect(shapes.some((shape) => shape.kind === 'triangle')).toBe(true);
        expect(shapes.some((shape) => shape.kind === 'line')).toBe(true);
        expect(shapes.filter((shape) => shape.kind === 'ring')).toHaveLength(2);
        expect(Math.min(...allY(shapes))).toBeGreaterThanOrEqual(810 - 20);
        expect(Math.max(...allY(shapes))).toBeLessThanOrEqual(880);
    });

    it('scales every alpha by the given alpha', () => {
        for (const time of [0, TITLE_GUIDE_MOVE_MS, TITLE_GUIDE_MOVE_MS + TITLE_GUIDE_RELEASE_MS / 2]) {
            const shapes = titleGuideShapes(titleGuideFrame(time), 270, 883, 0.5);
            expect(shapes.every((shape) => shape.alpha >= 0 && shape.alpha <= 0.5 + 1e-9)).toBe(true);
        }
    });
});

describe('playGuideKind', () => {
    it('shows move until the player first moves, then release, and nothing after the first drop', () => {
        expect(playGuideKind(false, false)).toBe('move');
        expect(playGuideKind(false, true)).toBe('release');
        expect(playGuideKind(true, false)).toBe('none');
        expect(playGuideKind(true, true)).toBe('none');
    });
});

describe('playGuidePulse', () => {
    it('rises from 0 to 1 at the half period and back', () => {
        expect(playGuidePulse(0)).toBeCloseTo(0, 6);
        expect(playGuidePulse(PLAY_GUIDE_PERIOD_MS / 2)).toBeCloseTo(1, 6);
        expect(playGuidePulse(PLAY_GUIDE_PERIOD_MS)).toBeCloseTo(0, 6);
        expect(playGuidePulse(-1)).toBeCloseTo(playGuidePulse(PLAY_GUIDE_PERIOD_MS - 1), 9);
    });
});

describe('playGuideShapes', () => {
    const geometry = { centerX: 270, centerY: 250, bottomY: 470, width: 540 };

    it('draws pulsing left and right arrows beside the number for move', () => {
        const shapes = playGuideShapes('move', PLAY_GUIDE_PERIOD_MS / 2, geometry);
        expect(shapes).toHaveLength(2);
        const [left, right] = shapes;
        if (left.kind !== 'triangle' || right.kind !== 'triangle') expect.fail('triangles expected');
        expect(left.points[0]).toBeCloseTo(270 - PLAY_GUIDE_SIDE_OFFSET - 14, 6);
        expect(left.points[0]).toBeLessThan(left.points[2]);
        expect(right.points[0]).toBeCloseTo(270 + PLAY_GUIDE_SIDE_OFFSET + 14, 6);
        expect(right.points[0]).toBeGreaterThan(right.points[2]);
        expect(left.alpha).toBeCloseTo(1, 6);
        expect(playGuideShapes('move', 0, geometry)[0].alpha).toBeCloseTo(0.35, 6);
    });

    it('keeps the move arrow bases and tips the edge margin inside the screen when the number is at an edge', () => {
        const leftEdge = playGuideShapes('move', 0, { ...geometry, centerX: 0 });
        expect(Math.min(...allX(leftEdge))).toBe(PLAY_GUIDE_EDGE_MARGIN);
        expect(leftEdge[0].kind === 'triangle' && leftEdge[0].points[0]).toBe(PLAY_GUIDE_EDGE_MARGIN);
        const rightEdge = playGuideShapes('move', 0, { ...geometry, centerX: 540 });
        expect(Math.max(...allX(rightEdge))).toBe(540 - PLAY_GUIDE_EDGE_MARGIN);
        expect(rightEdge[1].kind === 'triangle' && rightEdge[1].points[0]).toBe(540 - PLAY_GUIDE_EDGE_MARGIN);
        // the bases stay inside the margin too
        expect(rightEdge[1].kind === 'triangle' && rightEdge[1].points[2]).toBe(540 - PLAY_GUIDE_EDGE_MARGIN - 14);
    });

    it('never lets a move arrow cross the edge margin for any position on the screen', () => {
        for (let centerX = -20; centerX <= 560; centerX += 20) {
            const shapes = playGuideShapes('move', 0, { ...geometry, centerX });
            expect(Math.min(...allX(shapes))).toBeGreaterThanOrEqual(PLAY_GUIDE_EDGE_MARGIN);
            expect(Math.max(...allX(shapes))).toBeLessThanOrEqual(540 - PLAY_GUIDE_EDGE_MARGIN);
        }
    });

    it('draws a pulsing downward arrow below the number for release', () => {
        const shapes = playGuideShapes('release', PLAY_GUIDE_PERIOD_MS / 2, geometry);
        expect(shapes.map((shape) => shape.kind)).toEqual(['line', 'triangle']);
        const line = shapes[0];
        const head = shapes[1];
        if (line.kind !== 'line' || head.kind !== 'triangle') expect.fail('down arrow expected');
        expect([line.x1, line.x2]).toEqual([270, 270]);
        expect([line.y1, line.y2]).toEqual([480, 498]);
        expect(head.points).toEqual([270, 508, 260, 498, 280, 498]);
        expect(line.alpha).toBeCloseTo(1, 6);
        expect(playGuideShapes('release', 0, geometry)[0].alpha).toBeCloseTo(0.35, 6);
    });
});
