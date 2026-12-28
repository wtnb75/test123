// The ten hand-made stages (docs/spec.md "面"). '#' is a block, '*' a special block (docs/spec/multiball.md),
// 'L' a long-flipper block (docs/spec/long-flipper.md), 'H' a hard block (docs/spec.md "ルール" 硬いブロック),
// '.' is empty; 8 columns per row.
import { BLOCK_COLS, HARD_BLOCK_HITS } from '../params';

/** A sling's triangle: the kicking face (ax, ay)-(bx, by) and the third vertex (cx, cy). */
export interface SlingDef {
    face: readonly [number, number, number, number];
    corner: readonly [number, number];
}

/** A sling placed on the table; (nx, ny) is the unit normal of the kicking face, pointing away from the corner. */
export interface Sling {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    cx: number;
    cy: number;
    nx: number;
    ny: number;
}

export interface StageDef {
    rows: readonly string[];
    bumpers: ReadonlyArray<readonly [number, number]>;
    slings: ReadonlyArray<SlingDef>;
}

export interface Block {
    col: number;
    row: number;
    alive: boolean;
    /** Breaking it adds a ball (docs/spec/multiball.md). */
    special?: boolean;
    /** Breaking it makes both flippers longer for a while (docs/spec/long-flipper.md). */
    long?: boolean;
    /** A hard block takes HARD_BLOCK_HITS hits (docs/spec.md "ルール" 硬いブロック). */
    hard?: boolean;
    /** Remaining hits of a hard block (absent counts as 1). */
    hitsLeft?: number;
}

export interface Bumper {
    x: number;
    y: number;
}

export const STAGES: readonly StageDef[] = [
    {
        rows: ['*##L###*', '########', '########'],
        bumpers: [
            [95, 300],
            [235, 300],
        ],
        slings: [
            { face: [38, 445, 74, 515], corner: [38, 494] },
            { face: [292, 445, 256, 515], corner: [292, 494] },
        ],
    },
    {
        rows: ['*.L.H.#.', '.#.#.#.*', '#.H.#.#.', '.#.#.#.#'],
        bumpers: [
            [165, 225],
            [95, 280],
            [235, 280],
        ],
        slings: [
            { face: [38, 325, 74, 395], corner: [38, 374] },
            { face: [286, 448, 252, 511], corner: [286, 492] },
        ],
    },
    {
        rows: ['*#HL#H#*', '#......#', '#.#H##.#', '#......#', '########'],
        bumpers: [
            [165, 230],
            [120, 310],
            [210, 310],
        ],
        slings: [
            { face: [42, 438, 78, 508], corner: [42, 487] },
            { face: [290, 340, 256, 403], corner: [290, 384] },
        ],
    },
    {
        rows: ['...*L...', '..###*..', '.######.', '########'],
        bumpers: [
            [165, 260],
            [85, 340],
            [245, 340],
        ],
        slings: [
            { face: [38, 186, 74, 256], corner: [38, 235] },
            { face: [286, 300, 276, 366], corner: [302, 338] },
        ],
    },
    {
        rows: ['*###L##*', '##.##.##', '########', '.##..##.', '########'],
        bumpers: [
            [165, 250],
            [70, 300],
            [260, 300],
            [165, 410],
        ],
        slings: [
            { face: [46, 442, 82, 512], corner: [46, 491] },
            { face: [292, 186, 256, 256], corner: [292, 235] },
        ],
    },
    {
        rows: ['*#L####*', '##.##.##', '.######.', '..####..'],
        bumpers: [
            [165, 230],
            [95, 290],
            [235, 290],
        ],
        slings: [
            { face: [50, 350, 86, 420], corner: [50, 399] },
            { face: [278, 350, 242, 420], corner: [278, 399] },
        ],
    },
    {
        rows: ['..*L#*..', '.######.', '##.##.##', '.######.', '..####..'],
        bumpers: [
            [165, 250],
            [110, 310],
            [220, 310],
        ],
        slings: [
            { face: [36, 340, 72, 410], corner: [36, 389] },
            { face: [294, 340, 258, 410], corner: [294, 389] },
        ],
    },
    {
        rows: ['#*L..#*#', '#.#..#.#', '#......#', '.######.', '..####..'],
        bumpers: [
            [165, 215],
            [75, 285],
            [255, 285],
            [165, 350],
        ],
        slings: [
            { face: [58, 370, 94, 430], corner: [58, 409] },
            { face: [274, 370, 238, 430], corner: [274, 409] },
        ],
    },
    {
        rows: ['...**...', '..L###..', '.##..##.', '##....##', '.#....#.'],
        bumpers: [
            [165, 240],
            [105, 315],
            [225, 315],
        ],
        slings: [
            { face: [62, 350, 98, 420], corner: [62, 399] },
            { face: [266, 350, 230, 420], corner: [266, 399] },
        ],
    },
    {
        rows: ['*####L#*', '##.##.##', '########', '.##..##.', '..####..'],
        bumpers: [
            [165, 245],
            [90, 305],
            [240, 305],
            [165, 365],
        ],
        slings: [
            { face: [42, 370, 78, 430], corner: [42, 419] },
            { face: [286, 370, 250, 430], corner: [286, 419] },
        ],
    },
];

/** Blocks of a stage (1-based), in reading order. */
export function loadBlocks(stage: number): Block[] {
    const blocks: Block[] = [];
    STAGES[stage - 1].rows.forEach((row, r) => {
        for (let c = 0; c < BLOCK_COLS; c++) {
            if (row[c] === '#') blocks.push({ col: c, row: r, alive: true });
            else if (row[c] === '*') blocks.push({ col: c, row: r, alive: true, special: true });
            else if (row[c] === 'L') blocks.push({ col: c, row: r, alive: true, long: true });
            else if (row[c] === 'H') blocks.push({ col: c, row: r, alive: true, hard: true, hitsLeft: HARD_BLOCK_HITS });
        }
    });
    return blocks;
}

/** Bumpers of a stage (1-based). */
export function loadBumpers(stage: number): Bumper[] {
    return STAGES[stage - 1].bumpers.map(([x, y]) => ({ x, y }));
}

/** Turn a sling's vertices into its placed geometry: the normal of the kicking face points away from the corner. */
export function makeSling(def: SlingDef): Sling {
    const [ax, ay, bx, by] = def.face;
    const [cx, cy] = def.corner;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let nx = dy / len;
    let ny = -dx / len;
    if (nx * (cx - ax) + ny * (cy - ay) > 0) {
        nx = -nx;
        ny = -ny;
    }
    return { ax, ay, bx, by, cx, cy, nx, ny };
}

/** Slings of a stage (1-based), two per stage: left then right, in the order of the spec table. */
export function loadSlings(stage: number): Sling[] {
    return STAGES[stage - 1].slings.map(makeSling);
}

/** Whether every block of the stage is gone. */
export function stageCleared(blocks: readonly Block[]): boolean {
    return blocks.every((b) => !b.alive);
}
