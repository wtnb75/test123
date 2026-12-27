import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { generateStage } from './generate';
import type { Shape } from './generate';
import { judgeClick } from './judge';
import { mulberry32 } from './random';
import { Run } from './run';
import { makeStageFor } from './set';
import { outlinePoints, polygonPoints, ringInnerRadius } from './shapeGeometry';

const STAGES = [1, 2, 3, 4, 5];
const BG_DATE = PARAMS.bgDiffFromDate;
const BG_FROM_STAGE = PARAMS.bgDiffFromStage;
const PS = PARAMS.panelSize;

/** Independent oracle: whether the upright shape covers a panel-local point. */
const inPolygon = (points: readonly { x: number; y: number }[], x: number, y: number): boolean => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i];
        const b = points[j];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
};
const covered = (s: Shape, x: number, y: number): boolean => {
    const dx = x - s.x;
    const dy = y - s.y;
    if (s.kind === 'circle') return dx * dx + dy * dy <= s.size * s.size;
    if (s.kind === 'ring') {
        const d2 = dx * dx + dy * dy;
        const inner = ringInnerRadius(s.size);
        return d2 <= s.size * s.size && d2 >= inner * inner;
    }
    const pts = s.kind === 'rect' || s.kind === 'triangle' ? outlinePoints(s.kind, s.size) : polygonPoints(s.kind, s.size);
    return inPolygon(pts, dx, dy);
};

/** 64-bit FNV-1a of a generated stage, as rotate.test.ts pins the older sets. */
const digest = (value: unknown): string => {
    const s = JSON.stringify(value);
    let h = 0xcbf29ce484222325n;
    for (let i = 0; i < s.length; i++) {
        h ^= BigInt(s.charCodeAt(i));
        h = BigInt.asUintN(64, h * 0x100000001b3n);
    }
    return h.toString(16).padStart(16, '0');
};
const DIGESTS_20261226: Record<number, string[]> = {
    1: ['12afeac114a44f34', '7393c0c3128da649', '123b5355fd2c5034', '738f51bbbdd6dbae', '1ffe3c9c1fa7c2ec'],
    2: ['f4b46a6713ab114a', '324a7184ee068dcc', '9335ac153627bc19', '1b6d16b01529ac67', 'cd5ab80ed4d20409'],
};

describe('background difference parameters', () => {
    it('starts on 2026-12-27 and stage 3', () => {
        expect(PARAMS.bgDiffFromDate).toBe(20261227);
        expect(PARAMS.bgDiffFromStage).toBe(3);
    });
});

describe('background difference: older sets, early stages and motion mode', () => {
    it('keeps the 2026-12-26 still sets byte-for-byte identical and free of background differences', () => {
        for (const [setNo, digests] of Object.entries(DIGESTS_20261226)) {
            const make = makeStageFor(20261226, Number(setNo));
            STAGES.forEach((stage, i) => {
                const s = make(stage);
                expect(digest(s), `20261226-${setNo} stage ${stage}`).toBe(digests[i]);
                expect(s.diffs.some((d) => d.kind === 'background')).toBe(false);
                expect(s.bgDiffDot).toBeUndefined();
            });
        }
    });

    it('never adds a background difference before bgDiffFromDate, before bgDiffFromStage, or in motion mode', () => {
        for (let setNo = 1; setNo <= 100; setNo++) {
            const legacy = makeStageFor(BG_DATE - 1, setNo);
            const still = makeStageFor(BG_DATE, setNo);
            const motion = makeStageFor(BG_DATE, setNo, 'motion');
            for (const stage of STAGES) {
                for (const [label, s] of [['legacy', legacy(stage)], ['motion', motion(stage)]] as const) {
                    if (s.diffs.some((d) => d.kind === 'background')) expect.fail(`${label}: set ${setNo} stage ${stage}`);
                    if (s.bgDiffDot !== undefined) expect.fail(`${label}: set ${setNo} stage ${stage} has bgDiffDot`);
                }
                if (stage < BG_FROM_STAGE) {
                    const s = still(stage);
                    if (s.diffs.some((d) => d.kind === 'background')) expect.fail(`early stage: set ${setNo} stage ${stage}`);
                    if (s.bgDiffDot !== undefined) expect.fail(`early stage: set ${setNo} stage ${stage} has bgDiffDot`);
                }
            }
        }
    });
});

describe('background difference: generation', () => {
    it('is deterministic for the same (date, set, stage) and changes with another set or date', () => {
        for (const stage of STAGES) {
            const a = makeStageFor(BG_DATE, 7)(stage);
            expect(makeStageFor(BG_DATE, 7)(stage)).toEqual(a);
            expect(makeStageFor(BG_DATE, 8)(stage)).not.toEqual(a);
            expect(makeStageFor(BG_DATE + 1, 7)(stage)).not.toEqual(a);
        }
        const direct = generateStage(3, mulberry32(1), false, true, true);
        expect(direct).toEqual(generateStage(3, mulberry32(1), false, true, true));
        expect(generateStage(3, mulberry32(1), false, true, false)).toEqual(generateStage(3, mulberry32(1), false, true));
        let sawDifference = false;
        for (let seed = 1; seed <= 20 && !sawDifference; seed++) {
            const on = generateStage(3, mulberry32(seed), false, false, true);
            if (!on.diffs.some((d) => d.kind === 'background')) continue;
            const off = generateStage(3, mulberry32(seed), false, false, false);
            expect(off.diffs.some((d) => d.kind === 'background')).toBe(false);
            sawDifference = true;
        }
        expect(sawDifference).toBe(true);
    });

    it('hides at most one decoration circle per stage, only from bgDiffFromStage, keeping the difference total', () => {
        const seen = new Map<number, number>(STAGES.map((st) => [st, 0]));
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(BG_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                const tag = `set ${setNo} stage ${stage}`;
                expect(s.diffs.length, tag).toBe(PARAMS.diffCounts[stage - 1]);
                const bg = s.diffs.filter((d) => d.kind === 'background');
                expect(bg.length, tag).toBeLessThanOrEqual(1);
                if (stage < BG_FROM_STAGE) expect(bg.length, tag).toBe(0);
                if (bg.length === 0) {
                    expect(s.bgDiffDot, tag).toBeUndefined();
                } else {
                    seen.set(stage, (seen.get(stage) ?? 0) + 1);
                    const d = bg[0];
                    expect(s.diffs[s.diffs.length - 1], tag).toBe(d);
                    expect(d.index, tag).toBeLessThan(0);
                    const dotIndex = -d.index - 1;
                    expect(s.bgDiffDot, tag).toBe(dotIndex);
                    const dot = s.dots[dotIndex];
                    expect(dot, tag).toBeDefined();
                    expect(d.x, tag).toBe(dot.x);
                    expect(d.y, tag).toBe(dot.y);
                    expect(d.r, tag).toBe(dot.r + PARAMS.hitMargin);
                }
                for (const d of s.diffs) {
                    if (d.kind === 'background') continue;
                    expect(d.index, tag).toBeGreaterThanOrEqual(0);
                    expect(d.index, tag).toBeLessThan(s.shapes.length);
                }
                expect(new Set(s.diffs.map((d) => d.index)).size, tag).toBe(s.diffs.length);
            }
        }
        for (const stage of STAGES) {
            if (stage < BG_FROM_STAGE) expect(seen.get(stage), `stage ${stage}`).toBe(0);
            else expect(seen.get(stage), `stage ${stage}`).toBeGreaterThan(0);
        }
    });

    it('keeps the background dot clear of every shape, rings included, on ring dates', () => {
        const ringDate = PARAMS.ringFromDate;
        let checked = 0;
        let ringChecks = 0;
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(ringDate, setNo);
            for (const stage of STAGES.slice(BG_FROM_STAGE - 1)) {
                const s = make(stage);
                const tag = `set ${setNo} stage ${stage}`;
                const bg = s.diffs.find((d) => d.kind === 'background');
                if (!bg) continue;
                checked++;
                expect(s.bgDiffDot, tag).toBeDefined();
                const dot = s.dots[s.bgDiffDot as number];
                expect(dot, tag).toBeDefined();
                for (const sh of s.left) {
                    if (sh?.kind === 'ring') ringChecks++;
                    if (sh && covered(sh, dot.x, dot.y)) expect.fail(`background dot hidden under a shape: ${tag}`);
                }
            }
        }
        expect(checked).toBeGreaterThan(0);
        expect(ringChecks).toBeGreaterThan(0);
    });

    it('picks only a decoration circle fully inside the panel and keeps its hit circle inside and apart', () => {
        let checked = 0;
        for (let setNo = 1; setNo <= 120; setNo++) {
            const make = makeStageFor(BG_DATE, setNo);
            for (const stage of STAGES.slice(BG_FROM_STAGE - 1)) {
                const s = make(stage);
                const tag = `set ${setNo} stage ${stage}`;
                s.diffs.forEach((d, i) => {
                    if (d.kind !== 'background') return;
                    checked++;
                    expect(s.bgDiffDot, tag).toBeDefined();
                    const dot = s.dots[s.bgDiffDot as number];
                    for (const sh of s.left) {
                        if (sh && covered(sh, dot.x, dot.y)) expect.fail(`background dot hidden under a shape: ${tag}`);
                    }
                    s.dots.forEach((o, j) => {
                        if (j !== s.bgDiffDot && Math.hypot(o.x - dot.x, o.y - dot.y) <= o.r) {
                            expect.fail(`background dot centre under another decoration dot: ${tag}`);
                        }
                    });
                    expect(dot.x - dot.r, tag).toBeGreaterThanOrEqual(0);
                    expect(dot.x + dot.r, tag).toBeLessThanOrEqual(PS);
                    expect(dot.y - dot.r, tag).toBeGreaterThanOrEqual(0);
                    expect(dot.y + dot.r, tag).toBeLessThanOrEqual(PS);
                    expect(d.x - d.r, tag).toBeGreaterThanOrEqual(0);
                    expect(d.x + d.r, tag).toBeLessThanOrEqual(PS);
                    expect(d.y - d.r, tag).toBeGreaterThanOrEqual(0);
                    expect(d.y + d.r, tag).toBeLessThanOrEqual(PS);
                    for (let j = 0; j < s.diffs.length; j++) {
                        if (j === i) continue;
                        const o = s.diffs[j];
                        expect(Math.hypot(d.x - o.x, d.y - o.y), tag).toBeGreaterThan(d.r + o.r);
                    }
                });
            }
        }
        expect(checked).toBeGreaterThan(100);
    });

    it('adds no background difference when no decoration circle fits inside the panel', () => {
        const params = PARAMS as unknown as { bgDots: number };
        const original = params.bgDots;
        params.bgDots = 0;
        try {
            for (let setNo = 1; setNo <= 20; setNo++) {
                for (const stage of STAGES) {
                    const s = makeStageFor(BG_DATE, setNo)(stage);
                    expect(s.dots).toHaveLength(0);
                    expect(s.diffs.some((d) => d.kind === 'background')).toBe(false);
                    expect(s.bgDiffDot).toBeUndefined();
                    expect(s.diffs.length).toBe(PARAMS.diffCounts[stage - 1]);
                }
            }
        } finally {
            params.bgDots = original;
        }
    });
});

describe('background difference: tapping', () => {
    it('counts a tap on a background difference as a hit in both pictures', () => {
        let checked = 0;
        for (let setNo = 1; setNo <= 80 && checked < 20; setNo++) {
            const make = makeStageFor(BG_DATE, setNo);
            for (const stage of STAGES.slice(BG_FROM_STAGE - 1)) {
                const s = make(stage);
                const i = s.diffs.findIndex((d) => d.kind === 'background');
                if (i < 0) continue;
                const d = s.diffs[i];
                const tag = `set ${setNo} stage ${stage}`;
                expect(judgeClick(s.diffs, new Set(), d.x, d.y), tag).toBe(i);
                expect(judgeClick(s.diffs, new Set([i]), d.x, d.y), tag).not.toBe(i);
                for (const panel of [0, 1] as const) {
                    const run = new Run({ date: BG_DATE, setNo, makeStage: () => s });
                    expect(run.click(d.x, d.y, panel), `${tag} panel ${panel}`).toBe('hit');
                    expect(run.found.has(i), tag).toBe(true);
                    expect(run.lastHit, tag).toBe(i);
                }
                checked++;
                if (checked >= 20) break;
            }
        }
        expect(checked).toBeGreaterThan(0);
    });
});
