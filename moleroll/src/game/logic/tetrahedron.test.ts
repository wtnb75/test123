// The regular tetrahedron stage (docs/spec/tetrahedron.md): spawn, hit, arrows and shape-only logic.
import { describe, expect, it } from 'vitest';
import { HOLE_SPACING, STAGES } from '../params';
import { arrowFor, arrowFromPoint, hasArrow } from './arrow';
import { findHit, popScreen } from './hit';
import { apply, IDENTITY, isFacing, isHiddenSide, spun, type Mat3 } from './math';
import type { Pop } from './pop';
import { createRun, step, type KeyDir } from './run';
import { pickCombo, pickSpawn } from './spawn';
import { stageInitialRotation, stageShape } from './stage';
import { TETRA, seeded, sequence } from './testing';

const O = { x: 270, y: 480 };
const NO_KEYS: KeyDir = { x: 0, y: 0 };
const popOn = (holeId: number, kind: 'mole' | 'cat' = 'mole', age = 1, decoy = false): Pop => ({
    hole: TETRA.holes[holeId],
    kind,
    decoy,
    age,
});

describe('tetrahedron visibility and hidden side', () => {
    it('at the identity pose faces 1 and 2 are visible, 0 and 3 are not', () => {
        const visible = TETRA.faces.map((f, i) => (isFacing(IDENTITY, f) ? i : -1)).filter((i) => i >= 0);
        expect(visible).toEqual([1, 2]);
        for (const id of [0, 1, 2, 9, 10, 11]) expect(isHiddenSide(IDENTITY, TETRA.holes[id])).toBe(true);
        for (const id of [3, 4, 5, 6, 7, 8]) expect(isHiddenSide(IDENTITY, TETRA.holes[id])).toBe(false);
    });

    it('faces are seen above d / cameraDistance (= 1/(6√3)) and not at exactly the threshold', () => {
        const d = 1 / Math.sqrt(3);
        const z = 1 / (6 * Math.sqrt(3));
        const plane = (nz: number) => ({ normal: [Math.sqrt(1 - nz * nz), 0, nz] as const, d });
        expect(isFacing(IDENTITY, plane(z))).toBe(false);
        expect(isFacing(IDENTITY, plane(z + 1e-9))).toBe(true);
        expect(isFacing(IDENTITY, plane(z - 1e-9))).toBe(false);
    });

    it('the hidden side threshold stays z < 0.25 (not hidden at exactly 0.25)', () => {
        const plane = (nz: number) => ({ normal: [Math.sqrt(1 - nz * nz), 0, nz] as const, d: 1 / Math.sqrt(3) });
        expect(isHiddenSide(IDENTITY, plane(0.2499))).toBe(true);
        expect(isHiddenSide(IDENTITY, plane(0.25))).toBe(false);
    });

    it('starts stage 3 with the tetrahedron, two faces visible', () => {
        const run = createRun(3);
        expect(run.rot).toEqual(stageInitialRotation(3));
        const shape = stageShape(3);
        expect(shape.faces).toHaveLength(4);
        expect(shape.holes).toHaveLength(12);
        expect(shape.faces.map((f, i) => (isFacing(run.rot, f) ? i : -1)).filter((i) => i >= 0)).toEqual([1, 2]);
    });
});

describe('tetrahedron spawn and combo', () => {
    const stage = { catRatio: 0.2, decoyRatio: 0.5 };

    it('picks the first hidden hole (0) for a decoy cat, five draws', () => {
        const { rng, calls } = sequence([0.9, 0.59, 0, 0.1999, 0.4999]);
        const pick = pickSpawn(TETRA.holes, new Set(), IDENTITY, rng, stage, false);
        expect(pick).toMatchObject({ kind: 'cat', decoy: true });
        expect(pick?.hole.id).toBe(0);
        expect(calls()).toBe(5);
    });

    it('picks the first visible hole (3) for a mole, four draws', () => {
        const { rng, calls } = sequence([0.9, 0.6, 0, 0.2]);
        const pick = pickSpawn(TETRA.holes, new Set(), IDENTITY, rng, stage, false);
        expect(pick).toMatchObject({ kind: 'mole', decoy: false });
        expect(pick?.hole.id).toBe(3);
        expect(calls()).toBe(4);
    });

    it('only ever picks the 12 tetrahedron holes, both sides and both kinds', () => {
        const rng = seeded(13);
        const picked = new Set<number>();
        let hidden = 0;
        let cats = 0;
        for (let i = 0; i < 1000; i++) {
            const p = pickSpawn(TETRA.holes, new Set(), IDENTITY, rng, stage, false);
            if (!p) expect.fail('no pick with all holes free');
            picked.add(p.hole.id);
            if (isHiddenSide(IDENTITY, p.hole)) hidden++;
            if (p.kind === 'cat') cats++;
        }
        expect([...picked].sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
        expect(hidden).toBeGreaterThan(400);
        expect(cats).toBeGreaterThan(100);
    });

    it('the combo of a face is all 3 holes of that face, and is not available while one is in use', () => {
        for (let face = 0; face < 4; face++) {
            for (let k = 0; k < 3; k++) {
                const anchor = TETRA.holes[face * 3 + k];
                const extra = pickCombo(TETRA.holes, anchor, new Set(), 1, sequence([0, 0.5]).rng);
                const ids = [anchor.id, ...extra.map((h) => h.id)].sort((a, b) => a - b);
                expect(ids).toEqual([0, 1, 2].map((j) => face * 3 + j));
            }
        }
        const anchor = TETRA.holes[0];
        const blocked = sequence([]);
        expect(pickCombo(TETRA.holes, anchor, new Set([1]), 1, blocked.rng)).toEqual([]);
        expect(blocked.calls()).toBe(0);
    });
});

describe('tetrahedron hit test and arrows', () => {
    it('hits a Pop on a visible face at its screen position, and misses just outside the radius', () => {
        const pop = popOn(3);
        const s = popScreen(pop, IDENTITY, O);
        expect(findHit([pop], IDENTITY, s.x, s.y, O)).toBe(0);
        expect(findHit([pop], IDENTITY, s.x + 32, s.y, O)).toBe(0);
        expect(findHit([pop], IDENTITY, s.x + 32.1, s.y, O)).toBe(-1);
    });

    it('does not hit a Pop on a hidden face, or a Pop not far enough out', () => {
        const hidden = popOn(0);
        const s = popScreen(hidden, IDENTITY, O);
        expect(findHit([hidden], IDENTITY, s.x, s.y, O)).toBe(-1);
        const low = popOn(3, 'mole', 0.05);
        const at = popScreen(low, IDENTITY, O);
        expect(findHit([low], IDENTITY, at.x, at.y, O)).toBe(-1);
    });

    it('gives a hidden mole and a hidden decoy cat an arrow; plain cats and visible faces get none', () => {
        expect(hasArrow(popOn(0, 'mole'), IDENTITY)).toBe(true);
        expect(hasArrow(popOn(0, 'cat', 1, true), IDENTITY)).toBe(true);
        expect(hasArrow(popOn(0, 'cat'), IDENTITY)).toBe(false);
        expect(hasArrow(popOn(3, 'mole'), IDENTITY)).toBe(false);
        expect(hasArrow(popOn(3, 'cat', 1, true), IDENTITY)).toBe(false);
    });

    it('places the tetrahedron arrow from the hole centre through the pose', () => {
        const mole = popOn(0);
        const decoy = popOn(0, 'cat', 1, true);
        const expected = arrowFromPoint(apply(IDENTITY, TETRA.holes[0].center), O);
        expect(arrowFor(mole, IDENTITY, O)).toEqual(expected);
        expect(arrowFor(decoy, IDENTITY, O)).toEqual(expected);
    });

    it('swiping along the arrow raises the rotated z of every hidden tetrahedron hole', () => {
        const rng = seeded(17);
        let m: Mat3 = IDENTITY;
        let checked = 0;
        for (let i = 0; i < 400; i++) {
            m = spun(m, (rng() - 0.5) * 3, (rng() - 0.5) * 3);
            for (const hole of TETRA.holes) {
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

describe('a stage 3 run with the tetrahedron', () => {
    it('spawns Pops only into the 12 tetrahedron holes and never exceeds maxActive', () => {
        for (let seed = 1; seed <= 5; seed++) {
            const rng = seeded(seed);
            const run = createRun(3);
            const shape = stageShape(3);
            let sawPop = false;
            for (let frame = 0; frame < 60 * 45 && run.phase === 'playing'; frame++) {
                step(run, 1 / 60, NO_KEYS, shape, rng);
                const ids = run.pops.map((p) => p.hole.id);
                if (run.pops.length > 0) sawPop = true;
                if (run.pops.length > STAGES[2].maxActive) expect.fail(`seed ${seed}: too many Pops`);
                if (new Set(ids).size !== ids.length) expect.fail(`seed ${seed}: two Pops in one hole`);
                for (const id of ids) if (id < 0 || id >= 12) expect.fail(`seed ${seed}: hole ${id}`);
                for (const p of run.pops) if (p.hole.center.length !== 3) expect.fail('bad hole');
            }
            expect(sawPop).toBe(true);
            expect(run.phase).toBe('ending');
            expect(run.outcome).toBe('fail');
        }
    });

    it('steps with the tetrahedron hole spacing for combos (3 holes of one face)', () => {
        const rng = sequence([0.9, 0.6, 0, 0.5, 0, 0]).rng;
        const run = createRun(3);
        run.rot = IDENTITY;
        run.params = { ...run.params, comboRatio: 1 };
        run.spawnTimer = 0;
        step(run, 0.01, NO_KEYS, stageShape(3), rng);
        const ids = run.pops.map((p) => p.hole.id).sort((a, b) => a - b);
        expect(ids).toHaveLength(3);
        expect(Math.floor(ids[0] / 3)).toBe(Math.floor(ids[2] / 3));
        for (const p of run.pops) expect(p).toMatchObject({ kind: 'mole', age: 0 });
        expect(HOLE_SPACING).toBeCloseTo(0.62, 9);
    });
});
