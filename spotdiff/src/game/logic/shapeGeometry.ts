import { PARAMS } from '../params';
import type { Point } from './layout';

export type PolygonKind = 'star' | 'cross' | 'hexagon';
/** The shape kinds that have an outline to turn: every kind except a circle and a ring (both look the same at any angle). */
export type RotatableKind = 'rect' | 'triangle' | PolygonKind;

const RAD = Math.PI / 180;
const FIT_EPS = 1e-12;

/** A 5-pointed star pointing up: 10 vertices alternating outer (`size`) and inner (`size * starInnerRatio`) radius. */
const starPoints = (size: number): Point[] =>
    Array.from({ length: 10 }, (_, k) => {
        const angle = (-90 + 36 * k) * RAD;
        const r = k % 2 === 0 ? size : size * PARAMS.starInnerRatio;
        return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
    });

/** A plus sign: the union of a horizontal and a vertical bar, as one 12-vertex outline. */
const crossPoints = (size: number): Point[] => {
    const a = size;
    const w = size * PARAMS.crossArmRatio;
    return [
        [-w, -a], [w, -a], [w, -w], [a, -w], [a, w], [w, w],
        [w, a], [-w, a], [-w, w], [-a, w], [-a, -w], [-w, -w],
    ].map(([x, y]) => ({ x, y }));
};

/** A regular hexagon with vertices left and right and horizontal top and bottom edges. */
const hexagonPoints = (size: number): Point[] =>
    Array.from({ length: 6 }, (_, k) => ({ x: Math.cos(60 * k * RAD) * size, y: Math.sin(60 * k * RAD) * size }));

/** Inner radius of a ring shape of outer radius `size`; the band is `size - ringInnerRadius(size)` thick. */
export const ringInnerRadius = (size: number): number => size * (1 - PARAMS.ringThicknessRatio);

/** Outline of a polygon shape around (0, 0); every vertex lies inside the square of side `2 * size`. */
export const polygonPoints = (kind: PolygonKind, size: number): Point[] => {
    if (kind === 'star') return starPoints(size);
    if (kind === 'cross') return crossPoints(size);
    return hexagonPoints(size);
};

/** The upright outline of every shape kind that can be turned, around (0, 0), inside the square of side `2 * size`. */
export const outlinePoints = (kind: RotatableKind, size: number): Point[] => {
    if (kind === 'rect') {
        return [
            { x: -size, y: -size },
            { x: size, y: -size },
            { x: size, y: size },
            { x: -size, y: size },
        ];
    }
    if (kind === 'triangle') {
        return [
            { x: 0, y: -size },
            { x: -size, y: size },
            { x: size, y: size },
        ];
    }
    return polygonPoints(kind, size);
};

/** The largest |x| or |y| among the unit outline turned by `angleDeg` (positive = clockwise in canvas coordinates). */
const turnedExtent = (kind: RotatableKind, angleDeg: number): number => {
    const a = angleDeg * RAD;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    let max = 0;
    for (const p of outlinePoints(kind, 1)) {
        max = Math.max(max, Math.abs(p.x * cos - p.y * sin), Math.abs(p.x * sin + p.y * cos));
    }
    return max;
};

/**
 * How much a turned shape must shrink so that every vertex stays inside its upright `2 * size` bounding square:
 * `1` when it already fits (star, hexagon, some cross angles), else `1 / max coordinate` of the unit outline.
 */
export const fitRotationScale = (kind: RotatableKind, angleDeg: number): number => {
    const extent = turnedExtent(kind, angleDeg);
    return extent <= 1 + FIT_EPS ? 1 : 1 / extent;
};

/** The turned outline of a shape at its upright bounding size `size`: fitted inside the same `2 * size` square. */
export const rotatedOutline = (kind: RotatableKind, size: number, angleDeg: number): Point[] => {
    const a = angleDeg * RAD;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const scale = size * fitRotationScale(kind, angleDeg);
    return outlinePoints(kind, 1).map((p) => ({
        x: (p.x * cos - p.y * sin) * scale,
        y: (p.x * sin + p.y * cos) * scale,
    }));
};
