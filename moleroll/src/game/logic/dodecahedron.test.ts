// The regular dodecahedron stages (docs/spec/dodecahedron.md): shape, spawn, hit, arrows and shape-only logic.
import { describe, expect, it } from 'vitest';
import { HOLE_SPACING, MOUND_RADIUS, STAGES } from '../params';
import { arrowFor, arrowFromPoint, hasArrow } from './arrow';
import { findHit, popScreen } from './hit';
import { apply, IDENTITY, isFacing, isHiddenSide, spun, type Mat3 } from './math';
import type { Pop } from './pop';
import { createRun, step, type KeyDir } from './run';
import { DODECA_VERTICES } from './shape';
import { pickCombo, pickSpawn } from './spawn';
import { stageInitialRotation, stageShape } from './stage';
import { DODECA, seeded, sequence } from './testing';

const O = { x: 270, y: 480 };
const NO_KEYS: KeyDir = { x: 0, y: 0 };
const PHI = (1 + Math.sqrt(5)) / 2;
const D = (PHI * PHI) / Math.sqrt(1 + PHI * PHI);
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const popOn = (holeId: number, kind: 'mole' | 'cat' = 'mole', age = 1, decoy = false): Pop => ({
    hole: DODECA.holes[holeId],
    kind,
    decoy,
    age,
});

/** The expected face normals in the order of docs/spec/dodecahedron.md (the dual icosahedron's vertices). */
const EXPECTED_NORMALS: readonly (readonly [number, number, number])[] = (() => {
    const signs: readonly (readonly [number, number])[] = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
    ];
    const raw: (readonly [number, number, number])[] = [];
    for (const [s, t] of signs) raw.push([0, s * PHI, t]);
    for (const [s, t] of signs) raw.push([s, 0, t * PHI]);
    for (const [s, t] of signs) raw.push([s * PHI, t, 0]);
    const len = Math.sqrt(1 + PHI * PHI);
    return raw.map((n) => [n[0] / len, n[1] / len, n[2] / len] as const);
})();

/** Distance from `p` to the segment a-b (3D). */
function distToSegment(p: readonly number[], a: readonly number[], b: readonly number[]): number {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = Math.max(0, Math.min(1, dot(ap, ab) / dot(ab, ab)));
    return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}

describe('dodecahedron shape', () => {
    it('has 12 pentagonal faces and 60 holes numbered in face order, 5 per face', () => {
        expect(DODECA.faces).toHaveLength(12);
        expect(DODECA.holes).toHaveLength(60);
        DODECA.holes.forEach((h, i) => {
            expect(h.id).toBe(i);
            expect(h.faceIndex).toBe(Math.floor(i / 5));
        });
        for (const f of DODECA.faces) expect(f.corners).toHaveLength(5);
    });

    it('has 20 corners on a sphere of radius √3', () => {
        expect(DODECA_VERTICES).toHaveLength(20);
        for (const v of DODECA_VERTICES) expect(Math.hypot(...v)).toBeCloseTo(Math.sqrt(3), 9);
    });

    it('has face normals along the dual icosahedron vertices at plane distance φ²/√(φ²+1)', () => {
        DODECA.faces.forEach((f, i) => {
            expect(f.d).toBeCloseTo(D, 9);
            for (let k = 0; k < 3; k++) expect(f.normal[k]).toBeCloseTo(EXPECTED_NORMALS[i][k], 9);
            expect(f.corners).toHaveLength(5);
            for (const c of f.corners) expect(dot(f.normal, c)).toBeCloseTo(D, 9);
        });
    });

    it('gives each face an orthonormal u, v with n × u = v and corners facing outward', () => {
        for (const f of DODECA.faces) {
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
            expect(dot(cross, f.normal)).toBeGreaterThan(0);
        }
    });

    it('places the hand-worked holes', () => {
        const expectAt = (id: number, x: number, y: number, z: number) => {
            const c = DODECA.holes[id].center;
            expect(c[0]).toBeCloseTo(x, 6);
            expect(c[1]).toBeCloseTo(y, 6);
            expect(c[2]).toBeCloseTo(z, 6);
        };
        expectAt(0, 0, -0.893548, -1.172243);
        expectAt(1, 0.501591, -1.085139, -0.862243);
        expectAt(2, 0.31, -1.395139, -0.360652);
        expectAt(3, -0.31, -1.395139, -0.360652);
        expectAt(4, -0.501591, -1.085139, -0.862243);
        expectAt(55, 1.395139, 0.360652, 0.31);
        expectAt(58, 0.893548, 1.172243, 0);
        expectAt(59, 1.085139, 0.862243, 0.501591);
    });

    it('puts every hole on its face plane (normal · centre = d), inside the face with room for a mound', () => {
        for (const h of DODECA.holes) {
            const face = DODECA.faces[h.faceIndex];
            expect(h.d).toBeCloseTo(D, 9);
            expect(h.normal).toEqual(face.normal);
            expect(dot(h.normal, h.center)).toBeCloseTo(D, 9);
            for (let k = 0; k < 5; k++) {
                expect(distToSegment(h.center, face.corners[k], face.corners[(k + 1) % 5]) > MOUND_RADIUS).toBe(true);
            }
        }
    });

    it('spaces neighbouring holes exactly holeSpacing apart in a 5-hole ring per face', () => {
        for (let face = 0; face < 12; face++) {
            const ids = [0, 1, 2, 3, 4].map((k) => face * 5 + k);
            for (let k = 0; k < 5; k++) {
                const c = DODECA.holes[ids[k]].center;
                const neighbours = ids.filter((id) => id !== ids[k] && Math.abs(dist(c, DODECA.holes[id].center) - HOLE_SPACING) < 1e-6);
                expect(neighbours.sort((a, b) => a - b)).toEqual(
                    [ids[(k + 4) % 5], ids[(k + 1) % 5]].sort((a, b) => a - b),
                );
                expect(dist(c, DODECA.holes[ids[(k + 2) % 5]].center)).toBeGreaterThan(HOLE_SPACING + 0.3);
            }
        }
    });

    it('makes combo triples of 3 consecutive holes around a face (5 per face)', () => {
        const perFace = new Map<number, Set<string>>();
        for (const anchor of DODECA.holes) {
            for (const pick of [0, 0.34, 0.67, 0.99]) {
                const extra = pickCombo(DODECA.holes, anchor, new Set(), 1, sequence([0, pick]).rng);
                expect(extra).toHaveLength(2);
                const ids = [anchor.id, ...extra.map((h) => h.id)].sort((a, b) => a - b);
                const face = anchor.faceIndex;
                for (const h of extra) expect(h.faceIndex).toBe(face);
                const corners = ids.map((id) => id % 5).sort((a, b) => a - b);
                // An arc of 3 around the 5-cycle: consecutive modulo 5 (allowing the wrap 3,4,0 or 4,0,1).
                const arcs = ['0,1,2', '1,2,3', '2,3,4', '0,3,4', '0,1,4'];
                expect(arcs).toContain(corners.join());
                perFace.set(face, (perFace.get(face) ?? new Set<string>()).add(ids.join()));
            }
        }
        for (let face = 0; face < 12; face++) expect(perFace.get(face)?.size).toBe(5);
        const anchor = DODECA.holes[0];
        const blocked = sequence([]);
        expect(pickCombo(DODECA.holes, anchor, new Set([1, 4]), 1, blocked.rng)).toEqual([]);
        expect(blocked.calls()).toBe(0);
    });
});

describe('dodecahedron visibility and hidden side', () => {
    it('at the identity pose faces 1, 3, 5 and 7 are visible and the other 8 are not', () => {
        const visible = DODECA.faces.map((f, i) => (isFacing(IDENTITY, f) ? i : -1)).filter((i) => i >= 0);
        expect(visible).toEqual([1, 3, 5, 7]);
        for (const h of DODECA.holes) {
            expect(isHiddenSide(IDENTITY, h)).toBe([0, 2, 4, 6, 8, 9, 10, 11].includes(h.faceIndex));
        }
    });

    it('faces are seen above d / cameraDistance and not at exactly the threshold', () => {
        const plane = (nz: number) => ({ normal: [Math.sqrt(1 - nz * nz), 0, nz] as const, d: D });
        expect(isFacing(IDENTITY, plane(D / 6))).toBe(false);
        expect(isFacing(IDENTITY, plane(D / 6 + 1e-9))).toBe(true);
        expect(isFacing(IDENTITY, plane(D / 6 - 1e-9))).toBe(false);
    });

    it('the hidden side threshold stays z < 0.25 (not hidden at exactly 0.25)', () => {
        const plane = (nz: number) => ({ normal: [Math.sqrt(1 - nz * nz), 0, nz] as const, d: D });
        expect(isHiddenSide(IDENTITY, plane(0.2499))).toBe(true);
        expect(isHiddenSide(IDENTITY, plane(0.25))).toBe(false);
    });

    it('starts stages 7 and 8 with the dodecahedron, four faces visible (1, 5, 7 and 8)', () => {
        for (const stage of [7, 8]) {
            const run = createRun(stage);
            expect(run.rot).toEqual(stageInitialRotation(stage));
            const shape = stageShape(stage);
            expect(shape.faces).toHaveLength(12);
            expect(shape.holes).toHaveLength(60);
            expect(shape.faces.map((f, i) => (isFacing(run.rot, f) ? i : -1)).filter((i) => i >= 0)).toEqual([1, 5, 7, 8]);
            expect(shape.holes.filter((h) => !isHiddenSide(run.rot, h))).toHaveLength(20);
        }
    });
});

describe('dodecahedron spawn and combo', () => {
    const stage = { catRatio: 0.2, decoyRatio: 0.5 };

    it('picks the first hidden hole (0) for a decoy cat, five draws', () => {
        const { rng, calls } = sequence([0.9, 0.59, 0, 0.1999, 0.4999]);
        const pick = pickSpawn(DODECA.holes, new Set(), IDENTITY, rng, stage, false);
        expect(pick).toMatchObject({ kind: 'cat', decoy: true });
        expect(pick?.hole.id).toBe(0);
        expect(calls()).toBe(5);
    });

    it('picks the first visible hole (5) for a mole, four draws', () => {
        const { rng, calls } = sequence([0.9, 0.6, 0, 0.2]);
        const pick = pickSpawn(DODECA.holes, new Set(), IDENTITY, rng, stage, false);
        expect(pick).toMatchObject({ kind: 'mole', decoy: false });
        expect(pick?.hole.id).toBe(5);
        expect(calls()).toBe(4);
    });

    it('only ever picks the 60 dodecahedron holes, both sides and both kinds', () => {
        const rng = seeded(13);
        const picked = new Set<number>();
        let hidden = 0;
        let cats = 0;
        for (let i = 0; i < 1000; i++) {
            const p = pickSpawn(DODECA.holes, new Set(), IDENTITY, rng, stage, false);
            if (!p) expect.fail('no pick with all holes free');
            picked.add(p.hole.id);
            if (isHiddenSide(IDENTITY, p.hole)) hidden++;
            if (p.kind === 'cat') cats++;
        }
        expect([...picked].sort((a, b) => a - b)).toEqual([...Array(60).keys()]);
        expect(hidden).toBeGreaterThan(400);
        expect(cats).toBeGreaterThan(100);
    });
});

describe('dodecahedron hit test and arrows', () => {
    it('hits a Pop on a visible face at its screen position, and misses just outside the radius', () => {
        const pop = popOn(5);
        const s = popScreen(pop, IDENTITY, O);
        expect(findHit([pop], IDENTITY, s.x, s.y, O)).toBe(0);
        expect(findHit([pop], IDENTITY, s.x + 32, s.y, O)).toBe(0);
        expect(findHit([pop], IDENTITY, s.x + 32.1, s.y, O)).toBe(-1);
    });

    it('does not hit a Pop on a hidden face, or a Pop not far enough out', () => {
        const hidden = popOn(0);
        const s = popScreen(hidden, IDENTITY, O);
        expect(findHit([hidden], IDENTITY, s.x, s.y, O)).toBe(-1);
        const low = popOn(5, 'mole', 0.05);
        const at = popScreen(low, IDENTITY, O);
        expect(findHit([low], IDENTITY, at.x, at.y, O)).toBe(-1);
    });

    it('gives a hidden mole and a hidden decoy cat an arrow; plain cats and visible faces get none', () => {
        expect(hasArrow(popOn(0, 'mole'), IDENTITY)).toBe(true);
        expect(hasArrow(popOn(0, 'cat', 1, true), IDENTITY)).toBe(true);
        expect(hasArrow(popOn(0, 'cat'), IDENTITY)).toBe(false);
        expect(hasArrow(popOn(5, 'mole'), IDENTITY)).toBe(false);
        expect(hasArrow(popOn(5, 'cat', 1, true), IDENTITY)).toBe(false);
    });

    it('places the dodecahedron arrow from the hole centre through the pose', () => {
        const mole = popOn(0);
        const decoy = popOn(0, 'cat', 1, true);
        const expected = arrowFromPoint(apply(IDENTITY, DODECA.holes[0].center), O);
        expect(arrowFor(mole, IDENTITY, O)).toEqual(expected);
        expect(arrowFor(decoy, IDENTITY, O)).toEqual(expected);
    });

    it('swiping along the arrow raises the rotated z of every hidden dodecahedron hole', () => {
        const rng = seeded(17);
        let m: Mat3 = IDENTITY;
        let checked = 0;
        for (let i = 0; i < 400; i++) {
            m = spun(m, (rng() - 0.5) * 3, (rng() - 0.5) * 3);
            for (const hole of DODECA.holes) {
                const p = apply(m, hole.center);
                if (p[2] >= 0) continue;
                const { dir } = arrowFromPoint(p, O);
                const after = apply(spun(m, dir.x * 0.1, dir.y * 0.1), hole.center);
                if (!(after[2] > p[2])) expect.fail(`pose ${i}, hole ${hole.id}: z ${p[2]} → ${after[2]}`);
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(200);
    });
});

describe('a stage 7 run with the dodecahedron', () => {
    it('spawns Pops only into the 60 dodecahedron holes and never exceeds maxActive', () => {
        for (let seed = 1; seed <= 5; seed++) {
            const rng = seeded(seed);
            const run = createRun(7);
            const shape = stageShape(7);
            let sawPop = false;
            for (let frame = 0; frame < 60 * 45 && run.phase === 'playing'; frame++) {
                step(run, 1 / 60, NO_KEYS, shape, rng);
                const ids = run.pops.map((p) => p.hole.id);
                if (run.pops.length > 0) sawPop = true;
                if (run.pops.length > STAGES[6].maxActive) expect.fail(`seed ${seed}: too many Pops`);
                if (new Set(ids).size !== ids.length) expect.fail(`seed ${seed}: two Pops in one hole`);
                for (const id of ids) if (id < 0 || id >= 60) expect.fail(`seed ${seed}: hole ${id}`);
                for (const p of run.pops) if (p.hole.center.length !== 3) expect.fail('bad hole');
            }
            expect(sawPop).toBe(true);
            expect(run.phase).toBe('ending');
            expect(run.outcome).toBe('fail');
        }
    });

    it('steps with the dodecahedron hole spacing for combos (3 consecutive holes of one face)', () => {
        const rng = sequence([0.9, 0.6, 0, 0.5, 0, 0]).rng;
        const run = createRun(7);
        run.rot = IDENTITY;
        run.params = { ...run.params, comboRatio: 1 };
        run.spawnTimer = 0;
        step(run, 0.01, NO_KEYS, stageShape(7), rng);
        const ids = run.pops.map((p) => p.hole.id).sort((a, b) => a - b);
        expect(ids).toHaveLength(3);
        expect(Math.floor(ids[0] / 5)).toBe(Math.floor(ids[2] / 5));
        for (const p of run.pops) expect(p).toMatchObject({ kind: 'mole', age: 0 });
        expect(HOLE_SPACING).toBeCloseTo(0.62, 9);
    });
});
