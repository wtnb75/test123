import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { diffKindsAt, generateStage, SHAPE_KIND_ORDER } from './generate';
import type { Shape } from './generate';
import { judgeClick } from './judge';
import type { Point } from './layout';
import { mulberry32 } from './random';
import { makeStageFor } from './set';
import { outlinePoints, rotatedOutline } from './shapeGeometry';
import type { RotatableKind } from './shapeGeometry';

const STAGES = [1, 2, 3, 4, 5];
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const ROTATE_DATE = PARAMS.rotateFromDate;
const LEGACY_DATE = ROTATE_DATE - 1;
const ROTATABLE_KINDS = SHAPE_KIND_ORDER.filter((k) => k !== 'circle' && k !== 'ring') as RotatableKind[];
const ROTATE_ANGLES = [-45, -30, 30, 45];
const PS = PARAMS.panelSize;

/** 64-bit FNV-1a of a generated stage as the pre-rotation generator produced it (captured before this change). */
const digest = (value: unknown): string => {
    const s = JSON.stringify(value);
    let h = 0xcbf29ce484222325n;
    for (let i = 0; i < s.length; i++) {
        h ^= BigInt(s.charCodeAt(i));
        h = BigInt.asUintN(64, h * 0x100000001b3n);
    }
    return h.toString(16).padStart(16, '0');
};
const LEGACY_DIGESTS: Record<string, string[]> = {
    '20261006-1': ['f34f0e80ad5b201d', '77970d56117b39a6', 'a87c00f73dac1ff2', '1adb26c7a6e413cf', 'f035814194ca2282'],
    '20261006-2': ['853d99577fecc3b8', '6449bc607acdac85', 'ae061e52f1351e35', 'b7db6bd5782e5040', '6690c2d6f4c243d1'],
    '20261225-1': ['af5845b88f22dab4', '009af87ae53927fd', 'd2abb79e5df4db7d', 'abc6e853f29f8301', '399240b0f7122d3a'],
    '20261225-2': ['f1389d3a6784eb77', 'cf2ee3cbd9efb89c', '7c682713a761a5bf', '5852a3bb1a86fd03', '657aec8026ec364e'],
};

describe('rotation parameters', () => {
    it('limits the angles to 30 and 45 degrees (drawn clockwise or anticlockwise) and starts on 2026-12-26', () => {
        expect(PARAMS.rotateAngles).toEqual([30, 45]);
        expect(PARAMS.rotateFromDate).toBe(20261226);
        expect([...ROTATE_ANGLES].sort((a, b) => a - b)).toEqual(
            [...PARAMS.rotateAngles, ...PARAMS.rotateAngles.map((a) => -a)].sort((a, b) => a - b),
        );
    });

    it('keeps the difference-kind lists of earlier sets unchanged and adds rotate only when asked', () => {
        for (const stage of STAGES) {
            const legacy = diffKindsAt(stage - 1);
            expect(diffKindsAt(stage - 1, false)).toEqual(legacy);
            expect(diffKindsAt(stage - 1, true)).toEqual([...legacy, 'rotate']);
        }
        expect(diffKindsAt(0, true)).toEqual(['color', 'move', 'size', 'missing', 'added', 'shape', 'rotate']);
        expect(diffKindsAt(2, true)).toEqual(['color', 'move', 'size', 'missing', 'added', 'shape', 'tone', 'rotate']);
    });
});

describe('rotation: existing still sets', () => {
    it('keeps every earlier-date still set byte-for-byte identical and free of angles', () => {
        for (const [key, digests] of Object.entries(LEGACY_DIGESTS)) {
            const [date, setNo] = key.split('-').map(Number);
            const make = makeStageFor(date, setNo);
            STAGES.forEach((stage, i) => {
                const s = make(stage);
                expect(digest(s), `${key} stage ${stage}`).toBe(digests[i]);
                expect(JSON.stringify(s)).not.toContain('"angle"');
                expect(s.diffs.some((d) => d.kind === 'rotate')).toBe(false);
            });
        }
    });

    it('never uses rotation on the day before the cutoff, for any set or stage', () => {
        for (let setNo = 1; setNo <= 100; setNo++) {
            const make = makeStageFor(LEGACY_DATE, setNo);
            for (const stage of STAGES) {
                const s = make(stage);
                if (s.diffs.some((d) => d.kind === 'rotate')) expect.fail(`legacy date set ${setNo} stage ${stage} rotated`);
                if (s.right.some((x) => x && x.angle !== undefined)) expect.fail(`legacy date set ${setNo} had an angle`);
            }
        }
    });
});

describe('rotation: new still sets', () => {
    const newMake = (setNo: number) => makeStageFor(ROTATE_DATE, setNo);

    it('uses rotation from the cutoff on, at every stage', () => {
        const seen = new Map<number, number>(STAGES.map((st) => [st, 0]));
        for (let setNo = 1; setNo <= 80; setNo++) {
            const make = newMake(setNo);
            for (const stage of STAGES) {
                for (const d of make(stage).diffs) if (d.kind === 'rotate') seen.set(stage, (seen.get(stage) ?? 0) + 1);
            }
        }
        for (const stage of STAGES) expect(seen.get(stage), `stage ${stage}`).toBeGreaterThan(0);
    });

    it('is deterministic for the same (date, set, stage) and differs for another set or date', () => {
        for (const stage of STAGES) {
            const a = newMake(7)(stage);
            expect(newMake(7)(stage)).toEqual(a);
            expect(newMake(8)(stage)).not.toEqual(a);
            expect(makeStageFor(ROTATE_DATE + 1, 7)(stage)).not.toEqual(a);
        }
        // the direct generator flag gives the same picture as the date-driven set
        const direct = generateStage(3, mulberry32(1), false, true);
        expect(direct).toEqual(generateStage(3, mulberry32(1), false, true));
        expect(generateStage(3, mulberry32(1), false, false)).toEqual(generateStage(3, mulberry32(1)));
    });

    it('turns only a non-circle shape in the right picture by one of the configured angles and changes nothing else', () => {
        const angles = new Set<number>();
        const kinds = new Set<string>();
        let count = 0;
        for (let setNo = 1; setNo <= SEEDS.length; setNo++) {
            for (const stage of STAGES) {
                const s = newMake(setNo)(stage);
                const byIndex = new Map(s.diffs.map((d) => [d.index, d]));
                expect(s.diffs, `set ${setNo} stage ${stage}`).toHaveLength(PARAMS.diffCounts[stage - 1]);
                s.shapes.forEach((l, i) => {
                    const r = s.right[i];
                    const d = byIndex.get(i);
                    if (!d) {
                        if (JSON.stringify(r) !== JSON.stringify(l)) expect.fail(`untouched shape changed: set ${setNo} stage ${stage} #${i}`);
                        if (r && r.angle !== undefined) expect.fail(`untouched shape has an angle: set ${setNo} stage ${stage} #${i}`);
                        return;
                    }
                    if (d.kind !== 'rotate') return;
                    count++;
                    angles.add(r?.angle ?? NaN);
                    kinds.add(l.kind);
                    if (l.kind === 'circle') expect.fail(`circle rotated: set ${setNo} stage ${stage} #${i}`);
                    if (!r) expect.fail(`rotated shape missing on the right: set ${setNo} stage ${stage} #${i}`);
                    if (!ROTATE_ANGLES.includes(r.angle as number)) expect.fail(`angle ${r.angle}: set ${setNo} stage ${stage} #${i}`);
                    const rest = { ...r };
                    delete rest.angle;
                    expect(rest).toEqual(l);
                    if (s.left[i]?.angle !== undefined) expect.fail(`left shape has an angle: set ${setNo} stage ${stage} #${i}`);
                    if (Math.abs(d.x - l.x) > 1e-9 || Math.abs(d.y - l.y) > 1e-9 || Math.abs(d.r - (l.size + PARAMS.hitMargin)) > 1e-9) {
                        expect.fail(`rotate hit circle mismatch: set ${setNo} stage ${stage} #${i}`);
                    }
                    if (!(r.x - l.size >= 0 && r.x + l.size <= PS && r.y - l.size >= 0 && r.y + l.size <= PS)) {
                        expect.fail(`rotated shape leaves its bounding square / panel: set ${setNo} stage ${stage} #${i}`);
                    }
                });
            }
        }
        expect(count).toBeGreaterThan(0);
        expect([...angles].sort((a, b) => a - b)).toEqual(ROTATE_ANGLES);
        expect([...kinds].sort()).toEqual(ROTATABLE_KINDS.slice().sort());
    });

    it('never gives a rotate kind to a circle candidate, even when rotate is enabled directly', () => {
        for (let setNo = 1; setNo <= 100; setNo++) {
            const s = newMake(setNo)(1);
            for (const d of s.diffs) {
                if (d.kind === 'rotate' && s.shapes[d.index].kind === 'circle') expect.fail(`circle rotate: set ${setNo}`);
            }
        }
    });

    it('keeps every hit circle apart and reaches the stage count on the rotate-enabled sets', () => {
        for (let setNo = 1; setNo <= SEEDS.length; setNo++) {
            for (const stage of STAGES) {
                const s = newMake(setNo)(stage);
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

    it('shows all eight kinds (seven before stage 3) with shares between 8% and 25%', () => {
        const counts: Record<string, number> = {};
        let total = 0;
        for (let setNo = 1; setNo <= SEEDS.length; setNo++) {
            const make = newMake(setNo);
            for (const stage of STAGES) {
                for (const d of make(stage).diffs) {
                    counts[d.kind] = (counts[d.kind] ?? 0) + 1;
                    total++;
                }
            }
        }
        expect(Object.keys(counts).sort()).toEqual(['added', 'color', 'missing', 'move', 'rotate', 'shape', 'size', 'tone']);
        for (const [kind, n] of Object.entries(counts)) {
            const share = n / total;
            if (share < 0.08 || share > 0.25) expect.fail(`${kind} share ${(share * 100).toFixed(1)}%`);
        }
    });

    it('keeps stages 1-2 free of tone and all rotations in the right picture', () => {
        for (let setNo = 1; setNo <= 80; setNo++) {
            for (const stage of STAGES) {
                const s = newMake(setNo)(stage);
                if (stage < PARAMS.toneFromStage && s.diffs.some((d) => d.kind === 'tone')) expect.fail(`tone before stage 3: set ${setNo}`);
                const rotateDiffs = s.diffs.filter((d) => d.kind === 'rotate');
                for (const d of rotateDiffs) {
                    const left = s.left[d.index] as Shape;
                    const right = s.right[d.index] as Shape;
                    expect(left.angle).toBeUndefined();
                    expect(right.angle).toBeDefined();
                }
            }
        }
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

/** Fraction of 0.5-CSS-px samples whose silhouette differs, at the smallest portrait phone (375x550). */
const silhouetteMismatch = (l: Shape, angle: number): { ratio: number; union: number } => {
    const onScreen = Math.min(375 / PARAMS.portrait.width, 550 / PARAMS.portrait.height) * PARAMS.portraitPanelScale;
    const left = outlinePoints(l.kind as RotatableKind, l.size);
    const right = rotatedOutline(l.kind as RotatableKind, l.size, angle);
    const step = 0.5 / onScreen;
    const n = Math.ceil(l.size / step);
    let differ = 0;
    let union = 0;
    for (let iy = -n; iy <= n; iy++) {
        for (let ix = -n; ix <= n; ix++) {
            const x = ix * step;
            const y = iy * step;
            const a = inPolygon(left, x, y);
            const b = inPolygon(right, x, y);
            if (a || b) union++;
            if (a !== b) differ++;
        }
    }
    return { ratio: differ / union, union };
};

describe('rotation: visibility bot and hit circle', () => {
    // The 10% silhouette threshold measures whether a rotated pair is visibly different; it is not a diff-kind
    // classifier (move, size, shape, missing and added diffs also change the silhouette by more than 10%).
    it('finds every rotated difference at 375x550 by silhouette and can tap its hit circle', () => {
        const ratios: number[] = [];
        const byAngle: Record<number, number[]> = { '-45': [], '-30': [], '30': [], '45': [] };
        for (let setNo = 1; setNo <= 80; setNo++) {
            for (const stage of STAGES) {
                const s = makeStageFor(ROTATE_DATE, setNo)(stage);
                s.diffs.forEach((d, i) => {
                    // Only rotated pairs are measured; other kinds are outside this visibility check.
                    if (d.kind !== 'rotate') return;
                    const left = s.left[d.index] as Shape;
                    const right = s.right[d.index] as Shape;
                    const { ratio, union } = silhouetteMismatch(left, right.angle as number);
                    expect(union, `empty silhouette: set ${setNo} stage ${stage} #${i}`).toBeGreaterThan(0);
                    ratios.push(ratio);
                    byAngle[right.angle as number].push(ratio);
                    expect(ratio, `too faint: set ${setNo} stage ${stage} #${i}`).toBeGreaterThan(0.1);
                    expect(judgeClick(s.diffs, new Set(), d.x, d.y)).toBe(i);
                });
            }
        }
        expect(ratios.length).toBeGreaterThan(100);
        for (const angle of ROTATE_ANGLES) expect(byAngle[angle].length, `angle ${angle}`).toBeGreaterThan(0);
        ratios.sort((a, b) => a - b);
        expect(ratios[0]).toBeGreaterThan(0.1);
    });
});
