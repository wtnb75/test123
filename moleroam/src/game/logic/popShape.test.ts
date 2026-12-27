import { describe, expect, it } from 'vitest';
import {
    animalShape,
    bombShape,
    clockShape,
    convexHull,
    holeLook,
    popExtent,
    shadowShape,
    type CirclePt,
    type ShapePt,
} from './popShape';

// Hand-worked values from docs/spec.md "パラメータ表" and "テスト観点".
const HEAD_R = 42;
const HEAD_UP = 14;
const BASE_W = 96;
const BASE_H = 28;
const BASE_DOWN = 24;
const HIT_RADIUS = 70;

const close = (a: number, b: number, digits = 6) => expect(a).toBeCloseTo(b, digits);

/** True inside a convex polygon or on its edge, whichever way round its corners go. */
const insideConvex = (polygon: readonly ShapePt[], p: ShapePt): boolean => {
    let positive = false;
    let negative = false;
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const side = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        if (side > 1e-6) positive = true;
        else if (side < -1e-6) negative = true;
    }
    return !(positive && negative);
};

const distance = (a: ShapePt, b: ShapePt = { x: 0, y: 0 }): number => Math.hypot(a.x - b.x, a.y - b.y);

const triangleArea = ([a, b, c]: readonly ShapePt[]): number =>
    Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;

/** True inside a triangle (either winding) or on its edge. */
const insideTriangle = (tri: readonly [ShapePt, ShapePt, ShapePt], p: ShapePt): boolean => {
    const [a, b, c] = tri;
    const side = (u: ShapePt, v: ShapePt): number => (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x);
    const sides = [side(a, b), side(b, c), side(c, a)];
    return sides.every((s) => s >= -1e-6) || sides.every((s) => s <= 1e-6);
};

/** The points the hull is built from: a 24-gon on the base ellipse and on the head circle. */
const ringPoints = (): ShapePt[] => {
    const ring: ShapePt[] = [];
    for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ring.push({ x: Math.cos(a) * (BASE_W / 2), y: BASE_DOWN + Math.sin(a) * (BASE_H / 2) });
    }
    for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ring.push({ x: Math.cos(a) * HEAD_R, y: -HEAD_UP + Math.sin(a) * HEAD_R });
    }
    return ring;
};

describe('hole and shadow look', () => {
    it('shares one center for the mound and the hole, with the mound larger than the hole', () => {
        const look = holeLook();
        expect(look.mound).toEqual({ cx: 0, cy: 20, rx: 98, ry: 41 });
        expect(look.hole).toEqual({ cx: 0, cy: 20, rx: 75, ry: 30 });
        expect(look.mound.cy).toBe(look.hole.cy);
        expect(look.mound.rx).toBeGreaterThan(look.hole.rx);
        expect(look.mound.ry).toBeGreaterThan(look.hole.ry);
    });

    it('places the shadow to the lower right of the hole center at 96 by 36', () => {
        expect(shadowShape()).toEqual({ cx: 14, cy: 24, rx: 48, ry: 18 });
    });

    it('puts the clock face 14 px above the hole center with radius 46, inside the hit radius', () => {
        expect(clockShape()).toEqual({ cx: 0, cy: -14, r: 46, rimPx: 6 });
        expect(popExtent('clock')).toBe(60);
        expect(popExtent('clock')).toBeLessThanOrEqual(HIT_RADIUS);
    });
});

describe('bomb shape', () => {
    it('puts the round bomb 14 px above the hole center with radius bombRadius, inside the hit radius', () => {
        const b = bombShape();
        expect(b.cx).toBe(0);
        expect(b.cy).toBe(-14);
        expect(b.r).toBe(32);
        expect(b.fuse[1].y).toBeLessThan(b.cy); // the fuse and spark go up from the body
        expect(b.spark.r).toBeGreaterThan(0);
        // the spark tip is the farthest point: hypot(0.8 * 32, 14 + 1.25 * 32) + 6 = hypot(25.6, 54) + 6
        close(popExtent('bomb'), 65.7609, 3);
        expect(popExtent('bomb')).toBeLessThanOrEqual(HIT_RADIUS);
        // the highlight sits inside the body
        expect(distance(b.highlight, { x: b.cx, y: b.cy }) + b.highlight.r).toBeLessThan(b.r);
    });
});

describe('animal Pop shape', () => {
    it('puts every animal head 14 px above the hole center with radius 42', () => {
        for (const kind of ['mole', 'cat', 'golden'] as const) {
            expect(animalShape(kind).head).toEqual({ x: 0, y: -14, r: 42 });
        }
    });

    it('builds the torso as the convex hull of the base ellipse and the head circle', () => {
        for (const kind of ['mole', 'cat', 'golden'] as const) {
            const shape = animalShape(kind);
            for (const p of ringPoints()) {
                expect(insideConvex(shape.hull, p)).toBe(true);
            }
            const xs = shape.hull.map((p) => p.x);
            const ys = shape.hull.map((p) => p.y);
            close(Math.min(...xs), -48, 4);
            close(Math.max(...xs), 48, 4);
            close(Math.min(...ys), -56, 4);
            close(Math.max(...ys), 38, 4);
        }
    });

    it('keeps the lit inner part inside the hull and shifts it toward the upper left', () => {
        const shape = animalShape('mole');
        expect(shape.inner.length).toBe(shape.hull.length);
        for (const p of shape.inner) expect(insideConvex(shape.hull, p)).toBe(true);
        const hullCx = shape.hull.reduce((s, p) => s + p.x, 0) / shape.hull.length;
        const hullCy = shape.hull.reduce((s, p) => s + p.y, 0) / shape.hull.length;
        const innerCx = shape.inner.reduce((s, p) => s + p.x, 0) / shape.inner.length;
        const innerCy = shape.inner.reduce((s, p) => s + p.y, 0) / shape.inner.length;
        expect(innerCx).toBeLessThan(hullCx);
        expect(innerCy).toBeLessThan(hullCy);
    });

    it('places the highlight in the upper left of the head, inside the head circle', () => {
        const shape = animalShape('mole');
        const h = shape.head;
        expect(shape.highlight.x).toBeLessThan(h.x);
        expect(shape.highlight.y).toBeLessThan(h.y);
        expect(shape.highlight.r).toBeGreaterThan(0);
        expect(distance(shape.highlight, h) + shape.highlight.r).toBeLessThan(h.r);
    });

    it('draws two eyes inside the head, mirrored left and right, for every animal kind', () => {
        for (const kind of ['mole', 'cat', 'golden'] as const) {
            const shape = animalShape(kind);
            const [left, right] = shape.eyes;
            close(left.x, -13.44, 4);
            close(right.x, 13.44, 4);
            close(left.y, -18.2, 4);
            close(right.y, -18.2, 4);
            close(left.r, 5.88, 4);
            close(right.r, 5.88, 4);
            for (const eye of shape.eyes) {
                expect(distance(eye, shape.head) + eye.r).toBeLessThanOrEqual(shape.head.r);
            }
        }
    });

    it('gives moles and golden moles a nose below the eyes, and cats none', () => {
        for (const kind of ['mole', 'golden'] as const) {
            const shape = animalShape(kind);
            expect(shape.nose).not.toBeNull();
            const nose = shape.nose as CirclePt;
            close(nose.x, 0);
            close(nose.y, -1.4, 4);
            close(nose.r, 9.24, 4);
            expect(nose.y).toBeGreaterThan(shape.eyes[0].y);
            expect(distance(nose, shape.head) + nose.r).toBeLessThanOrEqual(shape.head.r);
        }
        expect(animalShape('cat').nose).toBeNull();
    });

    it('gives only the cat two symmetric ears whose tips leave the head circle', () => {
        expect(animalShape('mole').ears).toBeNull();
        expect(animalShape('golden').ears).toBeNull();
        const shape = animalShape('cat');
        expect(shape.ears).not.toBeNull();
        const ears = shape.ears!;
        expect(ears).toHaveLength(2);
        const [leftEar, rightEar] = ears;
        // mirror images: same heights, opposite x
        leftEar.points.forEach((p, i) => {
            close(p.x, -rightEar.points[i].x);
            close(p.y, rightEar.points[i].y);
        });
        ears.forEach((ear, earIndex) => {
            const side = earIndex === 0 ? -1 : 1;
            const [tip, innerBase, outerBase] = ear.points;
            // the tip is up and outward, 30 degrees from vertical, 52.5 px from the head center
            close(distance(tip, shape.head), 52.5, 4);
            expect(distance(tip, shape.head)).toBeGreaterThan(HEAD_R);
            close(tip.x - shape.head.x, side * Math.sin((30 * Math.PI) / 180) * 52.5, 4);
            close(tip.y - shape.head.y, -Math.cos((30 * Math.PI) / 180) * 52.5, 4);
            // both bases sit on the upper half of the head circle; the inner one is nearer the top
            close(distance(innerBase, shape.head), 42, 4);
            close(distance(outerBase, shape.head), 42, 4);
            expect(innerBase.y).toBeLessThan(shape.head.y);
            expect(outerBase.y).toBeLessThan(shape.head.y);
            expect(Math.abs(innerBase.x)).toBeLessThan(Math.abs(outerBase.x));
            expect(triangleArea(ear.points)).toBeGreaterThan(0);
            // the inner pink triangle is a similar triangle at 0.55
            const outerEdges = ear.points.map((p, i) => distance(p, ear.points[(i + 1) % 3]));
            const innerEdges = ear.inner.map((p, i) => distance(p, ear.inner[(i + 1) % 3]));
            innerEdges.forEach((len, i) => close(len / outerEdges[i], 0.55, 5));
            for (const p of ear.inner) expect(insideTriangle(ear.points, p)).toBe(true);
        });
    });

    it('uses the same shape for a golden mole as for a mole', () => {
        expect(animalShape('golden')).toEqual(animalShape('mole'));
    });

    it('keeps every animal Pop inside the hit radius, ears and outline included', () => {
        for (const kind of ['mole', 'cat', 'golden'] as const) {
            const extent = popExtent(kind);
            expect(extent).toBeLessThanOrEqual(HIT_RADIUS);
            expect(extent).toBeGreaterThan(HEAD_UP + HEAD_R);
        }
        // the cat's ears are the widest point: tip 65.0024 px from the hole center, plus half the 4 px outline
        close(popExtent('cat'), 67.0024, 3);
        // the mole's top: head center 14 up + radius 42, plus half the outline
        close(popExtent('mole'), 58);
    });
});

describe('convexHull', () => {
    it('returns the four corners of a square and drops the interior point', () => {
        const hull = convexHull([
            { x: 0, y: 0 },
            { x: 2, y: 0 },
            { x: 2, y: 2 },
            { x: 0, y: 2 },
            { x: 1, y: 1 },
        ]);
        expect(hull).toHaveLength(4);
        for (const corner of [
            { x: 0, y: 0 },
            { x: 2, y: 0 },
            { x: 2, y: 2 },
            { x: 0, y: 2 },
        ]) {
            expect(hull).toContainEqual(corner);
        }
    });

    it('keeps only the two ends of collinear points without duplicating points', () => {
        const hull = convexHull([
            { x: 1, y: 0 },
            { x: 0, y: 0 },
            { x: 2, y: 0 },
            { x: 2, y: 0 },
        ]);
        expect(hull).toEqual([
            { x: 0, y: 0 },
            { x: 2, y: 0 },
        ]);
    });

    it('does not modify the input points', () => {
        const input = [
            { x: 3, y: 1 },
            { x: 1, y: 1 },
            { x: 2, y: 3 },
        ];
        const copy = input.map((p) => ({ ...p }));
        convexHull(input);
        expect(input).toEqual(copy);
    });
});
