import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { CVD_KINDS, deltaE2000, hslToLab } from './cvd';
import type { CvdKind } from './cvd';
import { diffKindsAt, generateStage, shiftLight, shiftSat } from './generate';
import type { Shape, Stage } from './generate';
import { judgeClick } from './judge';
import { mulberry32, seedFor } from './random';
import { makeStageFor } from './set';

const STAGES = [1, 2, 3, 4, 5];
const SAT_DATE = PARAMS.satFromDate;
const SAT_LIGHT_DATE = PARAMS.satLightFromDate;
const SAT_FROM_STAGE = PARAMS.satFromStage;
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const SAT = PARAMS.shapeSat;
const EPS = 1e-9;

/** Same flags as a still set of `SAT_DATE` and later (rotate, background, ring, stripe are all on by then). */
const stillAt = (date: number, setNo: number, sat: boolean, satLight = false) => (stage: number): Stage =>
    generateStage(stage, mulberry32(seedFor(date, setNo, stage)), false, true, true, true, true, sat, satLight);

/** 64-bit FNV-1a of a generated stage (same digest as stripes.test.ts / ring.test.ts / rotate.test.ts). */
const digest = (value: unknown): string => {
    const s = JSON.stringify(value);
    let h = 0xcbf29ce484222325n;
    for (let i = 0; i < s.length; i++) {
        h ^= BigInt(s.charCodeAt(i));
        h = BigInt.asUintN(64, h * 0x100000001b3n);
    }
    return h.toString(16).padStart(16, '0');
};

/** Digests captured with the generator just before the saturation difference was added (2026-12-30 sets). */
const LEGACY_DIGESTS_20261230: Record<number, string[]> = {
    1: ['496e94add4f8fd12', '8814f51119584858', 'b4c329c5e3eb8e16', 'd329f3b71d7dd6aa', '1dca99556ef5cc13'],
    2: ['dffccfb672e573c4', '302875c3a95d4f29', 'c6dc3a322a4bb675', 'c703eab450b1c258', '06e0d3d1afc74cfb'],
    7: ['16cbedd976c31dcd', '927c6537f21c7394', '19bdb33634c66047', 'd4874faf6ae3a434', '8e0f3d0f3026b61e'],
};

/** Digests captured with the generator just before the satLightFromDate lightness shift was added. */
const LEGACY_DIGESTS_BEFORE_SAT_LIGHT: Record<number, Record<number, string[]>> = {
    20261231: {
        1: ['82bf9c7f141f7dbd', 'aab839a79faccbcc', 'f09c96c56bd3f6ec', '94c580e50c1ed782', '783f5c9b17571ba5'],
        2: ['0672a931e8a7f3f9', '34fc68409756a83b', 'db2ae40b56c3b450', 'afa3ba3bc53b8f67', 'f1398cbb627607f1'],
        7: ['b237bc35a75ceb97', '24a79893ffb204b3', '1b2006f1f81c9cf4', 'aa5c1bae865107de', '2367fa01d7f11c2f'],
    },
    20270101: {
        1: ['f5bc0aab525a9346', '034f302acd136772', '79b9f5588340bd85', '44dc7348bec6a168', '03cb62a5f3938335'],
        2: ['ed519202b20f2fe4', '1e244569faf4438d', 'be38a3f44eee5ed5', '8fd5aabf32def66a', 'f54f6830ef3e1439'],
        7: ['ac05d0341e9a57d1', '81d0a677ab7dc2cd', '92b675dda4a5fb5e', '13fc2e3832bf42e6', 'f124b372160602ce'],
    },
    20270109: {
        1: ['0608d7d8e96c76ba', '037f7672949a5920', '87377fc9bdf130e8', '4cc8c7a9ae4e3974', '4035efef88d9a957'],
        2: ['a63b29ef548d5d83', '7b707f3c81b00f37', '95c62a2751060645', '27240289350f79c2', '0fce8508d9f1b49d'],
        7: ['9869beed5af4fe2d', 'b0992b2d112e96d3', '2ba05c63bf7880de', '2db32cac476498e2', '8a79d1fb29014875'],
    },
};

describe('saturation parameters', () => {
    it('starts on 2026-12-31 from stage 3, with a delta that always keeps one direction in the shape saturation range', () => {
        expect(PARAMS.satFromDate).toBe(20261231);
        expect(SAT_FROM_STAGE).toBe(3);
        expect(PARAMS.satDelta).toHaveLength(PARAMS.stageCount);
        PARAMS.satDelta.forEach((d, si) => {
            if ((d > 0) !== (si + 1 >= SAT_FROM_STAGE)) expect.fail(`satDelta[${si}] = ${d} vs satFromStage ${SAT_FROM_STAGE}`);
        });
        const reach = (SAT.max - SAT.min) / 2;
        for (const d of PARAMS.satDelta) expect(d).toBeLessThanOrEqual(reach + EPS);
        // spec/saturation-diff.md: the range caps the shift at 0.175, so the largest possible delta is used on every stage
        expect(PARAMS.satDelta.slice(2)).toEqual([reach, reach, reach]);
        expect(SAT.min).toBe(0.55);
        expect(SAT.max).toBe(0.9);
    });

    it('adds the lightness shift from 2027-01-10 with a small delta that keeps shape lightness in range', () => {
        expect(SAT_LIGHT_DATE).toBe(20270110);
        expect(SAT_LIGHT_DATE).toBeGreaterThan(SAT_DATE);
        expect(PARAMS.satLightDelta).toBe(0.12);
        expect(PARAMS.satLightDelta).toBe(PARAMS.colorLightShift);
        // 0.4-0.6 shifted by ±0.12 stays in 0.28-0.72 (inside the 0.2-0.8 range the spec promises)
        const lo = PARAMS.shapeLight.min - PARAMS.satLightDelta;
        const hi = PARAMS.shapeLight.max + PARAMS.satLightDelta;
        expect(lo).toBeCloseTo(0.28, 12);
        expect(hi).toBeCloseTo(0.72, 12);
        expect(lo).toBeGreaterThanOrEqual(0.2);
        expect(hi).toBeLessThanOrEqual(0.8);
    });
});

describe('shiftSat (spec/saturation-diff.md, hand-worked values)', () => {
    it('moves the saturation by delta in the asked direction when the result stays in 0.55-0.9', () => {
        expect(shiftSat(0.725, 0.175, 1)).toBeCloseTo(0.9, 12);
        expect(shiftSat(0.725, 0.175, -1)).toBeCloseTo(0.55, 12);
        expect(shiftSat(0.6, 0.175, 1)).toBeCloseTo(0.775, 12);
        expect(shiftSat(0.8, 0.175, -1)).toBeCloseTo(0.625, 12);
        expect(shiftSat(0.55, 0.175, 1)).toBeCloseTo(0.725, 12);
        expect(shiftSat(0.9, 0.175, -1)).toBeCloseTo(0.725, 12);
    });

    it('turns around when the asked direction would leave 0.55-0.9', () => {
        expect(shiftSat(0.6, 0.175, -1)).toBeCloseTo(0.775, 12); // 0.6 - 0.175 = 0.425 < 0.55
        expect(shiftSat(0.9, 0.175, 1)).toBeCloseTo(0.725, 12); // 0.9 + 0.175 = 1.075 > 0.9
        expect(shiftSat(0.55, 0.175, -1)).toBeCloseTo(0.725, 12);
    });

    it('accepts a result exactly on the range edge, despite floating point error', () => {
        expect(shiftSat(0.725, 0.175, 1)).toBeCloseTo(0.9, 12);
        expect(shiftSat(0.725, 0.175, -1)).toBeCloseTo(0.55, 12);
        expect(shiftSat(0.55, 0.175, 1)).toBeCloseTo(0.725, 12);
        expect(shiftSat(0.9, 0.175, -1)).toBeCloseTo(0.725, 12);
    });

    it('always keeps some direction in range for every shape saturation and every sat delta', () => {
        for (let sat = SAT.min; sat <= SAT.max + EPS; sat += 0.005) {
            for (const delta of PARAMS.satDelta.filter((d) => d > 0)) {
                for (const sign of [-1, 1]) {
                    const out = shiftSat(sat, delta, sign);
                    if (out < SAT.min - EPS || out > SAT.max + EPS || Math.abs(Math.abs(out - sat) - delta) > EPS) {
                        expect.fail(`sat ${sat} delta ${delta} sign ${sign} -> ${out}`);
                    }
                }
            }
        }
    });
});

describe('saturation: stages, dates, motion mode and the demo', () => {
    it('has no saturation kind at stages 1-2, and adds it to the candidate list from stage 3 only when the flag is set', () => {
        const six = ['color', 'move', 'size', 'missing', 'added', 'shape'];
        expect(diffKindsAt(0, false, true)).toEqual(six);
        expect(diffKindsAt(1, false, true)).toEqual(six);
        expect(diffKindsAt(2, false, false)).toEqual([...six, 'tone']);
        expect(diffKindsAt(2, false, true)).toEqual([...six, 'tone', 'sat']);
        expect(diffKindsAt(4, true, true)).toEqual([...six, 'tone', 'sat', 'rotate']);
        expect(diffKindsAt(4, true, false)).toEqual([...six, 'tone', 'rotate']);
    });

    it('keeps sets before satFromDate byte-for-byte identical and free of saturation differences', () => {
        const before = SAT_DATE - 1; // 20261230
        for (const setNo of [1, 2, 7]) {
            const make = makeStageFor(before, setNo);
            const legacy = stillAt(before, setNo, false);
            STAGES.forEach((stage, i) => {
                expect(make(stage), `set ${setNo} stage ${stage}`).toEqual(legacy(stage));
                expect(digest(make(stage)), `20261230-${setNo} stage ${stage}`).toBe(LEGACY_DIGESTS_20261230[setNo][i]);
                expect(make(stage).diffs.some((d) => d.kind === 'sat')).toBe(false);
            });
        }
        for (let setNo = 1; setNo <= 60; setNo++) {
            const make = makeStageFor(before, setNo);
            for (const stage of STAGES) {
                if (make(stage).diffs.some((d) => d.kind === 'sat')) {
                    expect.fail(`legacy date set ${setNo} stage ${stage} had a saturation difference`);
                }
            }
        }
    });

    it('keeps sets before satLightFromDate byte-for-byte identical and without the lightness shift', () => {
        for (const dateKey of Object.keys(LEGACY_DIGESTS_BEFORE_SAT_LIGHT)) {
            const date = Number(dateKey);
            const bySet = LEGACY_DIGESTS_BEFORE_SAT_LIGHT[date];
            for (const setKey of Object.keys(bySet)) {
                const setNo = Number(setKey);
                const make = makeStageFor(date, setNo);
                const withoutLight = stillAt(date, setNo, true, false);
                STAGES.forEach((stage, i) => {
                    const s = make(stage);
                    expect(s, `date ${date} set ${setNo} stage ${stage}`).toEqual(withoutLight(stage));
                    expect(digest(s), `${date}-${setNo} stage ${stage}`).toBe(bySet[setNo][i]);
                    for (const d of s.diffs) {
                        if (d.kind !== 'sat') continue;
                        const l = s.left[d.index] as Shape;
                        const r = s.right[d.index] as Shape;
                        if (r.light !== l.light) expect.fail(`date ${date} set ${setNo} stage ${stage} #${d.index} changed light`);
                    }
                });
            }
        }
    });

    it('keeps stages 1-2 of satFromDate identical to the generator without saturation', () => {
        for (const setNo of [1, 2, 7, 42]) {
            const make = makeStageFor(SAT_DATE, setNo);
            for (const stage of [1, 2]) {
                expect(make(stage), `set ${setNo} stage ${stage}`).toEqual(stillAt(SAT_DATE, setNo, false)(stage));
                expect(make(stage).diffs.some((d) => d.kind === 'sat')).toBe(false);
            }
        }
    });

    it('keeps stages 1-2 of satLightFromDate identical to the generator without saturation', () => {
        for (const setNo of [1, 2, 7, 42]) {
            const make = makeStageFor(SAT_LIGHT_DATE, setNo);
            for (const stage of [1, 2]) {
                expect(make(stage), `set ${setNo} stage ${stage}`).toEqual(stillAt(SAT_LIGHT_DATE, setNo, false)(stage));
                expect(make(stage).diffs.some((d) => d.kind === 'sat')).toBe(false);
            }
        }
    });

    it('never uses the saturation difference in motion mode or the default generator', () => {
        for (const date of [SAT_DATE, SAT_LIGHT_DATE]) {
            for (let setNo = 1; setNo <= 40; setNo++) {
                for (const stage of STAGES) {
                    const m = makeStageFor(date, setNo, 'motion')(stage);
                    if (m.diffs.some((d) => d.kind === 'sat')) expect.fail(`motion date ${date} set ${setNo} stage ${stage} had sat`);
                }
            }
        }
        for (const seed of SEEDS.slice(0, 60)) {
            for (const stage of STAGES) {
                const s = generateStage(stage, mulberry32(seed));
                if (s.diffs.some((d) => d.kind === 'sat')) expect.fail(`default stage ${stage} seed ${seed} had sat`);
            }
        }
    });

    it('adds the saturation difference to stages 3-5 of sets from satFromDate on, never at stages 1-2', () => {
        let total = 0;
        for (const date of [SAT_DATE, 20270101, SAT_LIGHT_DATE]) {
            for (let setNo = 1; setNo <= 60; setNo++) {
                const make = makeStageFor(date, setNo);
                for (const stage of STAGES) {
                    const n = make(stage).diffs.filter((d) => d.kind === 'sat').length;
                    if (stage < SAT_FROM_STAGE) expect(n, `stage ${stage}`).toBe(0);
                    else total += n;
                }
            }
        }
        expect(total).toBeGreaterThan(100);
    });
});

describe('saturation: difference content', () => {
    it('changes only the saturation of the right shape, by satDelta, stays in 0.55-0.9 and uses the colour hit circle', () => {
        const seen = { up: 0, down: 0, edgeOnly: 0 };
        const deltas = new Set<number>();
        for (const date of [SAT_DATE, 20270101]) {
            for (let setNo = 1; setNo <= 80; setNo++) {
                const make = makeStageFor(date, setNo);
                for (const stage of STAGES) {
                    const s = make(stage);
                    const si = stage - 1;
                    s.diffs.forEach((d, di) => {
                        if (d.kind !== 'sat') return;
                        const tag = `date ${date} set ${setNo} stage ${stage} #${d.index}`;
                        if (stage < SAT_FROM_STAGE) expect.fail(`sat before stage ${SAT_FROM_STAGE}: ${tag}`);
                        const left = s.left[d.index];
                        const right = s.right[d.index];
                        if (!left || !right) expect.fail(`sat shape missing a side: ${tag}`);
                        const l = left as Shape;
                        const r = right as Shape;
                        const src = s.shapes[d.index];
                        if (JSON.stringify(l) !== JSON.stringify(src)) expect.fail(`left picture changed by sat: ${tag}`);
                        // hue, lightness, position, size, kind, angle and stripes stay; only sat changes
                        expect({ ...r, sat: l.sat }, tag).toEqual(l);
                        if (Math.abs(Math.abs(r.sat - l.sat) - PARAMS.satDelta[si]) > EPS) expect.fail(`sat shift wrong: ${tag}`);
                        if (r.sat < SAT.min - EPS || r.sat > SAT.max + EPS) expect.fail(`right sat out of range: ${tag}`);
                        if (l.sat < SAT.min - EPS || l.sat > SAT.max + EPS) expect.fail(`left sat out of range: ${tag}`);
                        deltas.add(Number(PARAMS.satDelta[si].toFixed(6)));
                        if (r.sat > l.sat) seen.up++;
                        else seen.down++;
                        const delta = PARAMS.satDelta[si];
                        if (l.sat - delta < SAT.min - EPS && r.sat > l.sat) seen.edgeOnly++;
                        if (l.sat + delta > SAT.max + EPS && r.sat < l.sat) seen.edgeOnly++;
                        // hit circle: shape centre, size + hitMargin
                        if (Math.abs(d.x - l.x) > EPS || Math.abs(d.y - l.y) > EPS) expect.fail(`hit centre wrong: ${tag}`);
                        if (Math.abs(d.r - (l.size + PARAMS.hitMargin)) > EPS) expect.fail(`hit radius wrong: ${tag}`);
                        if (judgeClick(s.diffs, new Set(), d.x, d.y) !== di) expect.fail(`centre tap missed: ${tag}`);
                    });
                }
            }
        }
        expect(seen.up).toBeGreaterThan(0);
        expect(seen.down).toBeGreaterThan(0);
        expect(seen.edgeOnly).toBeGreaterThan(0);
        expect([...deltas].sort()).toEqual([0.175]);
    });

    it('shifts saturation and lightness together from satLightFromDate on, with independent signs and no hue change', () => {
        const pairs = new Set<string>();
        for (const date of [SAT_LIGHT_DATE, 20270111]) {
            for (let setNo = 1; setNo <= 80; setNo++) {
                const make = makeStageFor(date, setNo);
                for (const stage of STAGES) {
                    const s = make(stage);
                    const si = stage - 1;
                    for (const d of s.diffs) {
                        if (d.kind !== 'sat') continue;
                        const tag = `date ${date} set ${setNo} stage ${stage} #${d.index}`;
                        if (stage < SAT_FROM_STAGE) expect.fail(`sat before stage ${SAT_FROM_STAGE}: ${tag}`);
                        const left = s.left[d.index];
                        const right = s.right[d.index];
                        if (!left || !right) expect.fail(`sat shape missing a side: ${tag}`);
                        const l = left as Shape;
                        const r = right as Shape;
                        if (JSON.stringify(l) !== JSON.stringify(s.shapes[d.index])) expect.fail(`left picture changed by sat: ${tag}`);
                        // hue, position, size, kind, angle and stripes stay; only sat and light change
                        expect(r.hue, tag).toBe(l.hue);
                        expect({ ...r, sat: l.sat, light: l.light }, tag).toEqual(l);
                        if (Math.abs(Math.abs(r.sat - l.sat) - PARAMS.satDelta[si]) > EPS) expect.fail(`sat shift wrong: ${tag}`);
                        if (Math.abs(Math.abs(r.light - l.light) - PARAMS.satLightDelta) > EPS) expect.fail(`light shift wrong: ${tag}`);
                        if (r.sat < SAT.min - EPS || r.sat > SAT.max + EPS) expect.fail(`right sat out of range: ${tag}`);
                        const lo = PARAMS.shapeLight.min - PARAMS.satLightDelta - EPS;
                        const hi = PARAMS.shapeLight.max + PARAMS.satLightDelta + EPS;
                        if (r.light < lo || r.light > hi) expect.fail(`right light out of range: ${tag}`);
                        // hit circle: shape centre, size + hitMargin (same as colour)
                        if (Math.abs(d.x - l.x) > EPS || Math.abs(d.y - l.y) > EPS) expect.fail(`hit centre wrong: ${tag}`);
                        if (Math.abs(d.r - (l.size + PARAMS.hitMargin)) > EPS) expect.fail(`hit radius wrong: ${tag}`);
                        if (judgeClick(s.diffs, new Set(), d.x, d.y) !== s.diffs.indexOf(d)) expect.fail(`centre tap missed: ${tag}`);
                        pairs.add(`${r.sat > l.sat ? 'up' : 'down'}/${r.light > l.light ? 'up' : 'down'}`);
                    }
                }
            }
        }
        expect([...pairs].sort()).toEqual(['down/down', 'down/up', 'up/down', 'up/up']);
    });

    it('leaves every shape without a difference as it was on both pictures', () => {
        for (const date of [SAT_DATE, 20270101]) {
            for (let setNo = 1; setNo <= 40; setNo++) {
                const make = makeStageFor(date, setNo);
                for (const stage of STAGES) {
                    const s = make(stage);
                    const byIndex = new Map(s.diffs.map((d) => [d.index, d]));
                    s.shapes.forEach((sh, i) => {
                        if (byIndex.has(i)) return;
                        const tag = `date ${date} set ${setNo} stage ${stage} shape ${i}`;
                        if (JSON.stringify(s.left[i]) !== JSON.stringify(sh)) expect.fail(`left changed: ${tag}`);
                        if (JSON.stringify(s.right[i]) !== JSON.stringify(sh)) expect.fail(`right changed: ${tag}`);
                    });
                }
            }
        }
    });

    it('reaches the stage difference count and keeps every hit circle apart', () => {
        for (let setNo = 1; setNo <= 80; setNo++) {
            const make = makeStageFor(SAT_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                expect(s.diffs, `set ${setNo} stage ${stage}`).toHaveLength(PARAMS.diffCounts[stage - 1]);
                for (let i = 0; i < s.diffs.length; i++) {
                    for (let j = i + 1; j < s.diffs.length; j++) {
                        const gap = Math.hypot(s.diffs[i].x - s.diffs[j].x, s.diffs[i].y - s.diffs[j].y);
                        if (gap <= s.diffs[i].r + s.diffs[j].r) expect.fail(`hit circles overlap: set ${setNo} stage ${stage}`);
                    }
                }
            }
        }
    });

    it('is deterministic for the same (date, set, stage) and differs for another set or date', () => {
        for (const stage of STAGES) {
            const a = makeStageFor(SAT_DATE, 7)(stage);
            expect(makeStageFor(SAT_DATE, 7)(stage)).toEqual(a);
            expect(makeStageFor(SAT_DATE, 8)(stage)).not.toEqual(a);
            expect(makeStageFor(20270101, 7)(stage)).not.toEqual(a);
        }
    });
});

describe('saturation: shares of the difference kinds', () => {
    it('shows every kind (sat included) with shares between 8% and 25% over 300 sets of several dates', () => {
        const corpora: [number, number][] = [
            [SAT_DATE, 1],
            [SAT_DATE, 301],
            [20270101, 1],
            [SAT_LIGHT_DATE, 1],
        ];
        for (const [date, firstSet] of corpora) {
            const counts: Record<string, number> = {};
            let total = 0;
            let totalLater = 0;
            for (let setNo = firstSet; setNo < firstSet + SEEDS.length; setNo++) {
                const make = makeStageFor(date, setNo);
                for (const stage of STAGES) {
                    for (const d of make(stage).diffs) {
                        counts[d.kind] = (counts[d.kind] ?? 0) + 1;
                        total++;
                        if (stage >= SAT_FROM_STAGE) totalLater++;
                    }
                }
            }
            expect(Object.keys(counts).sort(), `date ${date} sets from ${firstSet}`).toEqual([
                'added',
                'background',
                'color',
                'missing',
                'move',
                'rotate',
                'sat',
                'shape',
                'size',
                'stripeDir',
                'tone',
            ]);
            for (const [kind, n] of Object.entries(counts)) {
                // the saturation kind only exists at stages 3-5, so its share is taken over those stages
                const share = kind === 'sat' ? n / totalLater : n / total;
                if (share < 0.08 || share > 0.25) {
                    expect.fail(`${kind} share ${(share * 100).toFixed(1)}% (date ${date} sets from ${firstSet})`);
                }
            }
        }
    });

    it('gives the sat kind 8-25% of the differences at each of stages 3-5 and none at stages 1-2', () => {
        for (const stage of STAGES) {
            let sat = 0;
            let total = 0;
            for (let setNo = 1; setNo <= 300; setNo++) {
                for (const d of makeStageFor(SAT_DATE, setNo)(stage).diffs) {
                    total++;
                    if (d.kind === 'sat') sat++;
                }
            }
            const share = sat / total;
            if (stage < SAT_FROM_STAGE) expect(sat, `stage ${stage}`).toBe(0);
            else if (share < 0.08 || share > 0.25) expect.fail(`stage ${stage} sat share ${(share * 100).toFixed(1)}%`);
        }
    });
});

// --- colour difference under normal vision and P / D / T simulations (cvd.ts) ---

const median = (values: number[]): number => {
    const s = [...values].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
};

describe('saturation: colour difference under normal, P, D and T vision (spec/saturation-diff.md reference values)', () => {
    const N = 3000;
    const rng = mulberry32(1);
    const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
    const samples = Array.from({ length: N }, () => ({
        hue: Math.floor(rng() * 360),
        sat: between(SAT.min, SAT.max),
        light: between(PARAMS.shapeLight.min, PARAMS.shapeLight.max),
        sign: rng() < 0.5 ? -1 : 1,
    }));
    const toneLight = (l: number, d: number, s: number) => shiftLight(l, d, s, PARAMS.toneLightMin, PARAMS.toneLightMax);
    const satShift = (v: number, d: number, s: number) => shiftSat(v, d, s);
    const medDe = (kind: CvdKind, make: (s: (typeof samples)[number]) => [number, number, number]) =>
        median(samples.map((s) => {
            const [h, sat, light] = make(s);
            return deltaE2000(hslToLab(s.hue, s.sat, s.light, kind), hslToLab(h, sat, light, kind));
        }));

    it('measures CIEDE2000 of zero for identical colours and reproduces the documented values', () => {
        expect(deltaE2000(hslToLab(120, 0.7, 0.5, 'normal'), hslToLab(120, 0.7, 0.5, 'normal'))).toBeCloseTo(0, 9);
        // spec/saturation-diff.md: tone-diff's lower bound (stage 5, delta 0.15) is far above the largest possible saturation shift
        const satDelta = PARAMS.satDelta[PARAMS.stageCount - 1];
        for (const kind of CVD_KINDS) {
            const tone = medDe(kind, (s) => [s.hue, s.sat, toneLight(s.light, 0.15, s.sign)]);
            const sat = medDe(kind, (s) => [s.hue, satShift(s.sat, satDelta, s.sign), s.light]);
            expect(tone, `${kind} tone 0.15`).toBeGreaterThan(10);
            expect(sat, `${kind} sat 0.175`).toBeGreaterThan(3.5);
            // the required "at least tone-diff's lower bound under every type" cannot be met within the shape saturation range
            expect(sat, `${kind} sat vs tone`).toBeLessThan(tone);
            expect(tone / sat, `${kind} gap`).toBeGreaterThan(2);
        }
        // the larger tone deltas of stages 3-4 are further above
        for (const kind of CVD_KINDS) {
            const tone = medDe(kind, (s) => [s.hue, s.sat, toneLight(s.light, 0.22, s.sign)]);
            expect(tone, `${kind} tone 0.22`).toBeGreaterThan(14);
        }
    });

    it('meets the cvd-check target (median >= 8, hard to see <= 25%) when the lightness shift is combined', () => {
        const rng2 = mulberry32(2);
        const between2 = (lo: number, hi: number) => lo + rng2() * (hi - lo);
        const combined = Array.from({ length: N }, () => ({
            hue: Math.floor(rng2() * 360),
            sat: between2(SAT.min, SAT.max),
            light: between2(PARAMS.shapeLight.min, PARAMS.shapeLight.max),
            satSign: rng2() < 0.5 ? -1 : 1,
            lightSign: rng2() < 0.5 ? -1 : 1,
        }));
        const satDelta = PARAMS.satDelta[PARAMS.stageCount - 1];
        const lightDelta = PARAMS.satLightDelta;
        for (const kind of CVD_KINDS) {
            const des = combined.map((s) =>
                deltaE2000(
                    hslToLab(s.hue, s.sat, s.light, kind),
                    hslToLab(s.hue, satShift(s.sat, satDelta, s.satSign), s.light + lightDelta * s.lightSign, kind),
                ),
            );
            const med = median(des);
            const hard = des.filter((v) => v < 5).length / des.length;
            expect(med, `${kind} combined median`).toBeGreaterThanOrEqual(8);
            expect(hard, `${kind} combined hard to see`).toBeLessThanOrEqual(0.25);
        }
    });

    it('shows the protanopia collapse around hue 329 degrees', () => {
        const atHue = (kind: CvdKind, hue: number) =>
            median(samples.map((s) => {
                const sat2 = satShift(s.sat, 0.175, s.sign);
                return deltaE2000(hslToLab(hue, s.sat, s.light, kind), hslToLab(hue, sat2, s.light, kind));
            }));
        expect(atHue('normal', 329)).toBeGreaterThan(3);
        expect(atHue('protan', 329)).toBeLessThan(1.5);
        expect(atHue('protan', 329)).toBeLessThan(atHue('normal', 329));
    });
});
