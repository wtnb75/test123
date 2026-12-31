import { describe, expect, it } from 'vitest';
import { HOLE_RADIUS, HOLE_SPACING, MOUND_RADIUS } from '../params';
import { OCTA, SHAPE, TETRA } from './testing';

const center = (id: number) => SHAPE.holes[id].center;
const tetraCenter = (id: number) => TETRA.holes[id].center;
const octaCenter = (id: number) => OCTA.holes[id].center;

describe('cube shape', () => {
    it('has 6 faces and 54 holes numbered in face order, row-major', () => {
        expect(SHAPE.faces).toHaveLength(6);
        expect(SHAPE.holes).toHaveLength(54);
        SHAPE.holes.forEach((h, i) => {
            expect(h.id).toBe(i);
            expect(h.faceIndex).toBe(Math.floor(i / 9));
        });
    });

    it('places the hand-worked holes', () => {
        const expectCenter = (id: number, x: number, y: number, z: number) => {
            const c = center(id);
            expect(c[0]).toBeCloseTo(x, 9);
            expect(c[1]).toBeCloseTo(y, 9);
            expect(c[2]).toBeCloseTo(z, 9);
        };
        expectCenter(0, 1, -0.62, -0.62); // +X, row 0, col 0
        expectCenter(4, 1, 0, 0);
        expectCenter(8, 1, 0.62, 0.62);
        expectCenter(9, -1, -0.62, -0.62); // -X first
        expectCenter(18, -0.62, 1, -0.62); // +Y first (u = z, v = x)
        expectCenter(40, 0, 0, 1); // +Z middle
        expectCenter(53, 0.62, 0.62, -1); // -Z, row 2, col 2
    });

    it('puts every hole on its face plane (normal · centre = 1)', () => {
        for (const h of SHAPE.holes) {
            const dot = h.normal[0] * h.center[0] + h.normal[1] * h.center[1] + h.normal[2] * h.center[2];
            if (Math.abs(dot - 1) > 1e-9) expect.fail(`hole ${h.id}: ${dot}`);
        }
    });

    it('gives each face four corners on its plane and the faces its outward normals in order', () => {
        const normals = SHAPE.faces.map((f) => f.normal);
        expect(normals).toEqual([
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1, 0],
            [0, -1, 0],
            [0, 0, 1],
            [0, 0, -1],
        ]);
        for (const f of SHAPE.faces) {
            expect(f.corners).toHaveLength(4);
            for (const c of f.corners) expect(f.normal[0] * c[0] + f.normal[1] * c[1] + f.normal[2] * c[2]).toBeCloseTo(1, 9);
        }
    });
});

describe('tetrahedron shape', () => {
    const VERTICES: readonly (readonly [number, number, number])[] = [
        [1, 1, 1],
        [1, -1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
    ];
    const D = Math.sqrt(1 / 3);
    const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

    it('has 4 triangular faces and 12 holes numbered in face order, 3 per face', () => {
        expect(TETRA.faces).toHaveLength(4);
        expect(TETRA.holes).toHaveLength(12);
        TETRA.holes.forEach((h, i) => {
            expect(h.id).toBe(i);
            expect(h.faceIndex).toBe(Math.floor(i / 3));
        });
        for (const f of TETRA.faces) expect(f.corners).toHaveLength(3);
    });

    it('puts face i opposite vertex V_i: normal -V_i/√3, plane distance 1/√3, corners the other 3 vertices', () => {
        TETRA.faces.forEach((f, i) => {
            expect(f.d).toBeCloseTo(D, 9);
            for (let k = 0; k < 3; k++) expect(f.normal[k]).toBeCloseTo(-VERTICES[i][k] / Math.sqrt(3), 9);
            expect(f.corners).toHaveLength(3);
            const cornerIds = f.corners.map((c) => VERTICES.findIndex((v) => dist(v, c) < 1e-9));
            expect(cornerIds).toEqual([0, 1, 2, 3].filter((k) => k !== i));
        });
    });

    it('gives each face an orthonormal u, v with n × u = v', () => {
        for (const f of TETRA.faces) {
            expect(dot(f.u, f.u)).toBeCloseTo(1, 9);
            expect(dot(f.v, f.v)).toBeCloseTo(1, 9);
            expect(dot(f.normal, f.u)).toBeCloseTo(0, 9);
            expect(dot(f.normal, f.v)).toBeCloseTo(0, 9);
            expect(dot(f.u, f.v)).toBeCloseTo(0, 9);
            const [nx, ny, nz] = f.normal;
            const [ux, uy, uz] = f.u;
            expect(f.v[0]).toBeCloseTo(ny * uz - nz * uy, 9);
            expect(f.v[1]).toBeCloseTo(nz * ux - nx * uz, 9);
            expect(f.v[2]).toBeCloseTo(nx * uy - ny * ux, 9);
        }
    });

    it('places the hand-worked holes', () => {
        const expectAt = (id: number, x: number, y: number, z: number) => {
            const c = tetraCenter(id);
            expect(c[0]).toBeCloseTo(x, 6);
            expect(c[1]).toBeCloseTo(y, 6);
            expect(c[2]).toBeCloseTo(z, 6);
        };
        expectAt(0, -0.479469, -0.479469, -0.041063); // face 0 top
        expectAt(1, -0.041063, -0.479469, -0.479469); // face 0 bottom-left
        expectAt(2, -0.479469, -0.041063, -0.479469); // face 0 bottom-right
        expectAt(3, -0.187198, 0.625604, 0.187198); // face 1 top
        expectAt(11, 0.187198, 0.187198, -0.625604); // face 3 bottom-right
    });

    it('puts every hole on its face plane (normal · centre = d) and inside the face', () => {
        const inradius = Math.sqrt(6) / 3;
        for (const h of TETRA.holes) {
            const face = TETRA.faces[h.faceIndex];
            expect(h.d).toBeCloseTo(D, 9);
            expect(h.normal).toEqual(face.normal);
            expect(dot(h.normal, h.center)).toBeCloseTo(D, 9);
            expect(dist(h.center, h.normal.map((x) => x * D))).toBeLessThanOrEqual(inradius - HOLE_RADIUS);
        }
    });

    it('spaces the 3 holes of a face exactly holeSpacing apart, one combo triple per face', () => {
        for (let face = 0; face < 4; face++) {
            const ids = [0, 1, 2].map((k) => face * 3 + k);
            for (let a = 0; a < 3; a++) {
                for (let b = a + 1; b < 3; b++) {
                    expect(dist(tetraCenter(ids[a]), tetraCenter(ids[b]))).toBeCloseTo(HOLE_SPACING, 9);
                }
            }
        }
    });
});

describe('octahedron shape', () => {
    const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const SIGNS: readonly (readonly [number, number, number])[] = [
        [-1, -1, -1],
        [1, -1, -1],
        [-1, 1, -1],
        [1, 1, -1],
        [-1, -1, 1],
        [1, -1, 1],
        [-1, 1, 1],
        [1, 1, 1],
    ];

    it('has 8 triangular faces and 24 holes numbered in face order, 3 per face', () => {
        expect(OCTA.faces).toHaveLength(8);
        expect(OCTA.holes).toHaveLength(24);
        OCTA.holes.forEach((h, i) => {
            expect(h.id).toBe(i);
            expect(h.faceIndex).toBe(Math.floor(i / 3));
        });
        for (const f of OCTA.faces) expect(f.corners).toHaveLength(3);
    });

    it('has face normals (±1, ±1, ±1)/√3 at plane distance 1, ordered by sign triple', () => {
        OCTA.faces.forEach((f, i) => {
            expect(f.d).toBeCloseTo(1, 9);
            for (let k = 0; k < 3; k++) expect(f.normal[k]).toBeCloseTo(SIGNS[i][k] / Math.sqrt(3), 9);
            expect(f.corners).toHaveLength(3);
            for (const c of f.corners) expect(dot(f.normal, c)).toBeCloseTo(1, 9);
            // Corners are the three axis vertices of this octant, at distance √3 on the axes.
            const axes = f.corners.map((c) => c.findIndex((v) => Math.abs(v) > 1e-9)).sort();
            expect(axes).toEqual([0, 1, 2]);
            for (const c of f.corners) expect(Math.hypot(...c)).toBeCloseTo(Math.sqrt(3), 9);
        });
    });

    it('gives each face an orthonormal u, v with n × u = v and corners facing outward', () => {
        for (const f of OCTA.faces) {
            expect(dot(f.u, f.u)).toBeCloseTo(1, 9);
            expect(dot(f.v, f.v)).toBeCloseTo(1, 9);
            expect(dot(f.normal, f.u)).toBeCloseTo(0, 9);
            expect(dot(f.normal, f.v)).toBeCloseTo(0, 9);
            expect(dot(f.u, f.v)).toBeCloseTo(0, 9);
            const [nx, ny, nz] = f.normal;
            const [ux, uy, uz] = f.u;
            expect(f.v[0]).toBeCloseTo(ny * uz - nz * uy, 9);
            expect(f.v[1]).toBeCloseTo(nz * ux - nx * uz, 9);
            expect(f.v[2]).toBeCloseTo(nx * uy - ny * ux, 9);
            const e1 = f.corners[1].map((v, k) => v - f.corners[0][k]);
            const e2 = f.corners[2].map((v, k) => v - f.corners[0][k]);
            const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
            expect(dot(cross as [number, number, number], f.normal)).toBeGreaterThan(0);
        }
    });

    it('places the hand-worked holes', () => {
        const expectAt = (id: number, x: number, y: number, z: number) => {
            const c = octaCenter(id);
            expect(c[0]).toBeCloseTo(x, 6);
            expect(c[1]).toBeCloseTo(y, 6);
            expect(c[2]).toBeCloseTo(z, 6);
        };
        expectAt(0, -0.723486, -0.285079, -0.723486); // face 0 top
        expectAt(1, -0.723486, -0.723486, -0.285079); // face 0 bottom-left
        expectAt(2, -0.285079, -0.723486, -0.723486); // face 0 bottom-right
        expectAt(3, 0.723486, -0.723486, -0.285079); // face 1 top
        expectAt(21, 0.723486, 0.723486, 0.285079); // face 7 bottom-left
        expectAt(23, 0.285079, 0.723486, 0.723486); // face 7 bottom-right
    });

    it('puts every hole on its face plane (normal · centre = 1), inside the face with room for a mound', () => {
        const inradius = 1 / Math.sqrt(2);
        for (const h of OCTA.holes) {
            const face = OCTA.faces[h.faceIndex];
            expect(h.d).toBeCloseTo(1, 9);
            expect(h.normal).toEqual(face.normal);
            expect(dot(h.normal, h.center)).toBeCloseTo(1, 9);
            expect(dist(h.center, h.normal.map((x) => x))).toBeLessThanOrEqual(inradius - MOUND_RADIUS);
        }
    });

    it('spaces the 3 holes of a face exactly holeSpacing apart, one combo triple per face', () => {
        for (let face = 0; face < 8; face++) {
            const ids = [0, 1, 2].map((k) => face * 3 + k);
            for (let a = 0; a < 3; a++) {
                for (let b = a + 1; b < 3; b++) {
                    expect(dist(octaCenter(ids[a]), octaCenter(ids[b]))).toBeCloseTo(HOLE_SPACING, 9);
                }
            }
        }
    });
});
