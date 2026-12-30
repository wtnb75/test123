import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { hslToHex } from './color';
import { diffKindsAt, generateStage, shiftLight, shiftSat } from './generate';
import type { Shape, Stage } from './generate';
import { judgeClick } from './judge';
import { mulberry32, seedFor } from './random';
import { makeStageFor } from './set';

const STAGES = [1, 2, 3, 4, 5];
const SAT_DATE = PARAMS.satFromDate;
const SAT_FROM_STAGE = PARAMS.satFromStage;
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const SAT = PARAMS.shapeSat;
const EPS = 1e-9;

/** Same flags as a still set of `SAT_DATE` and later (rotate, background, ring, stripe are all on by then). */
const stillAt = (date: number, setNo: number, sat: boolean) => (stage: number): Stage =>
    generateStage(stage, mulberry32(seedFor(date, setNo, stage)), false, true, true, true, true, sat);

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

    it('keeps stages 1-2 of satFromDate identical to the generator without saturation', () => {
        for (const setNo of [1, 2, 7, 42]) {
            const make = makeStageFor(SAT_DATE, setNo);
            for (const stage of [1, 2]) {
                expect(make(stage), `set ${setNo} stage ${stage}`).toEqual(stillAt(SAT_DATE, setNo, false)(stage));
                expect(make(stage).diffs.some((d) => d.kind === 'sat')).toBe(false);
            }
        }
    });

    it('never uses the saturation difference in motion mode or the default generator', () => {
        for (let setNo = 1; setNo <= 40; setNo++) {
            for (const stage of STAGES) {
                const m = makeStageFor(SAT_DATE, setNo, 'motion')(stage);
                if (m.diffs.some((d) => d.kind === 'sat')) expect.fail(`motion set ${setNo} stage ${stage} had sat`);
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
        for (const date of [SAT_DATE, 20270101]) {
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

// --- colour difference under normal vision and P / D / T simulations (Machado 2009, severity 1.0) ---

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const CVD: Record<string, number[][]> = {
    normal: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
    ],
    protan: [
        [0.152286, 1.052583, -0.204868],
        [0.114503, 0.786281, 0.099216],
        [-0.003882, -0.048116, 1.051998],
    ],
    deutan: [
        [0.367322, 0.860646, -0.227968],
        [0.280085, 0.672501, 0.047413],
        [-0.011820, 0.042940, 0.968881],
    ],
    tritan: [
        [1.255528, -0.076749, -0.178779],
        [-0.078411, 0.930809, 0.147602],
        [0.004733, 0.691367, 0.303900],
    ],
};
const WHITE = [0.95047, 1.0, 1.08883];
const fLab = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);

const hslToLab = (h: number, s: number, l: number, kind: string): [number, number, number] => {
    const hex = hslToHex(h, s, l);
    const rgb = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => srgbToLinear(v / 255));
    const m = CVD[kind];
    const lin = [0, 1, 2].map((i) => Math.min(1, Math.max(0, m[i][0] * rgb[0] + m[i][1] * rgb[1] + m[i][2] * rgb[2])));
    const xyz = [
        0.4124564 * lin[0] + 0.3575761 * lin[1] + 0.1804375 * lin[2],
        0.2126729 * lin[0] + 0.7151522 * lin[1] + 0.072175 * lin[2],
        0.0193339 * lin[0] + 0.119192 * lin[1] + 0.9503041 * lin[2],
    ];
    const fx = fLab(xyz[0] / WHITE[0]);
    const fy = fLab(xyz[1] / WHITE[1]);
    const fz = fLab(xyz[2] / WHITE[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};

/** CIEDE2000 between two CIELAB colours. */
const de2000 = (lab1: readonly number[], lab2: readonly number[]): number => {
    const [L1, a1, b1] = lab1;
    const [L2, a2, b2] = lab2;
    const rad = Math.PI / 180;
    const C1 = Math.hypot(a1, b1);
    const C2 = Math.hypot(a2, b2);
    const Cbar = (C1 + C2) / 2;
    const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
    const a1p = (1 + G) * a1;
    const a2p = (1 + G) * a2;
    const C1p = Math.hypot(a1p, b1);
    const C2p = Math.hypot(a2p, b2);
    const h1p = C1p === 0 ? 0 : (Math.atan2(b1, a1p) / rad + 360) % 360;
    const h2p = C2p === 0 ? 0 : (Math.atan2(b2, a2p) / rad + 360) % 360;
    const dLp = L2 - L1;
    const dCp = C2p - C1p;
    let dhp = 0;
    if (C1p * C2p !== 0) {
        dhp = h2p - h1p;
        if (dhp > 180) dhp -= 360;
        else if (dhp < -180) dhp += 360;
    }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
    const Lbarp = (L1 + L2) / 2;
    const Cbarp = (C1p + C2p) / 2;
    let hbarp = h1p + h2p;
    if (C1p * C2p !== 0) {
        if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2;
        else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2;
        else hbarp = (h1p + h2p - 360) / 2;
    }
    const T =
        1 -
        0.17 * Math.cos((hbarp - 30) * rad) +
        0.24 * Math.cos(2 * hbarp * rad) +
        0.32 * Math.cos((3 * hbarp + 6) * rad) -
        0.2 * Math.cos((4 * hbarp - 63) * rad);
    const dTheta = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
    const Rc = 2 * Math.sqrt(Cbarp ** 7 / (Cbarp ** 7 + 25 ** 7));
    const Sl = 1 + (0.015 * (Lbarp - 50) ** 2) / Math.sqrt(20 + (Lbarp - 50) ** 2);
    const Sc = 1 + 0.045 * Cbarp;
    const Sh = 1 + 0.015 * Cbarp * T;
    const Rt = -Math.sin(2 * dTheta * rad) * Rc;
    return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
};

const median = (values: number[]): number => {
    const s = [...values].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
};

const KINDS = ['normal', 'protan', 'deutan', 'tritan'];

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
    const medDe = (kind: string, make: (s: (typeof samples)[number]) => [number, number, number]) =>
        median(samples.map((s) => {
            const [h, sat, light] = make(s);
            return de2000(hslToLab(s.hue, s.sat, s.light, kind), hslToLab(h, sat, light, kind));
        }));

    it('measures CIEDE2000 of zero for identical colours and reproduces the documented values', () => {
        expect(de2000(hslToLab(120, 0.7, 0.5, 'normal'), hslToLab(120, 0.7, 0.5, 'normal'))).toBeCloseTo(0, 9);
        // spec/saturation-diff.md: tone-diff's lower bound (stage 5, delta 0.15) is far above the largest possible saturation shift
        const satDelta = PARAMS.satDelta[PARAMS.stageCount - 1];
        for (const kind of KINDS) {
            const tone = medDe(kind, (s) => [s.hue, s.sat, toneLight(s.light, 0.15, s.sign)]);
            const sat = medDe(kind, (s) => [s.hue, satShift(s.sat, satDelta, s.sign), s.light]);
            expect(tone, `${kind} tone 0.15`).toBeGreaterThan(10);
            expect(sat, `${kind} sat 0.175`).toBeGreaterThan(3.5);
            // the required "at least tone-diff's lower bound under every type" cannot be met within the shape saturation range
            expect(sat, `${kind} sat vs tone`).toBeLessThan(tone);
            expect(tone / sat, `${kind} gap`).toBeGreaterThan(2);
        }
        // the larger tone deltas of stages 3-4 are further above
        for (const kind of KINDS) {
            const tone = medDe(kind, (s) => [s.hue, s.sat, toneLight(s.light, 0.22, s.sign)]);
            expect(tone, `${kind} tone 0.22`).toBeGreaterThan(14);
        }
    });

    it('shows the protanopia collapse around hue 329 degrees', () => {
        const atHue = (kind: string, hue: number) =>
            median(samples.map((s) => {
                const sat2 = satShift(s.sat, 0.175, s.sign);
                return de2000(hslToLab(hue, s.sat, s.light, kind), hslToLab(hue, sat2, s.light, kind));
            }));
        expect(atHue('normal', 329)).toBeGreaterThan(3);
        expect(atHue('protan', 329)).toBeLessThan(1.5);
        expect(atHue('protan', 329)).toBeLessThan(atHue('normal', 329));
    });
});
