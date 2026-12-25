import { describe, expect, it } from 'vitest';
import { IDENTITY, apply, initialRotation, isFacing, project, spun, type Mat3, type Point } from './math';
import { createPopLayout, faceAxes, featureDirection, headRadius, layoutPop, POP_SEGMENTS, type PopLayout } from './popShape';
import { popPoint } from './hit';
import type { Pop } from './pop';
import { popIn, seeded, SHAPE, TETRA } from './testing';

const O: Point = { x: 270, y: 480 };

const laidOut = (pop: Pop, m: Mat3 = IDENTITY): PopLayout => {
    const layout = createPopLayout();
    layoutPop(layout, pop, m, O);
    return layout;
};

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** True when p is inside the convex polygon or within `tolerance` px outside one of its edges. */
const inside = (polygon: readonly Point[], p: Point, tolerance = 1e-6): boolean => {
    let sign = 0;
    return polygon.every((a, i) => {
        const b = polygon[(i + 1) % polygon.length];
        const len = distance(a, b);
        if (len < 1e-9) return true;
        const side = ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / len;
        if (Math.abs(side) <= tolerance) return true;
        if (sign === 0) sign = Math.sign(side);
        return Math.sign(side) === sign;
    });
};

/** A pose reached by random drags. */
const randomPose = (rng: () => number): Mat3 => spun(spun(initialRotation(), rng() * 7, rng() * 7), rng() * 7, rng() * 7);

describe('headRadius (moleRadius 0.17, full size from half the height)', () => {
    it.each([
        [0, 0],
        [0.045, 0.085],
        [0.09, 0.17],
        [1.0, 0.17],
        [2.11, 0.17],
        [2.155, 0.085],
        [2.2, 0],
    ])('a Pop %f s old has a head of radius %f', (age, expected) => {
        expect(headRadius(age)).toBeCloseTo(expected, 9);
    });
});

describe('layoutPop seen from the front (hole 40, age 1)', () => {
    const pop = popIn(40);

    it('puts the head on the point a tap is judged against, with the perspective radius', () => {
        const { head, drawn } = laidOut(pop);
        const hit = project(popPoint(pop, IDENTITY), O);
        expect(drawn).toBe(true);
        expect(head.x).toBeCloseTo(hit.x, 9);
        expect(head.y).toBeCloseTo(hit.y, 9);
        expect(head.r).toBeCloseTo((0.17 * 120 * 6) / 4.7, 9);
    });

    it.each([
        ['left eye', [-0.35, -0.1, 0.93], [-0.3505, -0.1001, 0.9312]],
        ['right eye', [0.35, -0.1, 0.93], [0.3505, -0.1001, 0.9312]],
        ['nose', [0, 0.3, 0.95], [0, 0.3011, 0.9536]],
        ['left ear', [-0.6, -0.6, 0.5], [-0.6092, -0.6092, 0.5077]],
    ] as const)('turns the %s weights into a unit direction', (_, weights, expected) => {
        featureDirection(pop, weights).forEach((value, i) => expect(value).toBeCloseTo(expected[i], 4));
    });

    it('shows both eyes and the nose, and draws both ears after the head', () => {
        const { eyes, nose, ears } = laidOut(pop);
        expect([...eyes, nose].map((f) => f.visible)).toEqual([true, true, true]);
        expect(ears.map((e) => e.front)).toEqual([true, true]);
    });

    it('reaches the ear tip 1.7 head radii from the head centre', () => {
        const [left, right] = laidOut(pop).ears;
        const z = 1.3 + 1.7 * 0.17 * 0.5077;
        const f = 6 / (6 - z);
        expect(left.points[0].x).toBeCloseTo(O.x - 0.1761 * 120 * f, 1);
        expect(right.points[0].x).toBeCloseTo(O.x + 0.1761 * 120 * f, 1);
        expect(left.points[0].y).toBeCloseTo(O.y - 0.1761 * 120 * f, 1);
    });

    it.each([
        ['nose', (l: PopLayout) => l.nose, 0, 8.12],
        ['left eye', (l: PopLayout) => l.eyes[0], -9.45, -2.7],
        ['right eye', (l: PopLayout) => l.eyes[1], 9.45, -2.7],
    ])('puts the %s on the head sphere', (_, pick, dx, dy) => {
        const at = pick(laidOut(pop));
        expect(at.x - O.x).toBeCloseTo(dx, 1);
        expect(at.y - O.y).toBeCloseTo(dy, 1);
    });

    it('roots the middle of each ear base on the head sphere', () => {
        const [left, right] = laidOut(pop).ears;
        expect((left.points[1].x + left.points[2].x) / 2 - O.x).toBeCloseTo(-16.16, 1);
        expect((right.points[1].x + right.points[2].x) / 2 - O.x).toBeCloseTo(16.16, 1);
    });

    it('lifts the head off the hole on a tilted face', () => {
        const m = spun(IDENTITY, 0.8, 0);
        const { head } = laidOut(pop, m);
        const lifted = project(popPoint(pop, m), O);
        expect(head.x).toBeCloseTo(lifted.x, 9);
        expect(head.y).toBeCloseTo(lifted.y, 9);
        expect(distance(head, project(apply(m, pop.hole.center), O))).toBeGreaterThan(20);
    });

    it('moves the shadow only a quarter as far when the Pop is a quarter out', () => {
        const { shadow } = laidOut(popIn(40, 'mole', 0.045));
        expect(shadow.reduce((sum, p) => sum + p.x, 0) / shadow.length - O.x).toBeCloseTo(2.04, 2);
        expect(shadow.reduce((sum, p) => sum + p.y, 0) / shadow.length - O.y).toBeCloseTo(2.04, 2);
    });

    it('moves the shadow 8.15 px to the lower right of the hole', () => {
        const { shadow } = laidOut(pop);
        const cx = shadow.reduce((sum, p) => sum + p.x, 0) / shadow.length;
        const cy = shadow.reduce((sum, p) => sum + p.y, 0) / shadow.length;
        expect(cx - O.x).toBeCloseTo(8.15, 2);
        expect(cy - O.y).toBeCloseTo(8.15, 2);
    });

    it('keeps the shadow on a tilted face, moved by the offset along the face', () => {
        const m = spun(IDENTITY, 0.8, 0); // the +Z face now looks to the right
        const { shadow } = laidOut(pop, m);
        // spec: t = normalize(w - (w.n')n') with w = (1,1,0)/√2 and n' = (sin 0.8, 0, cos 0.8)
        const [sin, cos] = [Math.sin(0.8), Math.cos(0.8)];
        const raw = [(1 - sin * sin) * Math.SQRT1_2, Math.SQRT1_2, -sin * cos * Math.SQRT1_2];
        const len = Math.hypot(...raw);
        const hole = apply(m, pop.hole.center);
        const expected = project(
            [hole[0] + (raw[0] / len) * 0.08, hole[1] + (raw[1] / len) * 0.08, hole[2] + (raw[2] / len) * 0.08],
            O,
        );
        // opposite points of the circle meet, in space, at its centre: project the midpoint of the unprojected pair
        const a = shadow[0];
        const b = shadow[POP_SEGMENTS / 2];
        const cross = (expected.x - a.x) * (b.y - a.y) - (expected.y - a.y) * (b.x - a.x);
        const c = shadow[POP_SEGMENTS / 4];
        const d = shadow[(3 * POP_SEGMENTS) / 4];
        const cross2 = (expected.x - c.x) * (d.y - c.y) - (expected.y - c.y) * (d.x - c.x);
        // a perspective projection keeps straight lines: the centre lies on both diameters
        expect(cross / distance(a, b)).toBeCloseTo(0, 6);
        expect(cross2 / distance(c, d)).toBeCloseTo(0, 6);
    });

    it('makes the shadow 1.2 head radii wide, on the face', () => {
        const { shadow } = laidOut(pop);
        // opposite points of the circle are a diameter apart; the face is at z = 1 (f = 1.2)
        expect(distance(shadow[0], shadow[POP_SEGMENTS / 2])).toBeCloseTo(2 * 0.17 * 1.2 * 120 * 1.2, 6);
    });

    it('lights the upper left: the inner part sits up and to the left inside the outline', () => {
        const { hull, inner } = laidOut(pop);
        const mean = (ps: readonly Point[], k: 'x' | 'y') => ps.reduce((sum, p) => sum + p[k], 0) / ps.length;
        expect(inner).toHaveLength(hull.length);
        expect(mean(inner, 'x')).toBeLessThan(mean(hull, 'x'));
        expect(mean(inner, 'y')).toBeLessThan(mean(hull, 'y'));
        for (const p of inner) expect(inside(hull, p, 0.1)).toBe(true);
    });
});

describe('faceAxes (the face of a Pop, upright on the sides of the solid)', () => {
    const expectVector = (actual: readonly number[], expected: readonly number[]) =>
        actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 9));

    it.each([
        ['+Z', 40, [1, 0, 0], [0, 1, 0]],
        ['+X', 4, [0, 0, -1], [0, 1, 0]],
        ['-Z', 49, [-1, 0, 0], [0, 1, 0]],
        ['+Y', 22, [0, 0, 1], [1, 0, 0]],
    ])('on the %s face has these right and down axes', (_, hole, right, down) => {
        const axes = faceAxes(SHAPE.holes[hole]);
        expectVector(axes.right, right);
        expectVector(axes.down, down);
    });

    it('keeps "down" on every tetrahedron face unit length, on the face and pointing downwards', () => {
        for (const hole of TETRA.holes) {
            const { right, down } = faceAxes(hole);
            const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            expect(down[1]).toBeGreaterThan(0);
            expect(Math.hypot(...down)).toBeCloseTo(1, 9);
            expect(Math.hypot(...right)).toBeCloseTo(1, 9);
            expect(dot(down, hole.normal)).toBeCloseTo(0, 9);
            expect(dot(right, hole.normal)).toBeCloseTo(0, 9);
            expect(dot(right, down)).toBeCloseTo(0, 9);
        }
    });
});

describe('layoutPop size over the life', () => {
    it.each([0, 2.2, 3])('draws nothing for a Pop %f s old', (age) => {
        expect(laidOut(popIn(40, 'mole', age)).drawn).toBe(false);
    });

    it('can reuse one layout for another Pop without leaving anything of the first', () => {
        const layout = createPopLayout();
        layoutPop(layout, popIn(37, 'cat', 0.04), initialRotation(), O);
        layoutPop(layout, popIn(40), IDENTITY, O);
        const fresh = laidOut(popIn(40));
        expect(layout.head).toEqual(fresh.head);
        expect(layout.hull).toEqual(fresh.hull);
        expect(layout.inner).toEqual(fresh.inner);
        expect(layout.ears).toEqual(fresh.ears);
        expect(layout.shadow).toEqual(fresh.shadow);
    });

    it('stops being drawn when a reused layout gets a Pop with no size', () => {
        const layout = laidOut(popIn(40));
        layoutPop(layout, popIn(40, 'mole', 0), IDENTITY, O);
        expect(layout.drawn).toBe(false);
    });
});

describe('features turned away', () => {
    // On hole 40 the eyes point at z = d_z after a turn about Y; find the turn that puts the right eye at the limit.
    const eye = featureDirection(popIn(40), [0.35, -0.1, 0.93]);
    const turnFor = (z: number): number => {
        const amplitude = Math.hypot(eye[0], eye[2]);
        // z after rotY(a) is -sin(a) x + cos(a) z = amplitude cos(a + phase)
        return Math.acos(z / amplitude) - Math.atan2(eye[0], eye[2]);
    };

    it.each([
        [0.16, true],
        [0.14, false],
    ])('an eye whose direction has z = %f is drawn: %s', (z, visible) => {
        const m = spun(IDENTITY, turnFor(z), 0);
        expect(apply(m, eye)[2]).toBeCloseTo(z, 9);
        expect(laidOut(popIn(40), m).eyes[1].visible).toBe(visible);
    });

    /** A transform whose rotated z of `d` is exactly `z` (only the third row differs from the identity). */
    const depthOf = (d: readonly number[], z: number): Mat3 => [1, 0, 0, 0, 1, 0, 0, 0, z / d[2]];

    it('does not draw an eye whose direction has z exactly at the limit', () => {
        const m = depthOf(eye, 0.15);
        expect(apply(m, eye)[2]).toBe(0.15);
        expect(laidOut(popIn(40), m).eyes[1].visible).toBe(false);
    });

    it('does not draw a nose turned away', () => {
        const m = depthOf(featureDirection(popIn(40), [0, 0.3, 0.95]), 0.1);
        expect(laidOut(popIn(40), m).nose.visible).toBe(false);
    });

    it('draws an ear whose direction has z exactly 0 after the head', () => {
        const m: Mat3 = [1, 0, 0, 0, 1, 0, 1, -1, 0];
        const left = featureDirection(popIn(40), [-0.6, -0.6, 0.5]);
        expect(apply(m, left)[2]).toBe(0);
        expect(laidOut(popIn(40, 'cat'), m).ears[0].front).toBe(true);
    });

    it('draws an ear leaning away before the head', () => {
        const m = spun(IDENTITY, 1.3, 0);
        expect(laidOut(popIn(40, 'cat'), m).ears.map((e) => e.front)).toEqual([true, false]);
    });
});

describe.each([
    ['cube', SHAPE],
    ['tetrahedron', TETRA],
])('Pops on every seen hole of the %s in many poses', (_, shape) => {
    const rng = seeded(7);
    const cases: { pop: Pop; m: Mat3 }[] = [];
    for (let i = 0; i < 150; i++) {
        const m = randomPose(rng);
        for (const hole of shape.holes) {
            if (isFacing(m, hole)) cases.push({ pop: { hole, kind: 'cat', decoy: false, age: 1 }, m });
        }
    }

    it('narrows an ear that points at the camera instead of leaving a flat bar across the face', () => {
        for (const { pop, m } of cases) {
            const { head, ears } = laidOut(pop, m);
            for (const {
                points: [tip, b1, b2],
            } of ears) {
                const height = distance(tip, { x: (b1.x + b2.x) / 2, y: (b1.y + b2.y) / 2 });
                expect(distance(b1, b2)).toBeLessThanOrEqual(Math.max(0.3 * head.r, 1.3 * height) + 1e-6);
            }
        }
    });

    it('keeps at least one ear tip outside the head', () => {
        expect(cases.length).toBeGreaterThan(300);
        for (const { pop, m } of cases) {
            const { head, ears } = laidOut(pop, m);
            expect(Math.max(...ears.map((e) => distance(e.points[0], head)))).toBeGreaterThan(head.r);
        }
    });

    it('uses only points of the base or the head circle as corners of the outline (nothing bigger)', () => {
        for (const { pop, m } of cases) {
            const layout = laidOut(pop, m);
            const { hole } = pop;
            const r = headRadius(pop.age);
            const allowed = Array.from({ length: POP_SEGMENTS }, (_, i) => {
                const a = (i / POP_SEGMENTS) * Math.PI * 2;
                const rim = hole.center.map((c, k) => c + (hole.u[k] * Math.cos(a) + hole.v[k] * Math.sin(a)) * r);
                return [
                    project(apply(m, rim as [number, number, number]), O),
                    { x: layout.head.x + Math.cos(a) * layout.head.r, y: layout.head.y + Math.sin(a) * layout.head.r },
                ];
            }).flat();
            for (const corner of layout.hull) {
                expect(Math.min(...allowed.map((p) => distance(p, corner)))).toBeLessThan(1e-6);
            }
        }
    });

    it('outlines a body that holds the whole base and the whole head', () => {
        for (const { pop, m } of cases) {
            const layout = laidOut(pop, m);
            const { hole } = pop;
            const r = headRadius(pop.age);
            for (let i = 0; i < POP_SEGMENTS; i++) {
                const a = (i / POP_SEGMENTS) * Math.PI * 2;
                const rim = hole.center.map((c, k) => c + (hole.u[k] * Math.cos(a) + hole.v[k] * Math.sin(a)) * r);
                const base = project(apply(m, rim as [number, number, number]), O);
                const around = { x: layout.head.x + Math.cos(a) * layout.head.r, y: layout.head.y + Math.sin(a) * layout.head.r };
                expect(inside(layout.hull, base)).toBe(true);
                expect(inside(layout.hull, around)).toBe(true);
            }
        }
    });
});
