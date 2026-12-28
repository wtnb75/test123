import { PARAMS } from '../params';
import type { ShapeKind } from './generate';
import type { Point } from './layout';
import { fitRotationScale, outlinePoints, ringInnerRadius } from './shapeGeometry';
import type { RotatableKind } from './shapeGeometry';

/** Stripe direction: 'h' horizontal bands (stacked vertically), 'v' vertical bands (side by side). */
export type StripeDir = 'h' | 'v';

/** The fields of a striped shape that the stripe geometry needs. */
export interface StripedShape {
    kind: ShapeKind;
    size: number;
    angle?: number;
    stripe: StripeDir;
}

const PIECE_SEGMENTS = 48;
const RAD = Math.PI / 180;
const AREA_EPS = 1e-6;

/** Lightness of the stripe bands: darker than the shape's own lightness by `stripeLightDelta`, never below 0. */
export const stripeLight = (light: number): number => Math.max(0, light - PARAMS.stripeLightDelta);

const circlePolygon = (r: number): Point[] =>
    Array.from({ length: PIECE_SEGMENTS }, (_, i) => {
        const a = (i / PIECE_SEGMENTS) * Math.PI * 2;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    });

/** Triangles from the centre to every boundary edge: exact for a star-shaped outline like the star and the cross. */
const fan = (outline: readonly Point[]): Point[][] => {
    const center = { x: 0, y: 0 };
    return outline.map((p, i) => [center, p, outline[(i + 1) % outline.length]]);
};

/** Convex pieces (unrotated) whose union is the shape at drawn radius `r`. */
const piecesOf = (kind: ShapeKind, r: number): Point[][] => {
    if (kind === 'circle') return [circlePolygon(r)];
    if (kind === 'ring') {
        const inner = ringInnerRadius(r);
        return Array.from({ length: PIECE_SEGMENTS }, (_, i) => {
            const a = (i / PIECE_SEGMENTS) * Math.PI * 2;
            const b = ((i + 1) / PIECE_SEGMENTS) * Math.PI * 2;
            return [
                { x: Math.cos(a) * inner, y: Math.sin(a) * inner },
                { x: Math.cos(a) * r, y: Math.sin(a) * r },
                { x: Math.cos(b) * r, y: Math.sin(b) * r },
                { x: Math.cos(b) * inner, y: Math.sin(b) * inner },
            ];
        });
    }
    const outline = outlinePoints(kind as RotatableKind, r);
    if (kind === 'star' || kind === 'cross') return fan(outline);
    return [outline];
};

const clipEdge = (poly: readonly Point[], inside: (p: Point) => boolean, cross: (a: Point, b: Point) => Point): Point[] => {
    const res: Point[] = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const inA = inside(a);
        const inB = inside(b);
        if (inA) res.push(a);
        if (inA !== inB) res.push(cross(a, b));
    }
    return res;
};

const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Sutherland-Hodgman clip of a convex polygon against an axis-aligned rectangle. */
const clipRect = (poly: readonly Point[], x0: number, y0: number, x1: number, y1: number): Point[] => {
    let out: Point[] = [...poly];
    if (out.length === 0) return out;
    out = clipEdge(out, (p) => p.x >= x0, (a, b) => mix(a, b, (x0 - a.x) / (b.x - a.x)));
    out = clipEdge(out, (p) => p.x <= x1, (a, b) => mix(a, b, (x1 - a.x) / (b.x - a.x)));
    out = clipEdge(out, (p) => p.y >= y0, (a, b) => mix(a, b, (y0 - a.y) / (b.y - a.y)));
    out = clipEdge(out, (p) => p.y <= y1, (a, b) => mix(a, b, (y1 - a.y) / (b.y - a.y)));
    return out;
};

const area = (poly: readonly Point[]): number => {
    let sum = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) / 2;
};

/**
 * The stripe-coloured bands of a striped shape, as polygons in the shape's local coordinates (centred on the origin,
 * at its drawn size and already turned by `angle`). A band is centred on `k * period` and is half a period wide, so
 * the centre of the shape is always inside a stripe band (visible even on the smallest shapes). Every polygon stays
 * inside the `2 * size` bounding square.
 */
export const stripeBands = (s: StripedShape): Point[][] => {
    const kind = s.kind;
    const angle = s.angle ?? 0;
    const radius = angle && kind !== 'circle' && kind !== 'ring' ? s.size * fitRotationScale(kind as RotatableKind, angle) : s.size;
    const extent = s.size;
    const pieces = piecesOf(kind, radius);
    const period = extent * PARAMS.stripePeriodRatio;
    const maxK = Math.ceil(extent / period) + 1;
    const cos = Math.cos(angle * RAD);
    const sin = Math.sin(angle * RAD);
    const turn = (p: Point): Point => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
    const bands: Point[][] = [];
    for (let k = -maxK; k <= maxK; k++) {
        const a = Math.max((k - 0.25) * period, -extent);
        const b = Math.min((k + 0.25) * period, extent);
        if (b - a <= 0) continue;
        const [x0, y0, x1, y1] = s.stripe === 'h' ? [-extent, a, extent, b] : [a, -extent, b, extent];
        for (const piece of pieces) {
            const clipped = clipRect(piece, x0, y0, x1, y1);
            if (clipped.length < 3 || area(clipped) <= AREA_EPS) continue;
            bands.push(clipped.map(turn));
        }
    }
    return bands;
};
