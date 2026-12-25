// Screen geometry of a solid-looking Pop (docs/spec.md "Pop の立体表現"). Pure: the Scene only paints the result.
// Every point object is created once in createPopLayout and reused each frame.
import {
    CUBE_SCALE_PX,
    CAMERA_DISTANCE,
    EAR_LENGTH_RATIO,
    FEATURE_MIN_NORMAL_Z,
    MOLE_RADIUS,
    POP_GROW_RATIO,
    POP_HEIGHT,
    SHADOW_OFFSET,
    SHADOW_RADIUS_RATIO,
} from '../params';
import { add, apply, type Mat3, type Point, type Vec3 } from './math';
import { popHeight, type Pop } from './pop';

/** Points of one circle (the head, the body's base, the shadow). */
export const POP_SEGMENTS = 20;
const COS_SIN: readonly (readonly [number, number])[] = Array.from({ length: POP_SEGMENTS }, (_, i) => {
    const a = (i / POP_SEGMENTS) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)] as const;
});

/** Half width of an ear's base, as a ratio of the head's screen radius. */
const EAR_HALF_WIDTH_RATIO = 0.45;
/** An ear seen end-on narrows with its visible height (half width per height), down to a small stub. */
const EAR_HALF_WIDTH_PER_HEIGHT = 0.65;
const EAR_MIN_HALF_WIDTH_RATIO = 0.15;
/** The lit inner part of the body: the outline shrunk about its middle and moved to the upper left. */
const INNER_SCALE = 0.78;
const INNER_SHIFT_RATIO = 0.12;

/** Feature directions on the head sphere, as (s, t, n) weights: face right, face down, face normal. */
type Weights = readonly [number, number, number];
const EYES: readonly Weights[] = [
    [-0.35, -0.1, 0.93],
    [0.35, -0.1, 0.93],
];
const NOSE: Weights = [0, 0.3, 0.95];
const EARS: readonly Weights[] = [
    [-0.6, -0.6, 0.5],
    [0.6, -0.6, 0.5],
];

export interface Feature extends Point {
    visible: boolean;
}

export interface Ear {
    /** [tip, base1, base2] */
    readonly points: readonly [Point, Point, Point];
    /** Drawn after the head (the ear leans towards the viewer), else before it. */
    front: boolean;
}

export interface PopLayout {
    /** False while the Pop has no size (the moment it comes out or goes in). */
    drawn: boolean;
    readonly head: { x: number; y: number; r: number };
    /** Outline of body + head: the convex hull of the base ellipse and the head circle. */
    readonly hull: Point[];
    /** The lit part inside the outline (same number of points). */
    readonly inner: Point[];
    readonly eyes: readonly [Feature, Feature];
    readonly nose: Feature;
    readonly ears: readonly [Ear, Ear];
    readonly shadow: readonly Point[];
}

/** Scratch points of one layout, kept apart from what the Scene reads. */
interface Pool {
    readonly ring: Point[];
    readonly inner: Point[];
    readonly lower: Point[];
    readonly upper: Point[];
}
const pools = new WeakMap<PopLayout, Pool>();

const points = (n: number): Point[] => Array.from({ length: n }, () => ({ x: 0, y: 0 }));
const feature = (): Feature => ({ x: 0, y: 0, visible: false });
const ear = (): Ear => ({ points: [...points(3)] as [Point, Point, Point], front: false });

export function createPopLayout(): PopLayout {
    const layout: PopLayout = {
        drawn: false,
        head: { x: 0, y: 0, r: 0 },
        hull: [],
        inner: [],
        eyes: [feature(), feature()],
        nose: feature(),
        ears: [ear(), ear()],
        shadow: points(POP_SEGMENTS),
    };
    pools.set(layout, { ring: points(2 * POP_SEGMENTS), inner: points(2 * POP_SEGMENTS), lower: [], upper: [] });
    return layout;
}

/** Head radius (solid-local length) at `age`: grows with the height up to POP_GROW_RATIO of it. */
export function headRadius(age: number): number {
    return MOLE_RADIUS * Math.min(1, popHeight(age) / POP_HEIGHT / POP_GROW_RATIO);
}

/**
 * The face's own "right" and "down": down is the solid's +y laid onto the face (the face's v where the face
 * looks straight up or down), so the faces on the sides of the solid are all upright.
 */
export function faceAxes({ normal, v }: Pop['hole']): { right: Vec3; down: Vec3 } {
    const [x, y, z] = normal;
    const length = Math.hypot(x, z);
    const down: Vec3 = length < 1e-9 ? v : [(-y * x) / length, length, (-y * z) / length];
    // right = down × normal
    const right: Vec3 = [down[1] * z - down[2] * y, down[2] * x - down[0] * z, down[0] * y - down[1] * x];
    return { right, down };
}

/** A feature direction in solid-local coordinates (unit length). */
export function featureDirection(pop: Pop, [a, b, c]: Weights): Vec3 {
    const { normal } = pop.hole;
    const { right, down } = faceAxes(pop.hole);
    const len = Math.hypot(a, b, c);
    return [
        (right[0] * a + down[0] * b + normal[0] * c) / len,
        (right[1] * a + down[1] * b + normal[1] * c) / len,
        (right[2] * a + down[2] * b + normal[2] * c) / len,
    ];
}

/** project() of an already-rotated point, written into `out`. */
function place(out: Point, x: number, y: number, z: number, o: Point): void {
    const f = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
    out.x = o.x + x * CUBE_SCALE_PX * f;
    out.y = o.y + y * CUBE_SCALE_PX * f;
}

/** A circle of radius `r` lying on the face: rotated centre `c`, rotated tangents `u`, `v`. */
function surfaceCircle(out: readonly Point[], from: number, c: Vec3, u: Vec3, v: Vec3, r: number, o: Point): void {
    for (let i = 0; i < POP_SEGMENTS; i++) {
        const a = COS_SIN[i][0] * r;
        const b = COS_SIN[i][1] * r;
        place(out[from + i], c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b, o);
    }
}

const byXThenY = (a: Point, b: Point): number => a.x - b.x || a.y - b.y;

/** Adds `p` to a half hull (monotone chain), dropping the points that stop it being convex. */
function extend(chain: Point[], p: Point): void {
    while (chain.length >= 2) {
        const a = chain[chain.length - 2];
        const b = chain[chain.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        chain.pop();
    }
    chain.push(p);
}

/** Convex hull of the pool's ring points, written into `hull` (references into the ring). */
function convexHull(pool: Pool, hull: Point[]): void {
    const { ring, lower, upper } = pool;
    ring.sort(byXThenY);
    lower.length = 0;
    upper.length = 0;
    for (let i = 0; i < ring.length; i++) extend(lower, ring[i]);
    for (let i = ring.length - 1; i >= 0; i--) extend(upper, ring[i]);
    hull.length = 0;
    // each chain ends where the other one starts
    for (let i = 0; i < lower.length - 1; i++) hull.push(lower[i]);
    for (let i = 0; i < upper.length - 1; i++) hull.push(upper[i]);
}

function litPart(layout: PopLayout, pool: Pool): void {
    const { hull, inner, head } = layout;
    let cx = 0;
    let cy = 0;
    for (const p of hull) {
        cx += p.x / hull.length;
        cy += p.y / hull.length;
    }
    const shift = head.r * INNER_SHIFT_RATIO;
    inner.length = 0;
    hull.forEach((p, i) => {
        const q = pool.inner[i];
        q.x = cx + (p.x - cx) * INNER_SCALE - shift;
        q.y = cy + (p.y - cy) * INNER_SCALE - shift;
        inner.push(q);
    });
}

function placeFeature(out: Feature, m: Mat3, pop: Pop, w: Weights, q: Vec3, r: number, o: Point): void {
    const d = apply(m, featureDirection(pop, w));
    place(out, q[0] + d[0] * r, q[1] + d[1] * r, q[2] + d[2] * r, o);
    out.visible = d[2] > FEATURE_MIN_NORMAL_Z;
}

function placeEar(out: Ear, m: Mat3, pop: Pop, w: Weights, q: Vec3, r: number, o: Point, screenR: number): void {
    const d = apply(m, featureDirection(pop, w));
    const [tip, b1, b2] = out.points;
    const reach = r * EAR_LENGTH_RATIO;
    place(tip, q[0] + d[0] * reach, q[1] + d[1] * reach, q[2] + d[2] * reach, o);
    // b1 holds the base's middle (on the head sphere) until the two corners are spread across it
    place(b1, q[0] + d[0] * r, q[1] + d[1] * r, q[2] + d[2] * r, o);
    const dx = tip.x - b1.x;
    const dy = tip.y - b1.y;
    const len = Math.hypot(dx, dy);
    const half = Math.min(
        screenR * EAR_HALF_WIDTH_RATIO,
        Math.max(screenR * EAR_MIN_HALF_WIDTH_RATIO, len * EAR_HALF_WIDTH_PER_HEIGHT),
    );
    const nx = len > 0 ? (-dy / len) * half : half;
    const ny = len > 0 ? (dx / len) * half : 0;
    b2.x = b1.x - nx;
    b2.y = b1.y - ny;
    b1.x += nx;
    b1.y += ny;
    out.front = d[2] >= 0;
}

/** The shadow lies on the face, moved from the hole towards the lower right of the screen. */
function placeShadow(layout: PopLayout, m: Mat3, pop: Pop, r: number, o: Point): void {
    const { hole } = pop;
    const c = apply(m, hole.center);
    const n = apply(m, hole.normal);
    const s = Math.SQRT1_2;
    const dot = n[0] * s + n[1] * s;
    const t: Vec3 = [s - n[0] * dot, s - n[1] * dot, -n[2] * dot];
    const k = popHeight(pop.age) / POP_HEIGHT;
    const centre = add(c, t, (SHADOW_OFFSET * k) / Math.hypot(t[0], t[1], t[2]));
    surfaceCircle(layout.shadow, 0, centre, apply(m, hole.u), apply(m, hole.v), r * SHADOW_RADIUS_RATIO, o);
}

/** Fills `layout` with the Pop's shape at its age, seen in the pose `m`. */
export function layoutPop(layout: PopLayout, pop: Pop, m: Mat3, o: Point): void {
    const r = headRadius(pop.age);
    layout.drawn = r > 0;
    if (!layout.drawn) return;
    const pool = pools.get(layout)!;
    const { hole } = pop;
    const q = apply(m, add(hole.center, hole.normal, popHeight(pop.age)));
    const screenR = (r * CUBE_SCALE_PX * CAMERA_DISTANCE) / (CAMERA_DISTANCE - q[2]);

    place(layout.head, q[0], q[1], q[2], o);
    layout.head.r = screenR;
    surfaceCircle(pool.ring, 0, apply(m, hole.center), apply(m, hole.u), apply(m, hole.v), r, o);
    for (let i = 0; i < POP_SEGMENTS; i++) {
        const p = pool.ring[POP_SEGMENTS + i];
        p.x = layout.head.x + COS_SIN[i][0] * screenR;
        p.y = layout.head.y + COS_SIN[i][1] * screenR;
    }
    convexHull(pool, layout.hull);
    litPart(layout, pool);

    EYES.forEach((w, i) => placeFeature(layout.eyes[i], m, pop, w, q, r, o));
    placeFeature(layout.nose, m, pop, NOSE, q, r, o);
    EARS.forEach((w, i) => placeEar(layout.ears[i], m, pop, w, q, r, o, screenR));
    placeShadow(layout, m, pop, r, o);
}

/** True inside a convex polygon or on its edge, whichever way round its corners go. */
function insideConvex(polygon: readonly Point[], x: number, y: number): boolean {
    let positive = false;
    let negative = false;
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const side = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
        if (side > 1e-9) positive = true;
        else if (side < -1e-9) negative = true;
    }
    return !(positive && negative);
}

/** Whether (x, y) is on what is seen of the Pop: its body and head, and a cat's ears. */
export function popCovers(layout: PopLayout, kind: Pop['kind'], x: number, y: number): boolean {
    if (!layout.drawn) return false;
    if (insideConvex(layout.hull, x, y)) return true;
    return kind === 'cat' && layout.ears.some((e) => insideConvex(e.points, x, y));
}
