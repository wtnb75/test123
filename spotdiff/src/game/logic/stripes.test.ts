import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { hslToHex } from './color';
import { generateStage } from './generate';
import type { Shape } from './generate';
import { judgeClick } from './judge';
import type { Point } from './layout';
import { mulberry32, seedFor } from './random';
import { makeStageFor } from './set';
import { outlinePoints, ringInnerRadius } from './shapeGeometry';
import type { RotatableKind } from './shapeGeometry';
import { stripeBands, stripeLight } from './stripe';
import type { StripeDir } from './stripe';
import { drawShape } from '../scenes/draw';

const STAGES = [1, 2, 3, 4, 5];
const STRIPE_DATE = PARAMS.stripeFromDate;
const STRIPE_FROM_STAGE = PARAMS.stripeFromStage;
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const ALL_SHAPE_KINDS = ['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring'] as const;

/** 64-bit FNV-1a of a generated stage (same digest as rotate.test.ts / ring.test.ts). */
const digest = (value: unknown): string => {
    const s = JSON.stringify(value);
    let h = 0xcbf29ce484222325n;
    for (let i = 0; i < s.length; i++) {
        h ^= BigInt(s.charCodeAt(i));
        h = BigInt.asUintN(64, h * 0x100000001b3n);
    }
    return h.toString(16).padStart(16, '0');
};

/** Digests captured with the generator before the stripes were added. */
const LEGACY_DIGESTS: Record<string, string[]> = {
    '20261225-1': ['af5845b88f22dab4', '009af87ae53927fd', 'd2abb79e5df4db7d', 'abc6e853f29f8301', '399240b0f7122d3a'],
    '20261226-1': ['12afeac114a44f34', '7393c0c3128da649', '123b5355fd2c5034', '738f51bbbdd6dbae', '1ffe3c9c1fa7c2ec'],
    '20261227-1': ['a30c6bbd5ff5909b', 'a5ebf197e08584f1', 'e73bc8d9841baed2', '9cdbaa39b3eb5a72', 'a225736b5ad1ad72'],
    '20261228-1': ['d2a0adc4f747c2f0', 'e110932a99428802', 'ac6c699dc11be399', '6e88141da77c3ddf', '2c308b6cd1c5b1aa'],
    '20261229-1': ['7d8e59fc084f2c40', '258434a81c595d9b', '00bae99cacbab4c2', '027313aca2822952', '150ddb12d6a1b7b1'],
    '20261229-2': ['3fca8192cb3c98c8', 'fba5fe889c6f763d', '90a0069e5bc08c7b', '216fbd864636979f', 'd4c4bead26ccfa28'],
    '20261229-7': ['7fc0571794813a47', 'ef5cdd40cf1ca21b', 'a506cef2262e4279', '3da3ad4b47bbbae6', '5eaa07308922ae01'],
};

const hasStripes = (stage: { shapes: readonly Shape[] }): boolean => stage.shapes.some((sh) => sh.stripe !== undefined);

describe('stripe parameters', () => {
    it('starts stripes on 2026-12-30 from stage 3, with about a third striped and a half of those candidates direction diffs', () => {
        expect(PARAMS.stripeFromDate).toBe(20261230);
        expect(PARAMS.stripeFromStage).toBe(3);
        expect(PARAMS.stripeRatio).toBeCloseTo(1 / 3, 9);
        expect(PARAMS.stripeDirChance).toBeGreaterThanOrEqual(0.4);
        expect(PARAMS.stripeDirChance).toBeLessThanOrEqual(0.6);
        expect(PARAMS.stripePeriodRatio).toBeGreaterThan(0);
        expect(PARAMS.stripeLightDelta).toBeGreaterThanOrEqual(0.2);
    });
});

describe('stripes: older sets, motion mode and the demo', () => {
    it('keeps sets before stripeFromDate byte-for-byte identical and free of stripes', () => {
        for (const [key, digests] of Object.entries(LEGACY_DIGESTS)) {
            const [date, setNo] = key.split('-').map(Number);
            const make = makeStageFor(date, setNo);
            STAGES.forEach((stage, i) => {
                const s = make(stage);
                expect(digest(s), `${key} stage ${stage}`).toBe(digests[i]);
                expect(JSON.stringify(s)).not.toContain('"stripe"');
                expect(hasStripes(s), `${key} stage ${stage}`).toBe(false);
            });
        }
    });

    it('never uses stripes on the day before stripeFromDate, for any set or stage', () => {
        const before = STRIPE_DATE - 1;
        for (let setNo = 1; setNo <= 100; setNo++) {
            const make = makeStageFor(before, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                if (hasStripes(s)) expect.fail(`legacy date set ${setNo} stage ${stage} had stripes`);
                if (s.diffs.some((d) => d.kind === 'stripeDir')) expect.fail(`legacy date set ${setNo} stage ${stage} had stripeDir`);
            }
        }
    });

    it('leaves motion mode and the default generator free of stripes even on stripe dates', () => {
        for (let setNo = 1; setNo <= 80; setNo++) {
            const motion = makeStageFor(STRIPE_DATE, setNo, 'motion');
            for (const stage of STAGES) {
                if (hasStripes(motion(stage))) expect.fail(`motion set ${setNo} stage ${stage} had stripes`);
            }
        }
        for (const seed of SEEDS.slice(0, 60)) {
            for (const stage of STAGES) {
                expect(hasStripes(generateStage(stage, mulberry32(seed))), `stage ${stage} seed ${seed}`).toBe(false);
            }
        }
    });

    it('keeps stages 1-2 identical to the generator without stripes on stripe dates', () => {
        for (const setNo of [1, 2, 7, 42]) {
            const make = makeStageFor(STRIPE_DATE, setNo);
            for (const stage of [1, 2]) {
                // same flags as the set uses (rotate, background and ring are on for this date), only stripes off
                const legacy = generateStage(stage, mulberry32(seedFor(STRIPE_DATE, setNo, stage)), false, true, true, true, false);
                expect(make(stage), `set ${setNo} stage ${stage}`).toEqual(legacy);
                expect(hasStripes(make(stage))).toBe(false);
            }
        }
    });
});

describe('stripes: new still sets', () => {
    it('mixes stripes into stages 3-5 only from stripeFromDate on, about a third of the shapes in both directions', () => {
        let striped = 0;
        let total = 0;
        let h = 0;
        let v = 0;
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(STRIPE_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                const count = s.shapes.filter((sh) => sh.stripe !== undefined).length;
                if (stage < STRIPE_FROM_STAGE) {
                    expect(count, `set ${setNo} stage ${stage}`).toBe(0);
                    expect(s.diffs.some((d) => d.kind === 'stripeDir')).toBe(false);
                    continue;
                }
                striped += count;
                total += s.shapes.length;
                for (const sh of s.shapes) {
                    if (sh.stripe === 'h') h++;
                    if (sh.stripe === 'v') v++;
                }
            }
        }
        expect(striped).toBeGreaterThan(0);
        const ratio = striped / total;
        expect(ratio, `striped ratio ${(ratio * 100).toFixed(1)}%`).toBeGreaterThan(0.29);
        expect(ratio, `striped ratio ${(ratio * 100).toFixed(1)}%`).toBeLessThan(0.38);
        const directionRatio = h / (h + v);
        expect(directionRatio).toBeGreaterThan(0.44);
        expect(directionRatio).toBeLessThan(0.56);
    });

    it('changes only the stripe direction in a stripeDir difference and keeps every other field', () => {
        let count = 0;
        const dirs = new Set<string>();
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(STRIPE_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                for (const d of s.diffs) {
                    if (d.kind !== 'stripeDir') continue;
                    count++;
                    const left = s.left[d.index];
                    const right = s.right[d.index];
                    if (!left || !right) expect.fail(`stripeDir missing a side: set ${setNo} stage ${stage} #${d.index}`);
                    if (!left.stripe || !right.stripe) expect.fail(`stripeDir without stripes: set ${setNo} stage ${stage} #${d.index}`);
                    if (left.stripe === right.stripe) expect.fail(`stripeDir kept direction: set ${setNo} stage ${stage} #${d.index}`);
                    dirs.add(left.stripe);
                    dirs.add(right.stripe);
                    const rest = { ...right, stripe: left.stripe };
                    expect(rest).toEqual(left);
                    expect(Math.abs(d.x - left.x)).toBeLessThan(1e-9);
                    expect(Math.abs(d.y - left.y)).toBeLessThan(1e-9);
                    expect(d.r).toBeCloseTo(left.size + PARAMS.hitMargin, 9);
                }
            }
        }
        expect(count).toBeGreaterThan(0);
        expect([...dirs].sort()).toEqual(['h', 'v']);
    });

    it('keeps stripes unchanged on every other difference kind and leaves unstripped shapes unstripped', () => {
        for (let setNo = 1; setNo <= 80; setNo++) {
            const make = makeStageFor(STRIPE_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                if (stage < STRIPE_FROM_STAGE) continue;
                const kindByIndex = new Map(s.diffs.map((d) => [d.index, d.kind]));
                s.shapes.forEach((src, i) => {
                    if (src.stripe !== undefined && src.stripe !== 'h' && src.stripe !== 'v') {
                        expect.fail(`bad stripe ${src.stripe}: set ${setNo} stage ${stage} #${i}`);
                    }
                    const kind = kindByIndex.get(i);
                    if (kind === 'stripeDir') return;
                    if (s.left[i] && s.left[i]?.stripe !== src.stripe) {
                        expect.fail(`left stripes changed on ${kind}: set ${setNo} stage ${stage} #${i}`);
                    }
                    if (s.right[i] && s.right[i]?.stripe !== src.stripe) {
                        expect.fail(`right stripes changed on ${kind}: set ${setNo} stage ${stage} #${i}`);
                    }
                });
            }
        }
    });

    it('puts stripes on all seven shape kinds', () => {
        const stripedKinds = new Set<string>();
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(STRIPE_DATE, setNo);
            for (const stage of STAGES) {
                for (const sh of make(stage).shapes) {
                    if (sh.stripe !== undefined) stripedKinds.add(sh.kind);
                }
            }
        }
        expect([...stripedKinds].sort()).toEqual([...ALL_SHAPE_KINDS].sort());
    });

    it('shows every kind (stripeDir included) with shares between 8% and 25% over 300 sets of several dates and set ranges', () => {
        const corpora: [number, number][] = [
            [STRIPE_DATE, 1],
            [STRIPE_DATE, 301],
            [STRIPE_DATE + 1, 1],
            [STRIPE_DATE + 1, 301],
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
                        if (stage >= PARAMS.satFromStage) totalLater++;
                    }
                }
            }
            const expected = [
                'added',
                'background',
                'color',
                'missing',
                'move',
                'rotate',
                'shape',
                'size',
                'stripeDir',
                'tone',
            ];
            // the saturation difference joins on sets dated satFromDate and later (docs/spec/saturation-diff.md)
            if (date >= PARAMS.satFromDate) expected.push('sat');
            expect(Object.keys(counts).sort(), `date ${date} sets from ${firstSet}`).toEqual(expected.sort());
            for (const [kind, n] of Object.entries(counts)) {
                // the saturation kind only exists at stages 3-5, so its share is taken over those stages
                const share = kind === 'sat' ? n / totalLater : n / total;
                if (share < 0.08 || share > 0.25) {
                    expect.fail(`${kind} share ${(share * 100).toFixed(1)}% (date ${date} sets from ${firstSet})`);
                }
            }
        }
    });

    it('keeps every hit circle apart and reaches the stage count on stripe-enabled sets', () => {
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(STRIPE_DATE, setNo);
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
            const a = makeStageFor(STRIPE_DATE, 7)(stage);
            expect(makeStageFor(STRIPE_DATE, 7)(stage)).toEqual(a);
            expect(makeStageFor(STRIPE_DATE, 8)(stage)).not.toEqual(a);
            expect(makeStageFor(STRIPE_DATE + 1, 7)(stage)).not.toEqual(a);
        }
        const direct = generateStage(3, mulberry32(1), false, true, true, true, true);
        expect(direct).toEqual(generateStage(3, mulberry32(1), false, true, true, true, true));
        expect(generateStage(3, mulberry32(1), false, true, true, true, false)).toEqual(
            generateStage(3, mulberry32(1), false, true, true, true),
        );
        expect(direct).not.toEqual(generateStage(3, mulberry32(1), false, true, true, true, false));
    });
});

describe('stripe geometry and drawing', () => {
    it('keeps every stripe band polygon inside the 2 * size bounding square and differs between h and v', () => {
        const sizes = [PARAMS.shapeSizeMin, 32, 40, 48];
        for (const kind of ALL_SHAPE_KINDS) {
            for (const size of sizes) {
                const angles: (number | undefined)[] = kind === 'circle' || kind === 'ring' ? [undefined] : [undefined, 30, 45];
                for (const angle of angles) {
                    const h = stripeBands({ kind, size, angle, stripe: 'h' });
                    const v = stripeBands({ kind, size, angle, stripe: 'v' });
                    expect(h.length, `${kind} ${size} h`).toBeGreaterThan(0);
                    expect(v.length, `${kind} ${size} v`).toBeGreaterThan(0);
                    for (const poly of [...h, ...v]) {
                        expect(poly.length).toBeGreaterThanOrEqual(3);
                        for (const p of poly) {
                            const tag = `${kind} ${size} angle ${angle}`;
                            if (Math.abs(p.x) > size + 1e-9 || Math.abs(p.y) > size + 1e-9) {
                                expect.fail(`band point (${p.x}, ${p.y}) outside the square: ${tag}`);
                            }
                        }
                    }
                    expect(JSON.stringify(h), `${kind} ${size} ${angle}`).not.toBe(JSON.stringify(v));
                }
            }
        }
    });

    it('uses a darker stripe colour with at least 0.2 contrast at tone and colour difference lightnesses, never below 0', () => {
        for (const light of [0.2, 0.25, 0.3, PARAMS.shapeLight.min, 0.5, PARAMS.shapeLight.max, 0.7, 0.8]) {
            const s = stripeLight(light);
            expect(s).toBeCloseTo(Math.max(0, light - PARAMS.stripeLightDelta), 9);
            expect(Math.abs(light - s)).toBeGreaterThanOrEqual(0.2);
            expect(s).toBeGreaterThanOrEqual(0);
            expect(hslToHex(200, 0.7, s)).toBeGreaterThanOrEqual(0);
        }
    });

    it('draws the base shape and then the stripe bands with the stripe colour only when striped', () => {
        const calls: unknown[][] = [];
        const g = {
            fillStyle: (...a: unknown[]) => calls.push(['fillStyle', ...a]),
            lineStyle: (...a: unknown[]) => calls.push(['lineStyle', ...a]),
            fillCircle: (...a: unknown[]) => calls.push(['fillCircle', ...a]),
            beginPath: () => calls.push(['beginPath']),
            moveTo: (...a: unknown[]) => calls.push(['moveTo', ...a]),
            lineTo: (...a: unknown[]) => calls.push(['lineTo', ...a]),
            closePath: () => calls.push(['closePath']),
            fillPath: () => calls.push(['fillPath']),
        };
        const f = { x: 10, y: 20, scale: 1.75 };
        const plain: Shape = { kind: 'circle', x: 100, y: 120, size: 40, hue: 200, sat: 0.7, light: 0.5 };
        drawShape(g as unknown as Parameters<typeof drawShape>[0], plain, f);
        expect(calls.some((c) => c[0] === 'fillPath')).toBe(false);
        expect(calls.filter((c) => c[0] === 'fillCircle')).toHaveLength(1);

        calls.length = 0;
        const striped: Shape = { ...plain, stripe: 'h' };
        drawShape(g as unknown as Parameters<typeof drawShape>[0], striped, f);
        expect(calls.filter((c) => c[0] === 'fillCircle')).toHaveLength(1);
        const fills = calls.filter((c) => c[0] === 'fillStyle');
        expect(fills[0][1]).toBe(hslToHex(striped.hue, striped.sat, striped.light));
        expect(fills[1][1]).toBe(hslToHex(striped.hue, striped.sat, stripeLight(striped.light)));
        const paths = calls.filter((c) => c[0] === 'fillPath').length;
        expect(paths).toBe(stripeBands({ kind: 'circle', size: striped.size, stripe: 'h' }).length);
    });
});

/** Points of a simple polygon contain (x, y): ray casting (works for the concave star and cross too). */
const inPolygon = (points: readonly Point[], x: number, y: number): boolean => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i];
        const b = points[j];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
};

const insideShape = (sh: Shape, x: number, y: number): boolean => {
    const dx = x - sh.x;
    const dy = y - sh.y;
    const d = Math.hypot(dx, dy);
    if (sh.kind === 'circle') return d <= sh.size;
    if (sh.kind === 'ring') return d <= sh.size && d >= ringInnerRadius(sh.size);
    if (sh.kind === 'rect') return Math.abs(dx) <= sh.size && Math.abs(dy) <= sh.size;
    return inPolygon(outlinePoints(sh.kind as RotatableKind, sh.size), dx, dy);
};

const inStripe = (x: number, y: number, size: number, dir: StripeDir): boolean => {
    const u = dir === 'h' ? y : x;
    const p = size * PARAMS.stripePeriodRatio;
    return Math.abs(u - Math.round(u / p) * p) <= p * 0.25;
};

describe('stripes: visibility at 375x550 and hit circle', () => {
    it('makes the two stripe directions differ over enough pixels and both shapes tappable at their hit circle', () => {
        const onScreen = Math.min(375 / PARAMS.portrait.width, 550 / PARAMS.portrait.height) * PARAMS.portraitPanelScale;
        const step = 0.5 / onScreen;
        const ratios: number[] = [];
        for (let setNo = 1; setNo <= 80; setNo++) {
            const make = makeStageFor(STRIPE_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                s.diffs.forEach((d, i) => {
                    if (d.kind !== 'stripeDir') return;
                    const left = s.left[d.index] as Shape;
                    const right = s.right[d.index] as Shape;
                    const n = Math.ceil(left.size / step);
                    let differ = 0;
                    let total = 0;
                    for (let iy = -n; iy <= n; iy++) {
                        for (let ix = -n; ix <= n; ix++) {
                            const x = left.x + ix * step;
                            const y = left.y + iy * step;
                            if (!insideShape(left, x, y)) continue;
                            total++;
                            const a = inStripe(x - left.x, y - left.y, left.size, left.stripe as StripeDir);
                            const b = inStripe(x - right.x, y - right.y, right.size, right.stripe as StripeDir);
                            if (a !== b) differ++;
                        }
                    }
                    expect(total, `empty shape: set ${setNo} stage ${stage} #${i}`).toBeGreaterThan(0);
                    const ratio = differ / total;
                    ratios.push(ratio);
                    if (ratio <= 0.1) expect.fail(`too faint stripe direction: set ${setNo} stage ${stage} #${i} ${(ratio * 100).toFixed(1)}%`);
                    expect(judgeClick(s.diffs, new Set(), d.x, d.y)).toBe(i);
                });
            }
        }
        expect(ratios.length).toBeGreaterThan(50);
        ratios.sort((a, b) => a - b);
        expect(ratios[0]).toBeGreaterThan(0.1);
    });
});
