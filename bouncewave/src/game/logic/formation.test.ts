import { describe, expect, it } from 'vitest';
import {
    FORMATION_SHAPES,
    createFormation,
    enemyShotVelocity,
    fireInterval,
    formationDrop,
    formationSpeed,
    moveFormation,
    pickShooter,
    reachedDanger,
    rowsForWave,
    shapeForWave,
    shooters,
    type Enemy,
    type Formation,
} from './formation';

/** Danger lines (paddle centre − 80): phone portrait (height 1169), SE portrait (792), shortest (756). */
const DANGER_PHONE = 1169 - 100 - 80; // 989
const DANGER_SE = 792 - 100 - 80; // 612
const DANGER_MIN = 756 - 100 - 80; // 576

const bottomOf = (f: Formation) => Math.max(...f.enemies.map((e) => e.rect.y + e.rect.h / 2));

describe('rowsForWave', () => {
    it('starts at 3 rows and adds one every 2 waves up to 6', () => {
        const table: [number, number][] = [
            [1, 3],
            [2, 3],
            [3, 4],
            [4, 4],
            [5, 5],
            [6, 5],
            [7, 6],
            [8, 6],
            [20, 6],
        ];
        for (const [wave, rows] of table) expect(rowsForWave(wave), `wave ${wave}`).toBe(rows);
    });
});

describe('fireInterval', () => {
    it('is 1.8 s at wave 1 and 1.53 s at wave 2', () => {
        expect(fireInterval(1)).toBeCloseTo(1.8, 10);
        expect(fireInterval(2)).toBeCloseTo(1.53, 10);
    });

    it('is about 0.9396 s at wave 5 (still above the floor)', () => {
        expect(fireInterval(5)).toBeCloseTo(0.93961125, 8); // 1.8 x 0.85^4
    });

    it('is cut to the 0.9 s floor from wave 6 (raw value about 0.7987)', () => {
        expect(fireInterval(6)).toBe(0.9);
        expect(fireInterval(30)).toBe(0.9);
    });
});

describe('formationSpeed', () => {
    it('is 50 with all 18 alive, 100 with 9 left, about 144.44 with the last one', () => {
        expect(formationSpeed(18, 18)).toBe(50);
        expect(formationSpeed(9, 18)).toBeCloseTo(100, 10);
        expect(formationSpeed(1, 18)).toBeCloseTo(50 * (1 + (2 * 17) / 18), 10);
    });

    it('falls back to the base speed for an empty formation instead of dividing by 0', () => {
        expect(formationSpeed(0, 0)).toBe(50);
    });
});

describe('formationDrop', () => {
    it('spreads the way to the danger line over 18 turns (phone wave 1: 741 / 18 = 41.1667)', () => {
        expect(formationDrop(3, DANGER_PHONE)).toBeCloseTo(741 / 18, 10); // bottom 130 + 90 + 28 = 248
    });

    it('is 20.2222 on an SE portrait screen (wave 1) and 10.8889 on the shortest screen with 6 rows', () => {
        expect(formationDrop(3, DANGER_SE)).toBeCloseTo(364 / 18, 10);
        expect(formationDrop(6, DANGER_MIN)).toBeCloseTo(196 / 18, 10); // bottom 130 + 180 + 70 = 380
    });
});

describe('reachedDanger', () => {
    it('counts a bottom exactly on the line as reached, and 0.01 above it as not', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        const shift = (d: number) => f.enemies.forEach((e) => (e.rect.y += d));
        shift(DANGER_PHONE - bottomOf(f) - 0.01);
        expect(reachedDanger(f, DANGER_PHONE)).toBe(false);
        shift(0.01);
        expect(reachedDanger(f, DANGER_PHONE)).toBe(true);
    });

    it('judges by the lowest row still alive (losing the bottom row buys time)', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        const d = DANGER_PHONE - bottomOf(f);
        f.enemies.forEach((e) => (e.rect.y += d)); // bottom row exactly on the line
        expect(reachedDanger(f, DANGER_PHONE)).toBe(true);
        const bottomRowY = Math.max(...f.enemies.map((e) => e.rect.y));
        f.enemies = f.enemies.filter((e) => e.rect.y < bottomRowY); // the bottom row is destroyed
        expect(reachedDanger(f, DANGER_PHONE)).toBe(false); // the next row is 44 px higher
    });

    for (const [name, danger] of [
        ['phone (1169)', DANGER_PHONE],
        ['SE (792)', DANGER_SE],
    ] as const) {
        it(`an untouched formation reaches the line on turn 18, not before — ${name}`, () => {
            const f = createFormation(1, 1, danger);
            let turns = 0;
            let lastDir = f.dir;
            let reachedAt = -1;
            for (let i = 0; i < 100000 && reachedAt < 0; i++) {
                moveFormation(f, 0.05);
                if (f.dir !== lastDir) {
                    turns++;
                    lastDir = f.dir;
                }
                if (reachedDanger(f, danger)) reachedAt = turns;
            }
            expect(reachedAt).toBe(18);
        });
    }
});

describe('createFormation', () => {
    it('lays out 6 columns x 3 rows centered horizontally with the top row at y = 130', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        expect(f.enemies).toHaveLength(18);
        expect(f.offsetX).toBe(0);
        expect(f.dir).toBe(1);
        // Total width 6*56 + 5*14 = 406 -> left edge 67, first center 95, last center 445.
        const xs = f.enemies.map((e) => e.rect.x);
        expect(Math.min(...xs)).toBe(95);
        expect(Math.max(...xs)).toBe(445);
        const ys = [...new Set(f.enemies.map((e) => e.rect.y))];
        expect(ys).toEqual([145, 189, 233]);
        expect(f.enemies.every((e) => e.rect.w === 56 && e.rect.h === 30)).toBe(true);
    });

    it('numbers enemies from the given first id and records each column', () => {
        const f = createFormation(1, 100, DANGER_PHONE);
        expect(f.enemies.map((e) => e.id)).toEqual(Array.from({ length: 18 }, (_, i) => 100 + i));
        expect(f.enemies.filter((e) => e.col === 0).map((e) => e.rect.x)).toEqual([95, 95, 95]);
    });

    it('uses the rows for the wave (wave 7 has 6 rows, in the checker shape)', () => {
        const f = createFormation(7, 1, DANGER_PHONE);
        expect(new Set(f.enemies.map((e) => e.row))).toEqual(new Set([0, 1, 2, 3, 4, 5]));
        expect(f.enemies).toHaveLength(18); // 2 + 4 + 2 + 4 + 2 + 4
    });
});

describe('shapeForWave', () => {
    it('cycles rectangle, v, checker, wall from wave 1', () => {
        expect(FORMATION_SHAPES).toEqual(['rectangle', 'v', 'checker', 'wall']);
        const order = [1, 2, 3, 4, 5, 6, 7, 8].map(shapeForWave);
        expect(order).toEqual(['rectangle', 'v', 'checker', 'wall', 'rectangle', 'v', 'checker', 'wall']);
        expect(shapeForWave(1)).toBe('rectangle');
    });
});

describe('createFormation shapes', () => {
    const ALL = [0, 1, 2, 3, 4, 5];
    const cellsByRow = (f: Formation): number[][] => {
        const rows: number[][] = [];
        for (const e of f.enemies) (rows[e.row] ??= []).push(e.col);
        return rows.map((cols) => cols.sort((a, b) => a - b));
    };

    it('wave 1 is the rectangle: all 6 columns in all 3 rows', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        expect(f.enemies).toHaveLength(18);
        expect(cellsByRow(f)).toEqual([ALL, ALL, ALL]);
    });

    it('wave 2 is a V: 6, 4, 2 per row, keeping the centre columns at the bottom', () => {
        const f = createFormation(2, 1, DANGER_PHONE);
        expect(f.enemies).toHaveLength(12);
        expect(cellsByRow(f)).toEqual([ALL, [1, 2, 3, 4], [2, 3]]);
    });

    it('wave 3 is a checkerboard of 2-column blocks, with columns 2 and 3 in the top row', () => {
        const f = createFormation(3, 1, DANGER_PHONE);
        expect(f.enemies).toHaveLength(12);
        expect(cellsByRow(f)).toEqual([
            [2, 3],
            [0, 1, 4, 5],
            [2, 3],
            [0, 1, 4, 5],
        ]);
    });

    it('wave 4 is a wall with gaps in columns 1 and 4', () => {
        const f = createFormation(4, 1, DANGER_PHONE);
        expect(f.enemies).toHaveLength(16);
        const wallRow = [0, 2, 3, 5];
        expect(cellsByRow(f)).toEqual([wallRow, wallRow, wallRow, wallRow]);
    });

    it('wraps around after wave 4 (wave 5 is the full 5-row rectangle, wave 8 the 6-row wall)', () => {
        expect(createFormation(5, 1, DANGER_PHONE).enemies).toHaveLength(30);
        expect(createFormation(8, 1, DANGER_PHONE).enemies).toHaveLength(24); // 6 rows x 4 columns
    });
});

describe('boss in every shape', () => {
    it.each([1, 2, 3, 4, 5, 6, 7, 8])('wave %i has exactly one boss in the top row at the chosen middle column', (wave) => {
        for (const col of [2, 3]) {
            const f = createFormation(wave, 1, DANGER_PHONE, col);
            const bosses = f.enemies.filter((e) => e.kind === 'boss');
            expect(bosses).toHaveLength(1);
            expect(bosses[0]).toMatchObject({ row: 0, col, hp: 3 });
            expect(f.enemies.every((e) => e.rect.w === 56 && e.rect.h === 30)).toBe(true);
        }
    });
});

describe('every shape keeps the formation rules', () => {
    const WAVES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

    it.each(WAVES)('wave %i: top row has columns 2 and 3, edges and bottom row are present in the 6-column frame', (wave) => {
        const f = createFormation(wave, 1, DANGER_PHONE, 2);
        const rows = rowsForWave(wave);
        const cols = new Set(f.enemies.map((e) => e.col));
        expect(cols.has(0)).toBe(true);
        expect(cols.has(5)).toBe(true);
        const top = f.enemies.filter((e) => e.row === 0).map((e) => e.col);
        expect(top).toContain(2);
        expect(top).toContain(3);
        expect(f.enemies.some((e) => e.row === rows - 1)).toBe(true);
        const xs = f.enemies.map((e) => e.rect.x);
        expect(Math.min(...xs) - 28).toBeCloseTo(67, 10);
        expect(Math.max(...xs) + 28).toBeCloseTo(473, 10);
    });

    function measure(wave: number, dangerY: number): { turns: number; time: number } {
        const f = createFormation(wave, 1, dangerY);
        let turns = 0;
        let lastDir = f.dir;
        let time = 0;
        const dt = 0.05;
        for (let i = 0; i < 100000; i++) {
            moveFormation(f, dt);
            time += dt;
            if (f.dir !== lastDir) {
                turns++;
                lastDir = f.dir;
            }
            if (reachedDanger(f, dangerY)) return { turns, time };
        }
        throw new Error('the formation never reached the danger line');
    }

    for (const [name, danger] of [
        ['phone (1169)', DANGER_PHONE],
        ['SE (792)', DANGER_SE],
    ] as const) {
        it(`untouched, every shape reaches the line on turn 18 with the same timing — ${name}`, () => {
            const base = measure(1, danger);
            for (const wave of [1, 2, 3, 4, 5, 6, 7, 8]) {
                const r = measure(wave, danger);
                expect(r.turns, `wave ${wave}`).toBe(18);
                expect(r.time, `wave ${wave}`).toBeCloseTo(base.time, 6);
            }
        });
    }
});

describe('moveFormation', () => {
    it('moves right at 50 px/s', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        moveFormation(f, 0.2);
        expect(f.offsetX).toBeCloseTo(10, 10);
        expect(f.enemies[0].rect.x).toBeCloseTo(105, 10);
    });

    it('when the right edge crosses the right wall (532), takes back the overshoot and turns left', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        // Right edge starts at 445 + 28 = 473; 1.5 s moves 75 -> 548, overshoot 16 -> offset 59.
        moveFormation(f, 1.5);
        expect(f.offsetX).toBeCloseTo(59, 10);
        expect(f.dir).toBe(-1);
        expect(Math.max(...f.enemies.map((e) => e.rect.x)) + 28).toBeCloseTo(532, 10);
    });

    it('when the left edge crosses the left wall (8), takes back the overshoot and turns right', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        f.dir = -1;
        f.offsetX = -55;
        moveFormation(f, 0.2); // -65 -> left edge 95 - 28 - 65 = 2, 6 inside the wall -> offset -59
        expect(f.offsetX).toBeCloseTo(-59, 10);
        expect(f.dir).toBe(1);
        expect(f.enemies[0].rect.x - 28).toBeCloseTo(8, 10);
    });

    it('turns at the remaining columns once an edge column is gone (and moves faster with fewer left)', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        f.enemies = f.enemies.filter((e) => e.col !== 5); // 15 of 18 left; rightmost living center is now 375
        // Speed 50 x (1 + 2 x 3/18) = 66.67 px/s.
        moveFormation(f, 1); // offset 66.67 -> right edge 375 + 28 + 66.67 = 469.67, still inside 532
        expect(f.dir).toBe(1);
        moveFormation(f, 1); // offset 133.33 -> 536.33, overshoot 4.33 -> 129
        expect(f.offsetX).toBeCloseTo(129, 10);
        expect(f.dir).toBe(-1);
    });

    it('drops the whole formation by `drop` on the frame it turns, and not on other frames', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        const ys = f.enemies.map((e) => e.rect.y);
        moveFormation(f, 1); // offset 50, no turn yet (room 59)
        expect(f.enemies.map((e) => e.rect.y)).toEqual(ys);
        moveFormation(f, 0.5); // first turn at the right wall
        expect(f.dir).toBe(-1);
        f.enemies.forEach((e, i) => expect(e.rect.y).toBeCloseTo(ys[i] + 741 / 18, 10));
    });

    it('does nothing with no enemies left', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        f.enemies = [];
        moveFormation(f, 1);
        expect(f.offsetX).toBe(0);
    });
});

describe('shooters / pickShooter', () => {
    const lowestOf = (enemies: Enemy[], col: number) =>
        enemies.filter((e) => e.col === col).reduce((a, b) => (b.rect.y > a.rect.y ? b : a));

    it('offers the lowest enemy of each column, left to right', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        const list = shooters(f.enemies);
        expect(list.map((e) => e.col)).toEqual([0, 1, 2, 3, 4, 5]);
        expect(list.every((e) => e.rect.y === 233)).toBe(true);
    });

    it('offers the enemy above once the bottom one of a column is gone, and skips an emptied column', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        const bottom0 = lowestOf(f.enemies, 0);
        let enemies = f.enemies.filter((e) => e !== bottom0);
        enemies = enemies.filter((e) => e.col !== 2);
        const list = shooters(enemies);
        expect(list.map((e) => e.col)).toEqual([0, 1, 3, 4, 5]);
        expect(list[0].rect.y).toBe(189);
    });

    it('picks the leftmost candidate with r = 0 and the rightmost with r just below 1', () => {
        const f = createFormation(1, 1, DANGER_PHONE);
        expect(pickShooter(f.enemies, 0)?.col).toBe(0);
        expect(pickShooter(f.enemies, 0.9999999)?.col).toBe(5);
        expect(pickShooter(f.enemies, 0.5)?.col).toBe(3); // floor(0.5 * 6)
    });

    it('returns undefined when no enemy is left', () => {
        expect(pickShooter([], 0.3)).toBeUndefined();
    });
});

describe('enemyShotVelocity', () => {
    it('r = 0.5 shoots straight down at 190', () => {
        const v = enemyShotVelocity(0.5);
        expect(v.vx).toBeCloseTo(0, 10);
        expect(v.vy).toBeCloseTo(190, 10);
    });

    it('r = 0 tilts 20 degrees to the left', () => {
        const v = enemyShotVelocity(0);
        expect(v.vx).toBeCloseTo(-190 * Math.sin(Math.PI / 9), 6);
        expect(v.vy).toBeCloseTo(190 * Math.cos(Math.PI / 9), 6);
    });

    it('r near 1 tilts almost 20 degrees to the right, never past it', () => {
        const v = enemyShotVelocity(0.9999999);
        expect(v.vx).toBeGreaterThan(0);
        expect(v.vx).toBeLessThan(190 * Math.sin(Math.PI / 9));
        expect(v.vx).toBeCloseTo(190 * Math.sin(Math.PI / 9), 3);
    });
});
