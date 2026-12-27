import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { generateStage, SHAPE_KIND_ORDER, kindsAt } from './generate';
import type { Shape } from './generate';
import { judgeClick } from './judge';
import { mulberry32 } from './random';
import { Run } from './run';
import { makeStageFor } from './set';
import { ringInnerRadius } from './shapeGeometry';
import { drawShape } from '../scenes/draw';

const STAGES = [1, 2, 3, 4, 5];
const RING_DATE = PARAMS.ringFromDate;
const RING_FROM_STAGE = PARAMS.ringFromStage;
const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);

/** 64-bit FNV-1a of a generated stage (same digest as rotate.test.ts / background.test.ts). */
const digest = (value: unknown): string => {
    const s = JSON.stringify(value);
    let h = 0xcbf29ce484222325n;
    for (let i = 0; i < s.length; i++) {
        h ^= BigInt(s.charCodeAt(i));
        h = BigInt.asUintN(64, h * 0x100000001b3n);
    }
    return h.toString(16).padStart(16, '0');
};

/** Digests captured with the generator before the ring shape was added. */
const LEGACY_DIGESTS: Record<string, string[]> = {
    '20261227-1': ['a30c6bbd5ff5909b', 'a5ebf197e08584f1', 'e73bc8d9841baed2', '9cdbaa39b3eb5a72', 'a225736b5ad1ad72'],
    '20261227-2': ['f5a3317a421da405', '96f323bdcd936009', 'eeed3564a00ed987', '0ca8ddf342d81f1e', 'b8c6e58d578c0de8'],
    '20261227-7': ['3f457aaa0a09b3a1', '571574663841d6d4', '7a2d493a6e571580', '8611e73288f09e20', '6a171c4e8fbc5d77'],
    '20261228-1': ['d2a0adc4f747c2f0', 'e110932a99428802', 'ac6c699dc11be399', '6e88141da77c3ddf', '2c308b6cd1c5b1aa'],
    '20261228-2': ['64c834df84a03545', '2b6dcd2dbe87bcf9', 'e4ab0248f08f6f79', '7ada8a66560d51b6', '15b781b43cbfac7d'],
    '20261228-7': ['c0e5f209cadb65ee', 'ffb09827049cb1f8', '66ffee2522089528', '590b3a20942bc873', 'e677a9c8aebc07ad'],
};

const hasRing = (stage: { shapes: readonly Shape[] }): boolean => stage.shapes.some((sh) => sh.kind === 'ring');

describe('ring parameters and kinds', () => {
    it('starts rings on a date after the implementation day and from stage 3, with a visible band ratio', () => {
        expect(PARAMS.ringFromDate).toBe(20261229);
        expect(PARAMS.ringFromStage).toBe(3);
        expect(PARAMS.ringThicknessRatio).toBe(0.3);
    });

    it('adds ring as the seventh kind of the order, only from ringFromStage when the ring flag is set', () => {
        expect([...SHAPE_KIND_ORDER]).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring']);
        expect([...kindsAt(0, true)]).toEqual(['circle', 'rect', 'triangle']);
        expect([...kindsAt(1, true)]).toEqual(['circle', 'rect', 'triangle', 'star']);
        expect([...kindsAt(2, true)]).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'ring']);
        expect([...kindsAt(3, true)]).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring']);
        expect([...kindsAt(4, true)]).toEqual(['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring']);
    });
});

describe('ring: older sets, motion mode and the demo', () => {
    it('keeps sets before ringFromDate byte-for-byte identical and free of rings', () => {
        for (const [key, digests] of Object.entries(LEGACY_DIGESTS)) {
            const [date, setNo] = key.split('-').map(Number);
            const make = makeStageFor(date, setNo);
            STAGES.forEach((stage, i) => {
                const s = make(stage);
                expect(digest(s), `${key} stage ${stage}`).toBe(digests[i]);
                expect(JSON.stringify(s)).not.toContain('"ring"');
                expect(hasRing(s), `${key} stage ${stage}`).toBe(false);
            });
        }
    });

    it('never uses rings on the day before ringFromDate, for any set or stage', () => {
        const before = RING_DATE - 1;
        for (let setNo = 1; setNo <= 100; setNo++) {
            const make = makeStageFor(before, setNo);
            for (const stage of STAGES) {
                if (hasRing(make(stage))) expect.fail(`set ${setNo} stage ${stage} had a ring`);
            }
        }
    });

    it('leaves motion mode, the default generator and the Title demo free of rings even on ring dates', () => {
        for (let setNo = 1; setNo <= 80; setNo++) {
            const motion = makeStageFor(RING_DATE, setNo, 'motion');
            const still = makeStageFor(RING_DATE, setNo);
            for (const stage of STAGES) {
                if (hasRing(motion(stage))) expect.fail(`motion set ${setNo} stage ${stage} had a ring`);
                if (stage < RING_FROM_STAGE && hasRing(still(stage))) expect.fail(`still set ${setNo} stage ${stage} had a ring`);
            }
        }
        for (const seed of SEEDS.slice(0, 40)) {
            for (const stage of STAGES) {
                expect(hasRing(generateStage(stage, mulberry32(seed))), `stage ${stage} seed ${seed}`).toBe(false);
                expect(hasRing(generateStage(stage, mulberry32(seed), true)), `motion stage ${stage} seed ${seed}`).toBe(false);
            }
        }
    });
});

describe('ring: new still sets', () => {
    it('mixes rings into stages 3-5 only from ringFromDate on', () => {
        const seen = new Map<number, number>(STAGES.map((st) => [st, 0]));
        for (let setNo = 1; setNo <= SEEDS.length; setNo++) {
            const make = makeStageFor(RING_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                const count = s.shapes.filter((sh) => sh.kind === 'ring').length;
                seen.set(stage, (seen.get(stage) ?? 0) + count);
            }
        }
        for (const stage of STAGES) {
            if (stage < RING_FROM_STAGE) expect(seen.get(stage), `stage ${stage}`).toBe(0);
            else expect(seen.get(stage), `stage ${stage}`).toBeGreaterThan(0);
        }
    });

    it('draws every kind of stages 3-5 about equally often, ring included', () => {
        const allowed: Record<number, string[]> = {
            3: ['circle', 'rect', 'triangle', 'star', 'cross', 'ring'],
            4: ['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring'],
            5: ['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring'],
        };
        for (const stage of [3, 4, 5]) {
            const counts = new Map<string, number>();
            let total = 0;
            for (let setNo = 1; setNo <= SEEDS.length; setNo++) {
                for (const sh of makeStageFor(RING_DATE, setNo)(stage).shapes) {
                    counts.set(sh.kind, (counts.get(sh.kind) ?? 0) + 1);
                    total++;
                }
            }
            const even = 1 / allowed[stage].length;
            for (const kind of allowed[stage]) {
                const share = (counts.get(kind) ?? 0) / total;
                if (Math.abs(share - even) > 0.05) expect.fail(`stage ${stage} ${kind} share ${(share * 100).toFixed(1)}%`);
            }
        }
    });

    it('is deterministic for the same (date, set, stage) and differs for another set or date', () => {
        for (const stage of STAGES) {
            const a = makeStageFor(RING_DATE, 7)(stage);
            expect(makeStageFor(RING_DATE, 7)(stage)).toEqual(a);
            expect(makeStageFor(RING_DATE, 8)(stage)).not.toEqual(a);
            expect(makeStageFor(RING_DATE + 1, 7)(stage)).not.toEqual(a);
        }
        const direct = generateStage(3, mulberry32(1), false, true, false, true);
        expect(direct).toEqual(generateStage(3, mulberry32(1), false, true, false, true));
        expect(generateStage(3, mulberry32(1), false, true, false)).toEqual(generateStage(3, mulberry32(1), false, true));
    });

    it('never gives a ring shape the rotate difference and keeps rings free of angles', () => {
        let ringDiffs = 0;
        let rotateDiffs = 0;
        for (let setNo = 1; setNo <= SEEDS.length; setNo++) {
            const make = makeStageFor(RING_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                const byIndex = new Map(s.diffs.map((d) => [d.index, d]));
                s.shapes.forEach((l, i) => {
                    if (l.kind !== 'ring') return;
                    if (s.left[i]?.angle !== undefined || s.right[i]?.angle !== undefined) {
                        expect.fail(`ring has an angle: set ${setNo} stage ${stage} #${i}`);
                    }
                    const d = byIndex.get(i);
                    if (!d) return;
                    ringDiffs++;
                    if (d.kind === 'rotate') expect.fail(`ring chose rotate: set ${setNo} stage ${stage} #${i}`);
                    if (d.kind === 'shape') {
                        if (s.right[i]?.kind === 'ring') expect.fail(`shape diff kept ring: set ${setNo} stage ${stage} #${i}`);
                    }
                });
                for (const d of s.diffs) {
                    if (d.kind !== 'rotate') continue;
                    rotateDiffs++;
                    if (s.shapes[d.index].kind === 'ring') expect.fail(`rotate on ring: set ${setNo} stage ${stage}`);
                    if (s.shapes[d.index].kind === 'circle') expect.fail(`rotate on circle: set ${setNo} stage ${stage}`);
                    if (!s.right[d.index]?.angle) expect.fail(`rotate without angle: set ${setNo} stage ${stage}`);
                }
            }
        }
        expect(ringDiffs).toBeGreaterThan(0);
        expect(rotateDiffs).toBeGreaterThan(0);
    });

    it('treats rings like other kinds in shape differences and reaches every ordered pair of stage kinds', () => {
        const allowed: Record<number, string[]> = {
            3: ['circle', 'rect', 'triangle', 'star', 'cross', 'ring'],
            4: ['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring'],
            5: ['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring'],
        };
        const swaps: Record<number, Set<string>> = { 3: new Set(), 4: new Set(), 5: new Set() };
        for (let setNo = 1; setNo <= 300; setNo++) {
            for (const stage of [3, 4, 5]) {
                const s = makeStageFor(RING_DATE, setNo)(stage);
                for (const d of s.diffs) {
                    if (d.kind !== 'shape') continue;
                    const l = s.left[d.index] as Shape;
                    const r = s.right[d.index] as Shape;
                    if (!allowed[stage].includes(l.kind) || !allowed[stage].includes(r.kind)) {
                        expect.fail(`shape diff outside stage kinds: set ${setNo} stage ${stage} ${l.kind}->${r.kind}`);
                    }
                    if (l.kind === r.kind) expect.fail(`shape diff kept kind: set ${setNo} stage ${stage} ${l.kind}`);
                    swaps[stage].add(`${l.kind}->${r.kind}`);
                }
            }
        }
        for (const stage of [3, 4, 5]) {
            const all = new Set<string>();
            for (const from of allowed[stage]) {
                for (const to of allowed[stage]) {
                    if (from !== to) all.add(`${from}->${to}`);
                }
            }
            expect([...swaps[stage]].sort(), `stage ${stage} ordered pairs`).toEqual([...all].sort());
        }
    });

    it('keeps every hit circle apart and reaches the stage count on ring-enabled sets', () => {
        for (let setNo = 1; setNo <= 80; setNo++) {
            const make = makeStageFor(RING_DATE, setNo);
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
});

describe('ring: geometry and hit circle', () => {
    it('fits the ring band inside the 2 * size bounding square and keeps a non-empty hole', () => {
        const sizes = [PARAMS.shapeSizeMin, 25, 32, 36, 40, 44, 48];
        for (const size of sizes) {
            const inner = ringInnerRadius(size);
            expect(inner).toBeGreaterThan(0);
            expect(inner).toBeLessThan(size);
            expect(inner).toBeCloseTo(size * (1 - PARAMS.ringThicknessRatio), 9);
        }
        // at the smallest portrait phone the band is still a few CSS px thick
        const onScreen = Math.min(375 / PARAMS.portrait.width, 550 / PARAMS.portrait.height) * PARAMS.portraitPanelScale;
        expect(PARAMS.shapeSizeMin * PARAMS.ringThicknessRatio * onScreen).toBeGreaterThan(3);
    });

    it('draws the ring as a stroke band with outer radius size and thickness size * ratio', () => {
        const calls: unknown[][] = [];
        const g = {
            fillStyle: (...a: unknown[]) => calls.push(['fillStyle', ...a]),
            lineStyle: (...a: unknown[]) => calls.push(['lineStyle', ...a]),
            strokeCircle: (...a: unknown[]) => calls.push(['strokeCircle', ...a]),
        };
        const s: Shape = { kind: 'ring', x: 100, y: 120, size: 40, hue: 200, sat: 0.7, light: 0.5 };
        const f = { x: 10, y: 20, scale: 1.75 };
        drawShape(g as unknown as Parameters<typeof drawShape>[0], s, f);
        const line = calls.find((c) => c[0] === 'lineStyle');
        const circle = calls.find((c) => c[0] === 'strokeCircle');
        const r = s.size * f.scale;
        const thickness = r * PARAMS.ringThicknessRatio;
        expect(line).toBeDefined();
        expect(circle).toBeDefined();
        expect(line?.[1]).toBeCloseTo(thickness, 9);
        expect(circle?.[1]).toBeCloseTo(f.x + s.x * f.scale, 9);
        expect(circle?.[2]).toBeCloseTo(f.y + s.y * f.scale, 9);
        expect(circle?.[3]).toBeCloseTo(r - thickness / 2, 9);
        // inner edge stays positive and outer edge equals the bounding radius `r`
        expect((circle?.[3] as number) - thickness / 2).toBeCloseTo(ringInnerRadius(s.size) * f.scale, 9);
        expect((circle?.[3] as number) + thickness / 2).toBeCloseTo(r, 9);
        expect(calls.some((c) => c[0] === 'fillCircle')).toBe(false);
    });

    it('counts a tap on the hole centre of a ring difference as a hit in both pictures', () => {
        let checked = 0;
        for (let setNo = 1; setNo <= SEEDS.length && checked < 30; setNo++) {
            const make = makeStageFor(RING_DATE, setNo);
            for (const stage of [3, 4, 5]) {
                const s = make(stage);
                s.diffs.forEach((d, i) => {
                    if (checked >= 30 || d.index < 0) return;
                    const src = s.shapes[d.index];
                    const left = s.left[d.index];
                    const right = s.right[d.index];
                    const ringShape = [left, right, src].find((sh): sh is Shape => !!sh && sh.kind === 'ring');
                    if (!ringShape) return;
                    const tag = `set ${setNo} stage ${stage} #${i} (${d.kind})`;
                    expect(judgeClick(s.diffs, new Set(), ringShape.x, ringShape.y), tag).toBe(i);
                    expect(judgeClick(s.diffs, new Set([i]), ringShape.x, ringShape.y), tag).not.toBe(i);
                    for (const panel of [0, 1] as const) {
                        const run = new Run({ date: RING_DATE, setNo, makeStage: () => s });
                        expect(run.click(ringShape.x, ringShape.y, panel), `${tag} panel ${panel}`).toBe('hit');
                        expect(run.found.has(i), `${tag} panel ${panel}`).toBe(true);
                        expect(run.lastHit, `${tag} panel ${panel}`).toBe(i);
                    }
                    checked++;
                });
            }
        }
        expect(checked).toBeGreaterThan(0);
    });
});
