import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { SHAPE_KIND_ORDER, kindsAt } from './generate';
import type { Point } from './layout';
import { fitRotationScale, outlinePoints, polygonPoints, rotatedOutline } from './shapeGeometry';
import type { PolygonKind, RotatableKind } from './shapeGeometry';

const KINDS: PolygonKind[] = ['star', 'cross', 'hexagon'];

/** Independent oracle: the shoelace area of a polygon. */
const area = (pts: Point[]): number => {
    let sum = 0;
    pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        sum += p.x * q.y - q.x * p.y;
    });
    return Math.abs(sum) / 2;
};

describe('polygonPoints: star (size 40, inner ratio 0.4)', () => {
    const pts = polygonPoints('star', 40);

    it('has 10 vertices, starting at the top and alternating outer and inner radius', () => {
        expect(pts).toHaveLength(10);
        pts.forEach((p, k) => {
            expect(Math.hypot(p.x, p.y), `vertex ${k}`).toBeCloseTo(k % 2 === 0 ? 40 : 16, 9);
        });
        expect(pts[0].x).toBeCloseTo(0, 9);
        expect(pts[0].y).toBeCloseTo(-40, 9);
    });

    it('puts the first vertices where the spec says: (0,-40), (9.40,-12.94), (38.04,-12.36)', () => {
        expect(pts[1].x).toBeCloseTo(9.4, 2);
        expect(pts[1].y).toBeCloseTo(-12.94, 2);
        expect(pts[2].x).toBeCloseTo(38.04, 2);
        expect(pts[2].y).toBeCloseTo(-12.36, 2);
    });

    it('has the area n * R * r * sin(pi / n) of a regular star (5 * 40 * 16 * sin 36 deg)', () => {
        expect(area(pts)).toBeCloseTo(5 * 40 * 16 * Math.sin(Math.PI / 5), 6);
    });
});

describe('polygonPoints: cross (size 40, arm half-width ratio 0.35)', () => {
    const pts = polygonPoints('cross', 40);

    it('has the 12 corners of the union of a horizontal and a vertical bar (arms +-14, reach +-40)', () => {
        expect(pts).toEqual([
            { x: -14, y: -40 }, { x: 14, y: -40 }, { x: 14, y: -14 }, { x: 40, y: -14 }, { x: 40, y: 14 }, { x: 14, y: 14 },
            { x: 14, y: 40 }, { x: -14, y: 40 }, { x: -14, y: 14 }, { x: -40, y: 14 }, { x: -40, y: -14 }, { x: -14, y: -14 },
        ].map((p) => ({ x: expect.closeTo(p.x, 9), y: expect.closeTo(p.y, 9) })));
    });

    it('covers two bars minus their overlap: 2 * (80 * 28) - 28 * 28 = 3696', () => {
        expect(area(pts)).toBeCloseTo(3696, 6);
    });
});

describe('polygonPoints: hexagon (size 40)', () => {
    const pts = polygonPoints('hexagon', 40);

    it('has vertices left and right and flat horizontal top and bottom edges', () => {
        expect(pts).toHaveLength(6);
        expect(pts[0].x).toBeCloseTo(40, 9);
        expect(pts[0].y).toBeCloseTo(0, 9);
        expect(pts[3].x).toBeCloseTo(-40, 9);
        expect(pts[1].x).toBeCloseTo(20, 9);
        expect(pts[2].x).toBeCloseTo(-20, 9);
        expect(pts[1].y).toBeCloseTo(34.64, 2);
        expect(pts[2].y).toBeCloseTo(34.64, 2);
        expect(pts[4].y).toBeCloseTo(-34.64, 2);
        expect(pts[5].y).toBeCloseTo(-34.64, 2);
    });

    it('has the area of a regular hexagon, 3 * sqrt(3) / 2 * r^2', () => {
        expect(area(pts)).toBeCloseTo(((3 * Math.sqrt(3)) / 2) * 40 * 40, 6);
    });
});

describe('polygonPoints: bounding square', () => {
    it('keeps every vertex of every polygon kind inside the square of side 2 * size, for the sizes of every stage', () => {
        const sizes = [PARAMS.shapeSizeMin, 25, 32, 36, 40, 44, 48];
        for (const kind of KINDS) {
            for (const size of sizes) {
                for (const p of polygonPoints(kind, size)) {
                    if (Math.abs(p.x) > size + 1e-9 || Math.abs(p.y) > size + 1e-9) expect.fail(`${kind} size ${size} (${p.x}, ${p.y})`);
                }
            }
        }
    });

    it('scales every polygon in proportion to size', () => {
        for (const kind of KINDS) {
            const a = polygonPoints(kind, 20);
            const b = polygonPoints(kind, 40);
            b.forEach((p, i) => {
                expect(p.x).toBeCloseTo(a[i].x * 2, 9);
                expect(p.y).toBeCloseTo(a[i].y * 2, 9);
            });
        }
    });
});

describe('kindsAt', () => {
    it('lists the order of kinds as the spec gives it', () => {
        expect([...SHAPE_KIND_ORDER]).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring']);
    });

    it('gives the first 3 / 4 / 5 / 6 / 6 kinds of the order at stages 1-5', () => {
        expect(kindsAt(0)).toEqual(['circle', 'rect', 'triangle']);
        expect(kindsAt(1)).toEqual(['circle', 'rect', 'triangle', 'star']);
        expect(kindsAt(2)).toEqual(['circle', 'rect', 'triangle', 'star', 'cross']);
        expect(kindsAt(3)).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon']);
        expect(kindsAt(4)).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon']);
    });

    it('adds ring from stage 3 only when the ring flag is set', () => {
        expect(kindsAt(0, true)).toEqual(['circle', 'rect', 'triangle']);
        expect(kindsAt(1, true)).toEqual(['circle', 'rect', 'triangle', 'star']);
        expect(kindsAt(2, true)).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'ring']);
        expect(kindsAt(3, true)).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring']);
        expect(kindsAt(4, true)).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring']);
    });
});

describe('rotated outlines', () => {
    const ROTATABLE: RotatableKind[] = ['rect', 'triangle', 'star', 'cross', 'hexagon'];
    const ANGLES = [-45, -30, 0, 30, 45];
    const SIZES = [PARAMS.shapeSizeMin, 25, 32, 36, 40, 44, 48];

    it('gives the upright points of every non-circle shape (rect corners and triangle vertices included)', () => {
        expect(outlinePoints('rect', 40)).toEqual([
            { x: -40, y: -40 },
            { x: 40, y: -40 },
            { x: 40, y: 40 },
            { x: -40, y: 40 },
        ]);
        expect(outlinePoints('triangle', 40)).toEqual([
            { x: 0, y: -40 },
            { x: -40, y: 40 },
            { x: 40, y: 40 },
        ]);
        for (const kind of ['star', 'cross', 'hexagon'] as const) expect(outlinePoints(kind, 40)).toEqual(polygonPoints(kind, 40));
    });

    it('turns a square 45 degrees into a diamond that touches the midpoints of its bounding square', () => {
        const pts = rotatedOutline('rect', 40, 45);
        [
            { x: 0, y: -40 },
            { x: 40, y: 0 },
            { x: 0, y: 40 },
            { x: -40, y: 0 },
        ].forEach((expected, i) => {
            expect(pts[i].x).toBeCloseTo(expected.x, 9);
            expect(pts[i].y).toBeCloseTo(expected.y, 9);
        });
    });

    it('turns clockwise in canvas coordinates (positive angle)', () => {
        // (1, 0) turned 90 degrees clockwise points down (+y): the first triangle vertex is (0, -size)
        const tri = outlinePoints('triangle', 100);
        const turned = rotatedOutline('triangle', 100, 90);
        const scale = fitRotationScale('triangle', 90);
        expect(scale).toBeCloseTo(1, 9); // 90-degree turn of this triangle stays inside its square? checked below
        expect(turned[0].x).toBeCloseTo(tri[0].x * 0 - tri[0].y * 1, 9);
        expect(turned[0].y).toBeCloseTo(tri[0].x * 1 + tri[0].y * 0, 9);
    });

    it('keeps every vertex inside the bounding square of side 2 * size for every kind, angle and size', () => {
        for (const kind of ROTATABLE) {
            for (const angle of ANGLES) {
                for (const size of SIZES) {
                    for (const p of rotatedOutline(kind, size, angle)) {
                        if (Math.abs(p.x) > size + 1e-9 || Math.abs(p.y) > size + 1e-9) {
                            expect.fail(`${kind} angle ${angle} size ${size}: (${p.x}, ${p.y})`);
                        }
                    }
                }
            }
        }
    });

    it('shrinks only as much as needed to fit: scale 1 when the turned shape already fits, else exactly 1 / max coordinate', () => {
        for (const kind of ROTATABLE) {
            for (const angle of ANGLES) {
                const turned = outlinePoints(kind, 1).map((p) => {
                    const a = (angle * Math.PI) / 180;
                    return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
                });
                const max = Math.max(...turned.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))));
                const scale = fitRotationScale(kind, angle);
                expect(scale, `${kind} ${angle}`).toBeLessThanOrEqual(1 + 1e-9);
                if (max > 1 + 1e-9) expect(scale, `${kind} ${angle}`).toBeCloseTo(1 / max, 9);
                else expect(scale, `${kind} ${angle}`).toBe(1);
                const points = rotatedOutline(kind, 40, angle);
                const furthest = Math.max(...points.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))));
                expect(furthest).toBeLessThanOrEqual(40 + 1e-9);
                if (max > 1 + 1e-9) expect(furthest).toBeCloseTo(40, 9);
            }
        }
    });

    it('does not change the upright outline at angle 0', () => {
        for (const kind of ROTATABLE) {
            const pts = outlinePoints(kind, 40);
            const got = rotatedOutline(kind, 40, 0);
            pts.forEach((p, i) => {
                expect(got[i].x).toBeCloseTo(p.x, 9);
                expect(got[i].y).toBeCloseTo(p.y, 9);
            });
        }
    });
});
