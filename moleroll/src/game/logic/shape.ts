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
/** Face-local (u, v) hole offsets: top, bottom-left, bottom-right, all HOLE_SPACING apart. */
const TETRA_HOLE_OFFSETS: readonly (readonly [number, number])[] = (() => {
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
        for (const [a, b] of TETRA_HOLE_OFFSETS) {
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
