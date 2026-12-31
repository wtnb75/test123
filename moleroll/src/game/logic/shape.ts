// The solid as a list of faces with holes (docs/spec.md "Game の盤面", docs/spec/tetrahedron.md). Rendering,
// spawning, hit tests and arrows read only this, so another shape can be added without touching them.
import { HOLES_PER_SIDE, HOLE_SPACING } from '../params';
import { add, type Plane, type Vec3 } from './math';

export interface Hole extends Plane {
    readonly id: number;
    readonly faceIndex: number;
    /** The two tangents of the face, and the hole's centre (solid-local coordinates). */
    readonly u: Vec3;
    readonly v: Vec3;
    readonly center: Vec3;
}

export interface Face extends Plane {
    readonly u: Vec3;
    readonly v: Vec3;
    /** The face outline, in drawing order. */
    readonly corners: readonly Vec3[];
}

export interface Shape {
    readonly faces: readonly Face[];
    readonly holes: readonly Hole[];
}

function axis(i: number, sign = 1): Vec3 {
    const a = [0, 0, 0];
    a[i] = sign;
    return a as unknown as Vec3;
}

const CORNER_SIGNS: readonly (readonly [number, number])[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
];

/** The cube: faces +X, -X, +Y, -Y, +Z, -Z, each with HOLES_PER_SIDE² holes in row-major order. */
export function buildCube(): Shape {
    const faces: Face[] = [];
    const holes: Hole[] = [];
    for (let k = 0; k < 3; k++) {
        for (const sign of [1, -1]) {
            const normal = axis(k, sign);
            const u = axis((k + 1) % 3);
            const v = axis((k + 2) % 3);
            const faceIndex = faces.length;
            const corners = CORNER_SIGNS.map(([a, b]) => add(add(normal, u, a), v, b));
            faces.push({ normal, d: 1, u, v, corners });
            for (let row = 0; row < HOLES_PER_SIDE; row++) {
                for (let col = 0; col < HOLES_PER_SIDE; col++) {
                    const a = (col - (HOLES_PER_SIDE - 1) / 2) * HOLE_SPACING;
                    const b = (row - (HOLES_PER_SIDE - 1) / 2) * HOLE_SPACING;
                    const center = add(add(normal, u, a), v, b);
                    holes.push({ id: holes.length, faceIndex, normal, d: 1, u, v, center });
                }
            }
        }
    }
    return { faces, holes };
}

// Regular tetrahedron (docs/spec/tetrahedron.md "形状（正 4 面体）").
export const TETRA_VERTICES: readonly Vec3[] = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
];
const TETRA_FACE_D = 1 / Math.sqrt(3);
/** Face-local (u, v) hole offsets shared by the triangular faces: top, bottom-left, bottom-right, all HOLE_SPACING apart. */
const TRIANGLE_HOLE_OFFSETS: readonly (readonly [number, number])[] = (() => {
    const h = (HOLE_SPACING * Math.sqrt(3)) / 2;
    return [
        [0, (-2 * h) / 3],
        [-HOLE_SPACING / 2, h / 3],
        [HOLE_SPACING / 2, h / 3],
    ];
})();

function sub(a: Vec3, b: Vec3): Vec3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(a: Vec3, k: number): Vec3 {
    return [a[0] * k, a[1] * k, a[2] * k];
}

function cross(a: Vec3, b: Vec3): Vec3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(a: Vec3): Vec3 {
    return scale(a, 1 / Math.hypot(a[0], a[1], a[2]));
}

/**
 * The regular tetrahedron: 4 triangular faces (face i opposite TETRA_VERTICES[i]) with 3 holes each,
 * 12 in all, numbered in face order (top, bottom-left, bottom-right).
 */
export function buildTetrahedron(): Shape {
    const faces: Face[] = [];
    const holes: Hole[] = [];
    for (let i = 0; i < TETRA_VERTICES.length; i++) {
        const normal = scale(TETRA_VERTICES[i], -1 / Math.sqrt(3));
        const d = TETRA_FACE_D;
        const corners = TETRA_VERTICES.filter((_, j) => j !== i);
        const u = unit(sub(corners[1], corners[0]));
        const v = cross(normal, u);
        const faceIndex = faces.length;
        faces.push({ normal, d, u, v, corners });
        const center = scale(normal, d);
        for (const [a, b] of TRIANGLE_HOLE_OFFSETS) {
            holes.push({
                id: holes.length,
                faceIndex,
                normal,
                d,
                u,
                v,
                center: add(add(center, u, a), v, b),
            });
        }
    }
    return { faces, holes };
}

// Regular octahedron (docs/spec/octahedron.md "形状（正八面体）").
const OCTA_AXIS_RADIUS = Math.sqrt(3);

function octaCorner(axisIndex: number, sign: number): Vec3 {
    return axis(axisIndex, sign * OCTA_AXIS_RADIUS);
}

/**
 * The regular octahedron: 8 triangular faces (one per octant, normals (±1, ±1, ±1)/√3, plane distance 1)
 * with 3 holes each, 24 in all, numbered in face order (top, bottom-left, bottom-right).
 * Faces are ordered by the sign triple from (-,-,-) to (+,+,+) with x varying fastest, then y, then z.
 */
export function buildOctahedron(): Shape {
    const faces: Face[] = [];
    const holes: Hole[] = [];
    const d = 1;
    for (const sz of [-1, 1]) {
        for (const sy of [-1, 1]) {
            for (const sx of [-1, 1]) {
                const normal: Vec3 = [sx / Math.sqrt(3), sy / Math.sqrt(3), sz / Math.sqrt(3)];
                const a = octaCorner(0, sx);
                const b = octaCorner(1, sy);
                const c = octaCorner(2, sz);
                const corners = [a, b, c];
                // Keep the outline facing outward (the cross product points along the normal).
                const e1 = sub(corners[1], corners[0]);
                const e2 = sub(corners[2], corners[0]);
                const outward = cross(e1, e2);
                if (outward[0] * normal[0] + outward[1] * normal[1] + outward[2] * normal[2] < 0) {
                    corners[1] = c;
                    corners[2] = b;
                }
                const u = unit(sub(corners[1], corners[0]));
                const v = cross(normal, u);
                const faceIndex = faces.length;
                faces.push({ normal, d, u, v, corners });
                const center = scale(normal, d);
                for (const [oa, ob] of TRIANGLE_HOLE_OFFSETS) {
                    holes.push({
                        id: holes.length,
                        faceIndex,
                        normal,
                        d,
                        u,
                        v,
                        center: add(add(center, u, oa), v, ob),
                    });
                }
            }
        }
    }
    return { faces, holes };
}
