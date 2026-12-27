import { describe, expect, it } from 'vitest';
import { BALL_R, BLOCK_COLS, BUMPER_R, FIELD_W, HARD_BLOCK_HITS, STAGE_COUNT } from '../params';
import { blockRect } from './physics';
import { STAGES, loadBlocks, loadBumpers, loadSlings, stageCleared, type Sling } from './stages';

/** Stages 1..STAGE_COUNT, for the table-driven tests. */
const ALL_STAGES = Array.from({ length: STAGE_COUNT }, (_, i) => i + 1);

/** Distance from a point to a segment. */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const abx = bx - ax;
    const aby = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)));
    return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

/** Whether a point is inside (or on) a sling's triangle. */
function inTriangle(px: number, py: number, s: Sling): boolean {
    const s1 = (s.bx - s.ax) * (py - s.ay) - (s.by - s.ay) * (px - s.ax);
    const s2 = (s.cx - s.bx) * (py - s.by) - (s.cy - s.by) * (px - s.bx);
    const s3 = (s.ax - s.cx) * (py - s.cy) - (s.ay - s.cy) * (px - s.cx);
    return !((s1 < 0 || s2 < 0 || s3 < 0) && (s1 > 0 || s2 > 0 || s3 > 0));
}

/** Distance between two segments (0 when they meet). */
function distToSegmentPair(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
): number {
    const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx;
    const r1x = bx - ax;
    const r1y = by - ay;
    const r2x = dx - cx;
    const r2y = dy - cy;
    const den = cross(r1x, r1y, r2x, r2y);
    if (den !== 0) {
        const t = cross(cx - ax, cy - ay, r2x, r2y) / den;
        const u = cross(cx - ax, cy - ay, r1x, r1y) / den;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
    }
    return Math.min(
        distToSegment(ax, ay, cx, cy, dx, dy),
        distToSegment(bx, by, cx, cy, dx, dy),
        distToSegment(cx, cy, ax, ay, bx, by),
        distToSegment(dx, dy, ax, ay, bx, by),
    );
}

const edgesOf = (s: Sling): Array<[number, number, number, number]> => [
    [s.ax, s.ay, s.bx, s.by],
    [s.bx, s.by, s.cx, s.cy],
    [s.cx, s.cy, s.ax, s.ay],
];

/** Gap between a sling triangle and an axis-aligned rectangle (0 when they touch or overlap). */
function triangleRectGap(s: Sling, rx: number, ry: number, rw: number, rh: number): number {
    for (const [px, py] of [
        [rx, ry],
        [rx + rw, ry],
        [rx + rw, ry + rh],
        [rx, ry + rh],
    ]) {
        if (inTriangle(px, py, s)) return 0;
    }
    for (const [px, py] of [
        [s.ax, s.ay],
        [s.bx, s.by],
        [s.cx, s.cy],
    ]) {
        if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) return 0;
    }
    const rectEdges: Array<[number, number, number, number]> = [
        [rx, ry, rx + rw, ry],
        [rx + rw, ry, rx + rw, ry + rh],
        [rx + rw, ry + rh, rx, ry + rh],
        [rx, ry + rh, rx, ry],
    ];
    let gap = Infinity;
    for (const [ax, ay, bx, by] of edgesOf(s)) {
        for (const [cx, cy, dx, dy] of rectEdges) gap = Math.min(gap, distToSegmentPair(ax, ay, bx, by, cx, cy, dx, dy));
    }
    return gap;
}

/** Gap between a sling triangle and a circle (0 when they touch or overlap). */
function triangleCircleGap(s: Sling, cx: number, cy: number, radius: number): number {
    if (inTriangle(cx, cy, s)) return 0;
    let d = Infinity;
    for (const [ax, ay, bx, by] of edgesOf(s)) d = Math.min(d, distToSegment(cx, cy, ax, ay, bx, by));
    return d - radius;
}

describe('stages', () => {
    it('has 10 stages (STAGE_COUNT)', () => {
        expect(STAGE_COUNT).toBe(10);
        expect(STAGES).toHaveLength(10);
    });

    it('has 24 / 16 / 26 / 20 / 34 blocks on stages 1-5, 120 in all (unchanged)', () => {
        const counts = [1, 2, 3, 4, 5].map((s) => loadBlocks(s).length);
        expect(counts).toEqual([24, 16, 26, 20, 34]);
        expect(counts.reduce((a, b) => a + b, 0)).toBe(120);
    });

    it('has 24 / 16 / 26 / 20 / 34 / 24 / 26 / 22 / 16 / 30 blocks on stages 1-10, 238 in all', () => {
        const counts = ALL_STAGES.map((s) => loadBlocks(s).length);
        expect(counts).toEqual([24, 16, 26, 20, 34, 24, 26, 22, 16, 30]);
        expect(counts.reduce((a, b) => a + b, 0)).toBe(238);
    });

    // Copied by hand from docs/spec.md "面（手作りの 10 面）".
    const SPEC_BUMPERS: Array<Array<[number, number]>> = [
        [[95, 300], [235, 300]],
        [[165, 225], [95, 280], [235, 280]],
        [[165, 230], [120, 310], [210, 310]],
        [[165, 260], [85, 340], [245, 340]],
        [[165, 250], [70, 300], [260, 300], [165, 410]],
        [[165, 230], [95, 290], [235, 290]],
        [[165, 250], [110, 310], [220, 310]],
        [[165, 215], [75, 285], [255, 285], [165, 350]],
        [[165, 240], [105, 315], [225, 315]],
        [[165, 245], [90, 305], [240, 305], [165, 365]],
    ];
    const SPEC_SLINGS: Array<Array<{ face: [number, number, number, number]; corner: [number, number] }>> = [
        [
            { face: [38, 445, 74, 515], corner: [38, 494] },
            { face: [292, 445, 256, 515], corner: [292, 494] },
        ],
        [
            { face: [38, 325, 74, 395], corner: [38, 374] },
            { face: [286, 448, 252, 511], corner: [286, 492] },
        ],
        [
            { face: [42, 438, 78, 508], corner: [42, 487] },
            { face: [290, 340, 256, 403], corner: [290, 384] },
        ],
        [
            { face: [38, 186, 74, 256], corner: [38, 235] },
            { face: [286, 300, 276, 366], corner: [302, 338] },
        ],
        [
            { face: [46, 442, 82, 512], corner: [46, 491] },
            { face: [292, 186, 256, 256], corner: [292, 235] },
        ],
        [
            { face: [50, 350, 86, 420], corner: [50, 399] },
            { face: [278, 350, 242, 420], corner: [278, 399] },
        ],
        [
            { face: [36, 340, 72, 410], corner: [36, 389] },
            { face: [294, 340, 258, 410], corner: [294, 389] },
        ],
        [
            { face: [58, 370, 94, 430], corner: [58, 409] },
            { face: [274, 370, 238, 430], corner: [274, 409] },
        ],
        [
            { face: [62, 350, 98, 420], corner: [62, 399] },
            { face: [266, 350, 230, 420], corner: [266, 399] },
        ],
        [
            { face: [42, 370, 78, 430], corner: [42, 419] },
            { face: [286, 370, 250, 430], corner: [286, 419] },
        ],
    ];
    // Block columns per row (top to bottom), from the same table.
    const SPEC_ROWS: number[][][] = [
        [[0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7]],
        [[0, 2, 4, 6], [1, 3, 5, 7], [0, 2, 4, 6], [1, 3, 5, 7]],
        [[0, 1, 2, 3, 4, 5, 6, 7], [0, 7], [0, 2, 3, 4, 5, 7], [0, 7], [0, 1, 2, 3, 4, 5, 6, 7]],
        [[3, 4], [2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6, 7]],
        [[0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 3, 4, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7], [1, 2, 5, 6], [0, 1, 2, 3, 4, 5, 6, 7]],
        [[0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 3, 4, 6, 7], [1, 2, 3, 4, 5, 6], [2, 3, 4, 5]],
        [[2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [0, 1, 3, 4, 6, 7], [1, 2, 3, 4, 5, 6], [2, 3, 4, 5]],
        [[0, 1, 2, 5, 6, 7], [0, 2, 5, 7], [0, 7], [1, 2, 3, 4, 5, 6], [2, 3, 4, 5]],
        [[3, 4], [2, 3, 4, 5], [1, 2, 5, 6], [0, 1, 6, 7], [1, 6]],
        [
            [0, 1, 2, 3, 4, 5, 6, 7],
            [0, 1, 3, 4, 6, 7],
            [0, 1, 2, 3, 4, 5, 6, 7],
            [1, 2, 5, 6],
            [2, 3, 4, 5],
        ],
    ];

    it.each(ALL_STAGES)('puts the bumpers of stage %i at the positions in the spec table', (stage) => {
        expect(loadBumpers(stage).map((b) => [b.x, b.y])).toEqual(SPEC_BUMPERS[stage - 1]);
    });

    it.each(ALL_STAGES)('puts the slings of stage %i at the vertices in the spec table', (stage) => {
        const loaded = loadSlings(stage).map((s) => ({ face: [s.ax, s.ay, s.bx, s.by], corner: [s.cx, s.cy] }));
        expect(loaded).toEqual(SPEC_SLINGS[stage - 1]);
    });

    it('keeps stage 1’s slings and bumpers at their original values', () => {
        expect(SPEC_BUMPERS[0]).toEqual([[95, 300], [235, 300]]);
        expect(SPEC_SLINGS[0]).toEqual([
            { face: [38, 445, 74, 515], corner: [38, 494] },
            { face: [292, 445, 256, 515], corner: [292, 494] },
        ]);
    });

    it('gives every stage its own sling and bumper arrangement', () => {
        const arrangements = ALL_STAGES.map((stage) =>
            JSON.stringify({
                bumpers: loadBumpers(stage),
                slings: loadSlings(stage).map((s) => [s.ax, s.ay, s.bx, s.by, s.cx, s.cy]),
            }),
        );
        expect(new Set(arrangements).size).toBe(STAGE_COUNT);
        const triangles = ALL_STAGES.flatMap((stage) =>
            loadSlings(stage).map((s) => JSON.stringify([s.ax, s.ay, s.bx, s.by, s.cx, s.cy])),
        );
        expect(new Set(triangles).size).toBe(triangles.length);
    });

    it.each(ALL_STAGES)('keeps every sling of stage %i clear of every block rectangle and bumper circle', (stage) => {
        for (const sl of loadSlings(stage)) {
            for (const b of loadBlocks(stage)) {
                const r = blockRect(b);
                expect(triangleRectGap(sl, r.x, r.y, r.w, r.h)).toBeGreaterThan(0);
            }
            for (const bu of loadBumpers(stage)) {
                expect(triangleCircleGap(sl, bu.x, bu.y, BUMPER_R)).toBeGreaterThan(0);
            }
        }
    });

    it.each(ALL_STAGES)('lays out the blocks of stage %i row by row as in the spec table', (stage) => {
        const rows = SPEC_ROWS[stage - 1];
        const blocks = loadBlocks(stage);
        rows.forEach((cols, row) => {
            expect(blocks.filter((b) => b.row === row).map((b) => b.col)).toEqual(cols);
        });
        expect(blocks).toHaveLength(rows.reduce((n, cols) => n + cols.length, 0));
    });

    it('reads stage 1 as 3 full rows, the top-left block at column 0, row 0', () => {
        const blocks = loadBlocks(1);
        expect(blocks[0]).toEqual({ col: 0, row: 0, alive: true, special: true });
        expect(blocks[blocks.length - 1]).toEqual({ col: 7, row: 2, alive: true });
    });

    it('reads the checkerboard of stage 2 and the hollow frame of stage 3', () => {
        const s2 = loadBlocks(2).filter((b) => b.row === 0).map((b) => b.col);
        expect(s2).toEqual([0, 2, 4, 6]);
        const s3 = loadBlocks(3).filter((b) => b.row === 2).map((b) => b.col);
        expect(s3).toEqual([0, 2, 3, 4, 5, 7]);
        expect(loadBlocks(3).filter((b) => b.row === 1).map((b) => b.col)).toEqual([0, 7]);
    });

    it('returns fresh blocks each time (breaking one does not leak into the next load)', () => {
        const a = loadBlocks(1);
        a[0].alive = false;
        expect(loadBlocks(1)[0].alive).toBe(true);
    });

    it('keeps every block inside the grid and above the lowest row the table allows', () => {
        for (let s = 1; s <= STAGE_COUNT; s++) {
            for (const b of loadBlocks(s)) {
                expect(b.col).toBeGreaterThanOrEqual(0);
                expect(b.col).toBeLessThan(BLOCK_COLS);
                expect(b.row).toBeLessThan(6);
                const r = blockRect(b);
                expect(r.x + r.w).toBeLessThanOrEqual(FIELD_W);
            }
        }
    });

    it('keeps every bumper clear of every block (a ball can always get between them)', () => {
        for (let s = 1; s <= STAGE_COUNT; s++) {
            for (const bu of loadBumpers(s)) {
                for (const b of loadBlocks(s)) {
                    const r = blockRect(b);
                    const cx = Math.max(r.x, Math.min(bu.x, r.x + r.w));
                    const cy = Math.max(r.y, Math.min(bu.y, r.y + r.h));
                    expect(Math.hypot(bu.x - cx, bu.y - cy)).toBeGreaterThan(BUMPER_R + 2 * BALL_R);
                }
            }
        }
    });

    it('keeps bumpers inside the table, away from the walls', () => {
        for (let s = 1; s <= STAGE_COUNT; s++) {
            for (const bu of loadBumpers(s)) {
                expect(bu.x - BUMPER_R).toBeGreaterThan(2 * BALL_R);
                expect(bu.x + BUMPER_R).toBeLessThan(FIELD_W - 2 * BALL_R);
            }
        }
    });
});

describe('hard blocks in the stage definitions', () => {
    const HARDS: Array<Array<[number, number]>> = [
        [],
        [
            [0, 4],
            [2, 2],
        ],
        [
            [0, 2],
            [0, 5],
            [2, 3],
        ],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
    ];

    it.each(ALL_STAGES)('puts the hard blocks of stage %i at the positions in the spec table', (stage) => {
        const found = loadBlocks(stage)
            .filter((b) => b.hard)
            .map((b) => [b.row, b.col]);
        expect(found).toEqual(HARDS[stage - 1]);
    });

    it('starts each hard block with HARD_BLOCK_HITS left and no special mark', () => {
        const hards = ALL_STAGES.flatMap((stage) => loadBlocks(stage).filter((b) => b.hard));
        expect(hards).toHaveLength(5);
        for (const b of hards) {
            expect(b).toMatchObject({ alive: true, hard: true, hitsLeft: HARD_BLOCK_HITS });
            expect(b.special).toBeUndefined();
        }
    });

    it('keeps the block counts per stage (hard blocks count as blocks)', () => {
        expect(ALL_STAGES.map((s) => loadBlocks(s).length)).toEqual([24, 16, 26, 20, 34, 24, 26, 22, 16, 30]);
    });
});

describe('stageCleared', () => {
    it('is true only when no block is left alive', () => {
        const blocks = loadBlocks(2);
        expect(stageCleared(blocks)).toBe(false);
        for (const b of blocks) b.alive = false;
        expect(stageCleared(blocks)).toBe(true);
        blocks[3].alive = true;
        expect(stageCleared(blocks)).toBe(false);
    });
});
