// Screen geometry of the Pops and holes (docs/spec.md "Game board" and "Pop look"). Pure and fixed per kind:
// the Scene only paints the shapes, relative to the hole center (0, 0).
import { PARAMS } from '../params';

export type AnimalKind = 'mole' | 'cat' | 'golden';
export type PopLookKind = AnimalKind | 'clock' | 'bomb';

export interface ShapePt {
    x: number;
    y: number;
}

export interface CirclePt extends ShapePt {
    r: number;
}

export interface EllipseShape {
    /** Center relative to the hole center. */
    cx: number;
    cy: number;
    rx: number;
    ry: number;
}

export interface EarShape {
    /** [tip, inner base, outer base] on the head circle. */
    readonly points: readonly [ShapePt, ShapePt, ShapePt];
    /** The pink inside: the same triangle scaled about its middle. */
    readonly inner: readonly [ShapePt, ShapePt, ShapePt];
}

export interface AnimalShape {
    readonly head: CirclePt;
    /** Outline of the torso and head: the convex hull of the base ellipse and the head circle. */
    readonly hull: readonly ShapePt[];
    /** The lit middle tone inside the outline, shifted towards the upper left. */
    readonly inner: readonly ShapePt[];
    readonly highlight: CirclePt;
    readonly eyes: readonly [CirclePt, CirclePt];
    /** Only moles and golden moles have a nose; cats have ears instead. */
    readonly nose: CirclePt | null;
    readonly ears: readonly [EarShape, EarShape] | null;
}

export interface HoleLook {
    readonly mound: EllipseShape;
    readonly hole: EllipseShape;
}

export interface ClockShape {
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
    readonly rimPx: number;
}

/** The bomb (docs/spec/items.md bomb): a dark round body, a highlight, and a fuse ending in a spark. */
export interface BombShape {
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
    readonly highlight: CirclePt;
    /** The fuse, from the body's upper right to the spark. */
    readonly fuse: readonly [ShapePt, ShapePt];
    readonly spark: CirclePt;
}

const SEGMENTS = 24;
const DEG = Math.PI / 180;
/** The lit inner part of the body: the hull shrunk about its middle and moved to the upper left. */
const INNER_SCALE = 0.78;
const INNER_SHIFT_RATIO = 0.12;

const cross = (o: ShapePt, a: ShapePt, b: ShapePt): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

const byXThenY = (a: ShapePt, b: ShapePt): number => a.x - b.x || a.y - b.y;

/** Convex hull (monotone chain) of the given points, without duplicating the first point. */
export function convexHull(points: readonly ShapePt[]): ShapePt[] {
    const sorted = points.map((p) => ({ x: p.x, y: p.y })).sort(byXThenY);
    const lower: ShapePt[] = [];
    for (const p of sorted) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
    }
    const upper: ShapePt[] = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
        const p = sorted[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
    }
    lower.pop();
    upper.pop();
    return [...lower, ...upper];
}

function litPart(hull: readonly ShapePt[], headRadius: number): ShapePt[] {
    let cx = 0;
    let cy = 0;
    for (const p of hull) {
        cx += p.x / hull.length;
        cy += p.y / hull.length;
    }
    const shift = headRadius * INNER_SHIFT_RATIO;
    return hull.map((p) => ({
        x: cx + (p.x - cx) * INNER_SCALE - shift,
        y: cy + (p.y - cy) * INNER_SCALE - shift,
    }));
}

function buildAnimal(withEars: boolean): AnimalShape {
    const r = PARAMS.headRadius;
    const hx = 0;
    const hy = -PARAMS.headOffsetY;
    const brx = PARAMS.popBaseWidth / 2;
    const bry = PARAMS.popBaseHeight / 2;
    const by = PARAMS.popBaseOffsetY;
    const ring: ShapePt[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
        const a = (i / SEGMENTS) * Math.PI * 2;
        ring.push({ x: Math.cos(a) * brx, y: by + Math.sin(a) * bry });
    }
    for (let i = 0; i < SEGMENTS; i++) {
        const a = (i / SEGMENTS) * Math.PI * 2;
        ring.push({ x: hx + Math.cos(a) * r, y: hy + Math.sin(a) * r });
    }
    const hull = convexHull(ring);
    const inner = litPart(hull, r);
    const highlight: CirclePt = { x: hx - r * 0.3, y: hy - r * 0.35, r: r * 0.32 };
    const eyeR = r * PARAMS.eyeRadiusRatio;
    const eyes: readonly [CirclePt, CirclePt] = [
        { x: hx - r * PARAMS.eyeOffsetX, y: hy - r * PARAMS.eyeOffsetY, r: eyeR },
        { x: hx + r * PARAMS.eyeOffsetX, y: hy - r * PARAMS.eyeOffsetY, r: eyeR },
    ];
    const nose: CirclePt | null = withEars
        ? null
        : { x: hx, y: hy + r * PARAMS.noseOffsetY, r: r * PARAMS.noseRadiusRatio };
    let ears: readonly [EarShape, EarShape] | null = null;
    if (withEars) {
        const makeEar = (side: 1 | -1): EarShape => {
            const reach = r * PARAMS.earLengthRatio;
            const tip: ShapePt = {
                x: hx + side * Math.sin(30 * DEG) * reach,
                y: hy - Math.cos(30 * DEG) * reach,
            };
            const innerBase: ShapePt = {
                x: hx + side * Math.sin(20 * DEG) * r,
                y: hy - Math.cos(20 * DEG) * r,
            };
            const outerBase: ShapePt = {
                x: hx + side * Math.sin(80 * DEG) * r,
                y: hy - Math.cos(80 * DEG) * r,
            };
            const points: [ShapePt, ShapePt, ShapePt] = [tip, innerBase, outerBase];
            const cx = (tip.x + innerBase.x + outerBase.x) / 3;
            const cy = (tip.y + innerBase.y + outerBase.y) / 3;
            const innerPoints = points.map((p) => ({
                x: cx + (p.x - cx) * PARAMS.earInnerScale,
                y: cy + (p.y - cy) * PARAMS.earInnerScale,
            })) as [ShapePt, ShapePt, ShapePt];
            return { points, inner: innerPoints };
        };
        ears = [makeEar(-1), makeEar(1)];
    }
    return { head: { x: hx, y: hy, r }, hull, inner, highlight, eyes, nose, ears };
}

const MOLE_SHAPE = buildAnimal(false);
const CAT_SHAPE = buildAnimal(true);
const ANIMAL_SHAPES: Record<AnimalKind, AnimalShape> = {
    mole: MOLE_SHAPE,
    cat: CAT_SHAPE,
    golden: MOLE_SHAPE,
};

const HOLE_LOOK: HoleLook = {
    mound: { cx: 0, cy: PARAMS.holeOffsetY, rx: PARAMS.moundWidth / 2, ry: PARAMS.moundHeight / 2 },
    hole: { cx: 0, cy: PARAMS.holeOffsetY, rx: PARAMS.holeWidth / 2, ry: PARAMS.holeHeight / 2 },
};

const SHADOW: EllipseShape = {
    cx: PARAMS.popShadowOffsetX,
    cy: PARAMS.popShadowOffsetY,
    rx: PARAMS.popShadowWidth / 2,
    ry: PARAMS.popShadowHeight / 2,
};

const CLOCK: ClockShape = {
    cx: 0,
    cy: -PARAMS.headOffsetY,
    r: PARAMS.clockRadius,
    rimPx: PARAMS.clockRimPx,
};

const BOMB: BombShape = (() => {
    const cy = -PARAMS.headOffsetY;
    const r = PARAMS.bombRadius;
    const sparkEnd = { x: r * 0.8, y: cy - r * 1.25 };
    return {
        cx: 0,
        cy,
        r,
        highlight: { x: -r * 0.3, y: cy - r * 0.35, r: r * 0.28 },
        fuse: [{ x: r * 0.45, y: cy - r * 0.8 }, sparkEnd],
        spark: { x: sparkEnd.x, y: sparkEnd.y, r: 6 },
    };
})();

/** The shape of an animal Pop (`mole` and `golden` share the mole's shape; the cat has ears). */
export const animalShape = (kind: AnimalKind): AnimalShape => ANIMAL_SHAPES[kind];

/** The mound and hole ellipses, sharing the center `holeOffsetY` below the hole center. */
export const holeLook = (): HoleLook => HOLE_LOOK;

/** The Pop's shadow on the hole: an ellipse shifted to the lower right. */
export const shadowShape = (): EllipseShape => SHADOW;

export const clockShape = (): ClockShape => CLOCK;

export const bombShape = (): BombShape => BOMB;

/** The farthest distance from the hole center of what the Pop shows (outline included but not the shadow). */
export function popExtent(kind: PopLookKind): number {
    if (kind === 'clock') return Math.abs(CLOCK.cy) + CLOCK.r;
    if (kind === 'bomb') {
        const halfOutline = PARAMS.popOutlinePx / 2;
        const body = Math.hypot(BOMB.cx, BOMB.cy) + BOMB.r + halfOutline;
        const highlight = Math.hypot(BOMB.highlight.x, BOMB.highlight.y) + BOMB.highlight.r;
        const spark = Math.hypot(BOMB.spark.x, BOMB.spark.y) + BOMB.spark.r;
        return Math.max(body, highlight, spark);
    }
    const shape = ANIMAL_SHAPES[kind];
    const halfOutline = PARAMS.popOutlinePx / 2;
    let extent = Math.hypot(shape.head.x, shape.head.y) + shape.head.r + halfOutline;
    for (const p of shape.hull) extent = Math.max(extent, Math.hypot(p.x, p.y) + halfOutline);
    if (shape.ears) {
        for (const ear of shape.ears) {
            for (const p of ear.points) extent = Math.max(extent, Math.hypot(p.x, p.y) + halfOutline);
        }
    }
    return extent;
}
