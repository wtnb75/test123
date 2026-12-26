// Combo spawns: three moles in adjacent holes of one face (docs/spec.md "コンボ出現").
import { describe, expect, it } from 'vitest';
import { STAGES } from '../params';
import { IDENTITY } from './math';
import { createRun, step, type KeyDir, type Run } from './run';
import { pickCombo, pickSpawn } from './spawn';
import { popIn, SHAPE, seeded, sequence } from './testing';

const NO_KEYS: KeyDir = { x: 0, y: 0 };
const ids = (holes: readonly { id: number }[]) => holes.map((h) => h.id).sort((a, b) => a - b);

/** All triples pickCombo can give from `anchor`, by sweeping the choice draw. */
function triplesFrom(anchor: number, occupied = new Set<number>()): string[] {
    const found = new Set<string>();
    for (let i = 0; i < 100; i++) {
        const extra = pickCombo(SHAPE.holes, SHAPE.holes[anchor], occupied, 1, sequence([0, i / 100]).rng);
        if (extra.length > 0) found.add(ids([SHAPE.holes[anchor], ...extra]).join());
    }
    return [...found].sort();
}

describe('pickCombo', () => {
    // Face 0 is holes 0-8 in row-major order: 0 1 2 / 3 4 5 / 6 7 8.
    it('from a corner gives the two lines and the three bends through it, all on its face', () => {
        expect(triplesFrom(0)).toEqual(['0,1,2', '0,1,3', '0,1,4', '0,3,4', '0,3,6']);
    });

    it('from the centre gives only connected triples (no diagonal neighbours)', () => {
        const triples = triplesFrom(4);
        // 6 pairs of its 4 neighbours, plus 2 bends beyond each neighbour.
        expect(triples).toHaveLength(14);
        expect(triples).toContain('1,4,7');
        expect(triples).toContain('3,4,5');
        expect(triples).not.toContain('0,4,8');
    });

    it('numbers the triples in dictionary order of the two extra holes', () => {
        const picked = Array.from({ length: 14 }, (_, i) => {
            const rng = sequence([0, (i + 0.5) / 14]).rng;
            return pickCombo(SHAPE.holes, SHAPE.holes[4], new Set(), 1, rng).map((h) => h.id).join();
        });
        expect(picked).toEqual(['0,1', '0,3', '1,2', '1,3', '1,5', '1,7', '2,5', '3,5', '3,6', '3,7', '5,7', '5,8', '6,7', '7,8']);
    });

    it('never crosses to another face', () => {
        for (const hole of SHAPE.holes) {
            for (const triple of triplesFrom(hole.id)) {
                for (const id of triple.split(',')) expect(SHAPE.holes[Number(id)].faceIndex).toBe(hole.faceIndex);
            }
        }
    });

    it('uses only free holes', () => {
        expect(triplesFrom(0, new Set([3]))).toEqual(['0,1,2', '0,1,4']);
    });

    it('draws nothing and gives nothing when no free triple exists', () => {
        const { rng, calls } = sequence([]);
        expect(pickCombo(SHAPE.holes, SHAPE.holes[0], new Set([1, 3]), 1, rng)).toEqual([]);
        expect(calls()).toBe(0);
    });

    it('a draw below the ratio is a combo (two draws), exactly the ratio is not (one draw)', () => {
        const hit = sequence([0.2499, 0]);
        expect(ids(pickCombo(SHAPE.holes, SHAPE.holes[0], new Set(), 0.25, hit.rng))).toEqual([1, 2]);
        expect(hit.calls()).toBe(2);
        const miss = sequence([0.25]);
        expect(pickCombo(SHAPE.holes, SHAPE.holes[0], new Set(), 0.25, miss.rng)).toEqual([]);
        expect(miss.calls()).toBe(1);
    });
});

describe('step with a combo', () => {
    /** A run about to spawn, with `out` Pops already out on the -X face. */
    function due(out: number, comboRatio = STAGES[0].comboRatio): Run {
        const run = createRun();
        run.rot = IDENTITY;
        run.params = { ...run.params, comboRatio };
        run.pops = Array.from({ length: out }, (_, i) => popIn(9 + i, 'mole', 0.5));
        run.spawnTimer = 0;
        return run;
    }

    it('brings out three plain moles in distinct adjacent holes and restarts the timer once', () => {
        const run = due(0);
        const { rng, calls } = sequence([0.9, 0.6, 0, 0.5, 0, 0]);
        step(run, 0.01, NO_KEYS, SHAPE, rng);
        expect(ids(run.pops.map((p) => p.hole))).toEqual([36, 37, 38]);
        for (const p of run.pops) expect(p).toMatchObject({ kind: 'mole', decoy: false, age: 0 });
        expect(run.spawnTimer).toBe(0.9);
        expect(calls()).toBe(6);
    });

    it('fills up to maxActive exactly: 1 out of 4 allows a combo', () => {
        const run = due(1);
        step(run, 0.01, NO_KEYS, SHAPE, sequence([0.9, 0.6, 0, 0.5, 0, 0]).rng);
        expect(run.pops).toHaveLength(4);
    });

    it('with fewer than three free slots spawns a single without any combo draw', () => {
        const run = due(2);
        const { rng, calls } = sequence([0.9, 0.6, 0, 0.5]);
        step(run, 0.01, NO_KEYS, SHAPE, rng);
        expect(run.pops).toHaveLength(3);
        expect(calls()).toBe(4);
    });

    it('a cat stays single, with its five draws', () => {
        const run = due(0, 1);
        const { rng, calls } = sequence([0.9, 0.6, 0, 0.1, 0.9]);
        step(run, 0.01, NO_KEYS, SHAPE, rng);
        expect(run.pops).toHaveLength(1);
        expect(calls()).toBe(5);
    });

    it('a failed lottery leaves exactly the single spawn of pickSpawn', () => {
        const run = due(0);
        const { rng, calls } = sequence([0.9, 0.6, 0.5, 0.5, 0.99]);
        step(run, 0.01, NO_KEYS, SHAPE, rng);
        const single = pickSpawn(SHAPE.holes, new Set(), IDENTITY, sequence([0.9, 0.6, 0.5, 0.5]).rng, STAGES[0], false);
        expect(run.pops.map((p) => p.hole.id)).toEqual([single?.hole.id]);
        expect(calls()).toBe(5);
    });
});

describe('seeded runs with combos', () => {
    /** Plays a stage, hitting every mole half a second after it comes out; records what came out. */
    function history(stage: number, seed: number) {
        const rng = seeded(seed);
        const run = createRun(stage);
        run.params = { ...run.params, norma: 1000 };
        const out: string[] = [];
        let combos = 0;
        let most = 0;
        while (run.phase === 'playing') {
            run.pops = run.pops.filter((p) => p.kind !== 'mole' || p.age < 0.5);
            step(run, 1 / 60, NO_KEYS, SHAPE, rng);
            const fresh = run.pops.filter((p) => p.age === 0);
            if (fresh.length > 0) out.push(fresh.map((p) => `${p.hole.id}:${p.kind}:${p.decoy}`).join('+'));
            if (fresh.length === 3) combos++;
            else if (fresh.length > 1) expect.fail(`seed ${seed}: ${fresh.length} Pops came out at once`);
            most = Math.max(most, run.pops.length);
        }
        return { out, combos, most };
    }

    it('the same seed gives the same Pops in the same order', () => {
        expect(history(1, 11)).toEqual(history(1, 11));
        expect(history(2, 11)).toEqual(history(2, 11));
    });

    it('both stages bring out combos and never exceed maxActive', () => {
        for (const stage of [1, 2]) {
            let combos = 0;
            for (let seed = 1; seed <= 30; seed++) {
                const run = history(stage, seed);
                combos += run.combos;
                expect(run.most).toBeLessThanOrEqual(STAGES[stage - 1].maxActive);
            }
            expect(combos).toBeGreaterThan(0);
        }
    });
});
